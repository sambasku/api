-- Chat publik: ringkasan reaksi denormalized untuk Realtime (#456).
-- SoT per-user tetap di Turso `chat_reactions`. Kolom ini hanya counts + total
-- (tanpa my_kind). Apply: SQL Editor staging lalu production.
-- Acuan: docs/superpowers/specs/2026-12-13-chat-public-react-design.md

alter table public.chat_messages
  add column if not exists reaction_summary jsonb;

comment on column public.chat_messages.reaction_summary is
  'Denorm { counts_by_kind, total } dari Turso chat_reactions; tanpa my_kind';
