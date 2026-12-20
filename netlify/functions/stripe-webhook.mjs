// Webhook Stripe -> GA4 (événement purchase confirmé côté serveur)
//
// Rôle : quand Stripe confirme un paiement venant d'un lien du site RingSide,
// envoyer UN événement purchase à GA4 (Measurement Protocol), avec la source d'acquisition
// transmise dans client_reference_id. Aucune donnée personnelle (ni email, ni nom) n'est envoyée.
//
// Variables d'environnement Netlify :
//   STRIPE_WEBHOOK_SECRET  (whsec_..., fourni par Stripe à la création du webhook)
//   GA4_API_SECRET         (GA4 > Admin > Flux de données > Measurement Protocol)
//   GA4_MEASUREMENT_ID     (facultatif, G-X5Y7K0NCTT par défaut)
//
// Ce webhook ne modifie rien dans Stripe et n'interfère pas avec les autres webhooks
// ou automatisations (accès membres, emails...). Il ne fait que lire l'événement.

import crypto from 'node:crypto';

const OFFERS = {
  19700: { item_id: 'ringside-coaching', item_name: 'RingSide Coaching', price: 197 },
  3990: { item_id: 'ringside-bibliotheque', item_name: 'RingSide Bibliothèque', price: 39.9 },
};
const OFFER_KEYS = {
  coaching: OFFERS[19700],
  biblio: OFFERS[3990],
};

export function verifySignature(rawBody, header, secret, toleranceSec = 300, now = Date.now()) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(
    header.split(',').map((kv) => {
      const i = kv.indexOf('=');
      return [kv.slice(0, i).trim(), kv.slice(i + 1).trim()];
    })
  );
  const sigs = header
    .split(',')
    .filter((kv) => kv.trim().startsWith('v1='))
    .map((kv) => kv.trim().slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length) return false;
  if (Math.abs(now / 1000 - t) > toleranceSec) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${rawBody}`, 'utf8').digest('hex');
  return sigs.some((s) => {
    try {
      return s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected));
    } catch {
      return false;
    }
  });
}

// "tla-v1_o-coaching_c-google_f-chatgpt_v-google_g-123-456_s-789" -> objet
export function parseRef(ref) {
  if (!ref || !ref.startsWith('tla-v1_')) return null;
  const out = {};
  for (const part of ref.split('_').slice(1)) {
    const i = part.indexOf('-');
    if (i > 0) out[part.slice(0, i)] = part.slice(i + 1);
  }
  return {
    offer: out.o || '',
    channel: out.c || 'inconnu',
    first: out.f || 'inconnu',
    visit: out.v || 'inconnu',
    clientId: out.g ? out.g.replace('-', '.') : '',
    sessionId: out.s || '',
  };
}

export function buildPurchase(session, ref) {
  const amount = session.amount_total;
  const item = OFFERS[amount] || OFFER_KEYS[ref.offer] || { item_id: 'ringside-autre', item_name: 'RingSide', price: amount / 100 };
  const params = {
    transaction_id: session.id,
    currency: (session.currency || 'eur').toUpperCase(),
    value: amount / 100,
    items: [{ ...item, item_category: 'RingSide', price: amount / 100, quantity: 1 }],
    tla_channel: ref.channel,
    tla_first_channel: ref.first,
    tla_visit_channel: ref.visit,
    tla_source: 'stripe_webhook',
  };
  if (ref.sessionId) params.session_id = ref.sessionId;
  return {
    client_id: ref.clientId,
    timestamp_micros: String(Date.now() * 1000),
    non_personalized_ads: true,
    events: [{ name: 'purchase', params }],
  };
}

export default async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const apiSecret = process.env.GA4_API_SECRET;
  const mid = process.env.GA4_MEASUREMENT_ID || 'G-X5Y7K0NCTT';
  if (!secret || !apiSecret) return new Response('Webhook non configuré', { status: 500 });

  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get('stripe-signature'), secret)) {
    return new Response('Signature invalide', { status: 400 });
  }
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response('JSON invalide', { status: 400 });
  }

  const type = event.type;
  const session = event.data && event.data.object;
  const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });

  // Paiement confirmé : completed + payé, ou paiement différé finalement réussi
  const paid =
    (type === 'checkout.session.completed' && session && session.payment_status === 'paid') ||
    (type === 'checkout.session.async_payment_succeeded' && session);
  if (!paid) return json({ ignored: type });

  const ref = parseRef(session.client_reference_id);
  if (!ref) return json({ ignored: 'pas un achat venant du site RingSide' });
  // Sans identifiant GA (visiteur qui a refusé la mesure), rien n'est envoyé à GA4.
  // La vente reste attribuée dans Stripe via client_reference_id.
  if (!ref.clientId) return json({ ignored: 'pas de consentement GA4', channel: ref.channel });

  const body = buildPurchase(session, ref);
  const url = `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(mid)}&api_secret=${encodeURIComponent(apiSecret)}`;
  const r = await fetch(url, { method: 'POST', body: JSON.stringify(body) });
  if (!r.ok) return new Response('Erreur GA4 ' + r.status, { status: 502 });
  return json({ sent: 'purchase', transaction_id: session.id, channel: ref.channel });
};
