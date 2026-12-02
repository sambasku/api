# Migrasi Supabase (Postgres) - cermin realtime chat

**SoT histori = Turso** (`chat_messages` via Drizzle). Tabel di sini
hanya cermin untuk Realtime / PostgREST. Jangan andalkan Supabase
sebagai satu-satunya salinan.

Terpisah dari Drizzle. File di `migrations/` di-apply manual ke
project Supabase (SQL Editor atau CLI), staging dulu lalu production.

## Staging

Project: `https://wkhlcrxlncflcztptrmg.supabase.co`  
Buka SQL Editor → paste isi migrasi berurutan (`20261117_…`,
`20261120_…`, `20261130_chat_messages_role_badges.sql`) → Run.

## Production

Project: `https://qqlksojwaqrydxhqpyqd.supabase.co`  
SQL yang sama setelah staging OK.

## Verifikasi

```bash
# SELECT anon harus OK (pakai anon/publishable key)
# INSERT dengan anon harus ditolak (RLS)
```

Realtime: pastikan tabel `chat_messages` ada di publication
`supabase_realtime` (migration sudah mencoba `alter publication …`).
