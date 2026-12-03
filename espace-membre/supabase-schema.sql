-- Espace membre TLA : schéma Supabase (ne contient aucun lien vidéo)
create table if not exists public.video_sources (
  id   text primary key,
  yt   text[] not null,
  free boolean not null default false
);
create table if not exists public.entitlements (
  email      text primary key,
  plan       text not null default 'bibliotheque',
  source     text,
  created_at timestamptz not null default now()
);
alter table public.video_sources enable row level security;
alter table public.entitlements  enable row level security;
-- Aucune politique : ces tables ne sont lisibles que par les fonctions ci-dessous.

create or replace function public.is_member() returns boolean
language sql security definer set search_path = public as $$
  select exists (select 1 from public.entitlements e where lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;

create or replace function public.get_video(vid text) returns text[]
language sql security definer set search_path = public as $$
  select v.yt from public.video_sources v
  where v.id = vid and (v.free or public.is_member());
$$;

revoke all on function public.is_member() from public;
revoke all on function public.get_video(text) from public;
grant execute on function public.is_member() to anon, authenticated;
grant execute on function public.get_video(text) to anon, authenticated;
