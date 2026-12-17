-- Kebijakan privasi: Cloudflare dan Turso diganti Tencent Cloud (VPS).
-- Timestamp = detik (Drizzle mode timestamp). Jangan pakai unixepoch() * 1000.
UPDATE `legal_documents` SET `status` = 'archived', `updated_at` = unixepoch() WHERE `document_type` = 'privacy' AND `status` = 'published';--> statement-breakpoint
INSERT INTO `legal_documents` (`id`, `document_type`, `version`, `title`, `body_markdown`, `status`, `published_at`, `created_by`, `updated_by`, `created_at`, `updated_at`) VALUES
(
	'01LEGALPRIVACY20261217001',
	'privacy',
	'2026-12-17',
	'Kebijakan Privasi',
	'# Kebijakan Privasi SambasKu

**Terakhir diperbarui:** 17 Desember 2026

Privasimu penting bagi kami. Dokumen ini menjelaskan data apa yang kami proses di SambasKu, untuk apa, dan hak-hakmu.

## Data yang Kami Proses

- Data akun: nama, username, email, dan nomor telepon (opsional) saat kamu mendaftar atau masuk lewat Google, Apple, atau GitHub.
- Konten kontribusi: kata yang kamu usulkan, contoh kalimat, rekaman suara, foto, komentar, diskusi, Jinye, pantun, dan pesan chat yang kamu kirim.
- Silsilah (Bejelujor): data anggota keluarga yang kamu catat di silsilahmu. Silsilah bersifat privat dan hanya terlihat oleh anggota yang kamu undang.
- Aktivitas: penilaian pada kata, kata yang kamu simpan, laporan konten yang kamu kirim, dan daftar pengguna yang kamu blokir.
- Data perangkat dan diagnostik: statistik pemakaian aplikasi dan laporan crash untuk memperbaiki aplikasi.
- Log server: data teknis standar (alamat IP, waktu akses) untuk menjaga keamanan layanan. Log permintaan API disimpan paling lama 90 hari.

Rekaman suara dipublikasikan hanya dengan persetujuan penutur yang bersuara, diminta saat pengunggahan. Suara adalah data pribadi, dan pemiliknya bisa minta hapus kapan saja. Ruang voice berjalan langsung dan tidak kami rekam.

## Data Anak

Layanan SambasKu tidak ditujukan untuk anak di bawah 18 tahun tanpa persetujuan orang tua. Kalau kamu orang tua dan mendapati anakmu punya akun di SambasKu, hubungi kami dan datanya kami hapus. Untuk pemakaian di sekolah, pendampingan guru atau orang tua berlaku sebagai pemberi persetujuan.

## Tujuan Pemrosesan

Data hanya dipakai untuk:

- menjalankan layanan kamus dan fitur komunitas (profil, mention, notifikasi, chat, voice);
- memeriksa usulan kata, meninjau laporan, dan memoderasi konten;
- memperbaiki stabilitas aplikasi;
- merespons pertanyaan dan laporan.

## Yang Tidak Kami Lakukan

- Kami tidak menjual data pengguna.
- Kami tidak memasang iklan dari jaringan iklan pihak ketiga. Slot Baleho menampilkan konten promosi komunitas; data terkait pemesanan (jika ada) diproses untuk konfirmasi pesanan, bukan untuk iklan bertarget di jaringan pihak ketiga.
- Kami tidak membagikan data ke pihak ketiga untuk keperluan pemasaran.

## Pihak Ketiga yang Membantu

Beberapa layanan pihak ketiga membantu SambasKu berjalan, dan sebagian datamu diproses oleh mereka sebatas keperluan layanan:

- Tencent Cloud, untuk hosting situs dan API serta penyimpanan data;
- Google, melalui Google Play (distribusi aplikasi), Google Sign-In (masuk akun), Firebase Cloud Messaging (notifikasi), Firebase Analytics (statistik pemakaian), dan Firebase Crashlytics (laporan crash);
- Apple, melalui App Store (distribusi aplikasi) dan Sign in with Apple (masuk akun);
- GitHub, untuk masuk akun dan penyimpanan file publik (gambar, rekaman suara) yang disajikan lewat jsDelivr;
- Supabase, untuk pengiriman pesan chat secara langsung;
- LiveKit, untuk ruang voice;
- ImageKit dan Cloudinary, untuk penyimpanan dan pengolahan gambar;
- OpenFreeMap dan Nominatim (OpenStreetMap), untuk peta dan pencarian lokasi;
- Resend, untuk layanan pengiriman email.

Mereka tidak boleh memakai datamu untuk iklan atau pemasaran. Aplikasi pihak ketiga yang kamu izinkan lewat OAuth SambasKu bisa mengakses datamu sesuai lingkup yang kamu setujui di layar izin, dan kamu bisa mencabutnya kapan saja.

## Penyimpanan dan Penghapusan

Data disimpan selama akunmu aktif. Kalau kamu ingin menghapus akun dan datanya, buka halaman Hapus Akun di situs atau aplikasi SambasKu, atau kirim permintaan ke mail@sambasku.com. Permintaan kami proses paling lama 30 hari kerja. Log server disimpan paling lama 90 hari untuk keamanan.

Menghapus akun menghapus data pribadimu, rekaman suara pelafalanmu, silsilah milikmu, dan daftar blokirmu. Kontribusi kata dan komentar yang sudah terbit tetap ada sebagai sumbangan anonim agar kamus tetap utuh.

## Hakmu

Terhadap datamu sendiri, kamu bisa minta:

- melihat dan mendapat salinan data yang kami simpan;
- memperbaiki data yang salah;
- menghapus akun dan datanya;
- menarik persetujuan pemrosesan.

Semua permintaan lewat mail@sambasku.com, gratis.

## Perubahan Kebijakan

Kalau isi kebijakan ini berubah penting, kami umumkan lewat situs dan aplikasi SambasKu.

## Kontak

Pertanyaan soal privasi: mail@sambasku.com.
',
	'published',
	unixepoch(),
	NULL,
	NULL,
	unixepoch(),
	unixepoch()
);--> statement-breakpoint
UPDATE `app_settings` SET `value` = '2026-12-17', `updated_at` = unixepoch() WHERE `key` = 'legal.privacy_version';
