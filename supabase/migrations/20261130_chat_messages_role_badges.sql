-- Snapshot lencana peran di mirror realtime (SoT tetap Turso JOIN live).
-- History REST tidak mengandalkan kolom ini; baris lama default false/null.

alter table public.chat_messages
  add column if not exists is_verifier boolean not null default false;

alter table public.chat_messages
  add column if not exists is_sponsor boolean not null default false;

alter table public.chat_messages
  add column if not exists sponsor_tier text null;

alter table public.chat_messages
  add column if not exists displayed_role_badge text null;

alter table public.chat_messages
  drop constraint if exists chat_messages_sponsor_tier_chk;

alter table public.chat_messages
  add constraint chat_messages_sponsor_tier_chk
  check (
    sponsor_tier is null
    or sponsor_tier in ('perak', 'emas', 'intan', 'mustika')
  );

alter table public.chat_messages
  drop constraint if exists chat_messages_displayed_role_badge_chk;

alter table public.chat_messages
  add constraint chat_messages_displayed_role_badge_chk
  check (
    displayed_role_badge is null
    or displayed_role_badge in ('sponsor', 'verifier', 'mitra')
  );
