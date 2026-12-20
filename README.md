# Méthode TLA — Site

Landing page one-page de la Méthode TLA (coaching boxe 60 jours).
Site statique : `index.html` + images. Aucune dépendance, aucun build.

## Hébergement
Site statique → déployable tel quel (Netlify, GitHub Pages, Vercel…).
Le dossier publié = ce repo (le dossier `_unused/` n'est pas suivi).

## Contact
contact@trainlikeathlete.fr

## Mesure des conversions (GA4 + Stripe)
- `index.html` : consentement GA4 inchangé. Après accord : `view_item_list` (offres vues), `video_play` / `video_progress` / `video_complete` (témoignages), `cta_click`, `begin_checkout` (clic vers Stripe, prix corrects).
- Origine de la visite : UTM d'abord, puis site de provenance. Canaux : google, bing, chatgpt, claude, gemini, perplexity, copilot, youtube, instagram, facebook, whatsapp, blogwordpress, blogwix, sitewix, email, moteurautre, referent, utmautre, direct, inconnu.
- Au clic sur une offre, le lien Stripe reçoit `client_reference_id` = `tla-v1_o-<offre>_c-<canal>_f-<1er canal>_v-<canal de la visite>` (+ `_g-<id GA>` seulement si la mesure est acceptée). Aucune donnée personnelle.
- `netlify/functions/stripe-webhook.mjs` : reçoit `checkout.session.completed` / `async_payment_succeeded` et envoie UN `purchase` à GA4 (Measurement Protocol, transaction_id = id de session Stripe). Variables Netlify : `STRIPE_WEBHOOK_SECRET`, `GA4_API_SECRET`.
- Liens Wix → RingSide : utiliser `?utm_source=blog_wix&utm_medium=article&utm_content=<slug-article>`.
- Webhook Stripe « RingSide GA4 achats » et variables Netlify configurés le 20/12/2026.
