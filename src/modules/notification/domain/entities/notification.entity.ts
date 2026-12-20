export type InboxNotificationType =
  | 'contribution_approved'
  | 'contribution_rejected'
  | 'contribution_corrected'
  | 'suggestion_approved'
  | 'suggestion_rejected'
  | 'suggestion_corrected'
  | 'word_taken_down'
  | 'contribution_paused'
  | 'contribution_resumed'
  | 'discussion_pending_review'
  | 'discussion_approved'
  | 'discussion_rejected'
  | 'discussion_taken_down'
  | 'discussion_reply'
  | 'discussion_mention'
  | 'pantun_reply'
  | 'pantun_mention'
  | 'jinye_comment'
  /** #513: @username di body Jinye OP. */
  | 'jinye_mention'
  /** Reaksi (love/haha/…) pada OP Jinye. */
  | 'jinye_react'
  | 'pantun_react'
  | 'comment_react'
  /** Reaksi emoji pada pesan chat publik (#456). */
  | 'chat_react'
  | 'word_comment'
  | 'word_comment_mention'
  /** Sapaan di thread welcome warga baru. */
  | 'welcome_comment'
  /** #387: foto yang diunggah user dikomentari / komentar foto dibalas. */
  | 'photo_comment'
  | 'photo_comment_reply'
  /** Love pada foto UGC. */
  | 'photo_love'
  /** #360: @username di chat publik. */
  | 'chat_mention'
  /** #200: foto komentar pre-moderation terpisah dari teks. */
  | 'comment_image_pending_review'
  | 'comment_image_approved'
  | 'comment_image_rejected'
  | 'word_vote'
  | 'article_clap'
  /** G2: makna auto-verif Voting Warga / needs_review ke pembuat makna. */
  | 'meaning_auto_verified'
  | 'meaning_needs_review'
  | 'meaning_auto_rejected'
  /** #133: pemilik kata dapat notif saat contoh/pelafalan tayang. */
  | 'word_example'
  | 'word_audio'
  | 'campaign'
| 'verifier_application_approved'
| 'verifier_application_rejected'
  | 'place_contribution_approved'
  | 'place_contribution_rejected'
  | 'event_contribution_approved'
  | 'event_contribution_rejected'
  | 'event_contribution_needs_revision'
  | 'usaha_contribution_approved'
  | 'usaha_contribution_rejected'
  | 'usaha_contribution_needs_revision'
  | 'usaha_claim_approved'
  | 'usaha_claim_rejected'
  | 'culinary_contribution_approved'
  | 'culinary_contribution_rejected'
  | 'culinary_contribution_needs_revision'
  | 'culinary_claim_approved'
  | 'culinary_claim_rejected'
  | 'baleho_placement_approved'
  | 'baleho_placement_rejected'
  | 'baleho_placement_ending_soon'
  | 'achievement_awarded'
  | 'pantun_reply'
  | 'pantun_mention'
  | 'streak_reminder'
  | 'level_up'
  | 'bejelujor_access_revoked'
  | 'bejelujor_tree_deleted'
  | 'bejelujor_invite_received'
  | 'bejelujor_ownership_transferred'
  /** Bekesah baru dari user yang diikuti, hanya jika notify_bekesah. */
  | 'bekesah_created'
  /** Seseorang mulai mengikuti penerima (POST follow create). */
  | 'user_followed';

export type NotificationTargetKind =
  | 'article'
  | 'contribution'
  | 'suggestion'
  | 'word'
  | 'discussion'
  | 'campaign'
  | 'verifier_application'
  | 'place_contribution'
  | 'level'
  | 'event_contribution'
  | 'usaha_contribution'
  | 'usaha_claim'
  | 'culinary_contribution'
  | 'culinary_claim'
  | 'baleho_placement'
  | 'achievement'
  | 'pantun'
  | 'jinye'
  | 'welcome'
  | 'chat'
  | 'photo'
  | 'day'
  | 'bejelujor_tree'
  | 'place'
  | 'usaha'
  | 'cuisine'
  | 'event'
  | 'karya'
  | 'tutur_adat'
  | 'comment'
  | 'bekesah'
  | 'user';

/** CTA tap (#19). Null = fallback ke target_kind/target_id. */
export type NotificationActionKind =
  | 'article'
  | 'word'
  | 'contribution'
  | 'suggestion'
| 'discussion'
| 'url'
| 'place_contribution'
| 'event_contribution'
| 'usaha_contribution'
| 'usaha_claim'
| 'culinary_contribution'
| 'culinary_claim'
| 'baleho_placement'
| 'pantun'
| 'jinye'
| 'welcome'
| 'chat'
| 'photo'
| 'bejelujor_tree'
| 'place'
| 'usaha'
| 'cuisine'
| 'event'
| 'karya'
| 'tutur_adat'
  | 'comment'
  | 'bekesah'
  | 'user';

export interface InboxNotification {
  id: string;
  userId: string;
  type: InboxNotificationType;
  title: string;
  body: string;
  bodyType: 'plain' | 'html' | 'md' | 'webview';
  imageUrl: string | null;
  targetKind: NotificationTargetKind;
  targetId: string;
  actionKind: NotificationActionKind | null;
  actionValue: string | null;
  readAt: Date | null;
  createdAt: Date;
}

export function inboxCopyFor(type: InboxNotificationType): { title: string; body: string; bodyType: 'plain' | 'html' | 'md' | 'webview' } {
  switch (type) {
    case 'contribution_approved':
      return {
        title: 'Kata sudah dicek',
        body: 'Tim sudah memeriksa usulanmu. Labelnya sekarang Terverifikasi.',
        bodyType: 'plain',
      };
    case 'contribution_rejected':
      return {
        title: 'Kata ditarik',
        body: 'Usulanmu ditarik dari kamus. Buka Kontribusi Saya untuk melihat alasan.',
        bodyType: 'plain',
      };
    case 'contribution_corrected':
      return {
        title: 'Usulan dikoreksi',
        body: 'Tim mengoreksi usulanmu. Entri tetap tayang dan sudah dicek.',
        bodyType: 'plain',
      };
    case 'suggestion_approved':
      return {
        title: 'Usulan perubahan selesai',
        body: 'Usulan perubahanmu selesai diperiksa.',
        bodyType: 'plain',
      };
    case 'suggestion_rejected':
      return {
        title: 'Usulan perubahan ditolak',
        body: 'Usulan perubahan ditolak. Buka Kontribusi Saya untuk melihat hasilnya.',
        bodyType: 'plain',
      };
    case 'suggestion_corrected':
      return {
        title: 'Usulan perubahan dikoreksi',
        body: 'Tim mengoreksi usulan perubahanmu dan menerapkannya.',
        bodyType: 'plain',
      };
    case 'word_taken_down':
      return {
        title: 'Entri ditarik',
        body: 'Entri yang kamu buat ditarik dari kamus.',
        bodyType: 'plain',
      };
    case 'contribution_paused':
      return {
        title: 'Kontribusi dihentikan',
        body: 'Kamu belum bisa mengirim usulan baru. Usulan yang sudah tayang tetap ada.',
        bodyType: 'plain',
      };
    case 'contribution_resumed':
      return {
        title: 'Kontribusi dibuka lagi',
        body: 'Kamu bisa mengirim usulan lagi.',
        bodyType: 'plain',
      };
    case 'discussion_pending_review':
      return {
        title: 'Diskusi menunggu tinjauan',
        body: 'Ada diskusi baru yang menunggu pemeriksaan.',
        bodyType: 'plain',
      };
    case 'discussion_approved':
      return {
        title: 'Diskusi tayang',
        body: 'Diskusimu sudah diperiksa dan tayang di feed.',
        bodyType: 'plain',
      };
    case 'discussion_rejected':
      return {
        title: 'Diskusi ditolak',
        body: 'Diskusimu ditolak. Buka riwayat untuk melihat alasan.',
        bodyType: 'plain',
      };
    case 'discussion_taken_down':
      return {
        title: 'Diskusi ditarik',
        body: 'Diskusimu ditarik dari feed.',
        bodyType: 'plain',
      };
    case 'discussion_reply':
      return {
        title: 'Balasan baru',
        body: 'Ada balasan baru di Ruang Diskusi.',
        bodyType: 'plain',
      };
    case 'discussion_mention':
      return {
        title: 'Kamu disebut di diskusi',
        body: 'Seseorang menyebutmu di Ruang Diskusi.',
        bodyType: 'plain',
      };
    case 'pantun_reply':
      return {
        title: 'Balasan pantun baru',
        body: 'Ada balasan baru di pantunmu.',
        bodyType: 'plain',
      };
    case 'pantun_mention':
      return {
        title: 'Kamu disebut di pantun',
        body: 'Seseorang menyebutmu di pantun.',
        bodyType: 'plain',
      };
    case 'jinye_comment':
      return {
        title: 'Balasan Jinye baru',
        body: 'Ada balasan baru di Jinye kamu.',
        bodyType: 'plain',
      };
    case 'jinye_mention':
      return {
        title: 'Kamu disebut di Jinye',
        body: 'Seseorang menyebutmu di Jinye.',
        bodyType: 'plain',
      };
    case 'welcome_comment':
      return {
        title: 'Sapaan baru',
        body: 'Ada yang menyapa di welcome kamu.',
        bodyType: 'plain',
      };
    case 'jinye_react':
      return {
        title: 'Reaksi baru di Jinye',
        body: 'Seseorang bereaksi pada Jinye kamu.',
        bodyType: 'plain',
      };
    case 'pantun_react':
      return {
        title: 'Reaksi baru di pantun',
        body: 'Seseorang bereaksi pada pantun kamu.',
        bodyType: 'plain',
      };
    case 'comment_react':
      return {
        title: 'Reaksi baru di komentar',
        body: 'Seseorang bereaksi pada komentar kamu.',
        bodyType: 'plain',
      };
    case 'chat_react':
      return {
        title: 'Reaksi baru di chat',
        body: 'Seseorang bereaksi pada pesan chat kamu.',
        bodyType: 'plain',
      };
    case 'word_comment':
      return {
        title: 'Komentar baru',
        body: 'Ada komentar baru di diskusi kosakata.',
        bodyType: 'plain',
      };
    case 'word_comment_mention':
      return {
        title: 'Kamu disebut di komentar',
        body: 'Seseorang menyebutmu di komentar kosakata.',
        bodyType: 'plain',
      };
    case 'photo_comment':
      return {
        title: 'Foto kamu dikomentari',
        body: 'Ada komentar baru di fotomu.',
        bodyType: 'plain',
      };
    case 'photo_comment_reply':
      return {
        title: 'Komentarmu dibalas',
        body: 'Ada balasan baru di komentar fotomu.',
        bodyType: 'plain',
      };
    case 'photo_love':
      return {
        title: 'Foto kamu mendapat love',
        body: 'Seseorang menyukai fotomu.',
        bodyType: 'plain',
      };
    case 'chat_mention':
      return {
        title: 'Kamu disebut di chat',
        body: 'Seseorang menyebutmu di chat SambasKu.',
        bodyType: 'plain',
      };
    case 'comment_image_pending_review':
      return {
        title: 'Foto komentar menunggu cek',
        body: 'Ada foto komentar yang menunggu pengecekan.',
        bodyType: 'plain',
      };
    case 'comment_image_approved':
      return {
        title: 'Foto komentar disetujui',
        body: 'Fotomu di komentar sudah tayang.',
        bodyType: 'plain',
      };
    case 'comment_image_rejected':
      return {
        title: 'Foto komentar tidak lolos',
        body: 'Fotomu di komentar tidak lolos pengecekan. Teks komentar tetap tayang.',
        bodyType: 'plain',
      };
  case 'word_vote':
    return {
      title: 'Vote baru',
      body: 'Ada penilaian baru pada kosakatamu.',
      bodyType: 'plain',
    };
  case 'article_clap':
    return {
      title: 'Clap baru',
      body: 'Ada clap baru pada artikelmu.',
      bodyType: 'plain',
    };
  case 'meaning_auto_verified':
    return {
      title: 'Makna terverifikasi warga',
      body: 'Maknamu sudah terverifikasi lewat Voting Warga.',
      bodyType: 'plain',
    };
  case 'meaning_needs_review':
    return {
      title: 'Makna perlu ditinjau ulang',
      body: 'Maknamu dapat banyak downvote setelah terverifikasi. Tim kami cek lagi.',
      bodyType: 'plain',
    };
  case 'meaning_auto_rejected':
    return {
      title: 'Makna ditolak warga',
      body: 'Maknamu ditolak lewat Voting Warga.',
      bodyType: 'plain',
    };
  // #133: copy bawaan tanpa nama aktor; caller mengisi body saat tahu namanya.
  case 'word_example':
    return {
      title: 'Contoh baru',
      body: 'Ada contoh kalimat baru di kosakatamu.',
      bodyType: 'plain',
    };
  case 'word_audio':
    return {
      title: 'Pelafalan baru',
      body: 'Ada rekaman pelafalan baru di kosakatamu.',
      bodyType: 'plain',
    };
    case 'campaign':
      // Title/body campaign selalu dari snapshot admin (bukan copy bawaan).
      return { title: 'Pengumuman', body: '', bodyType: 'plain' };
    case 'verifier_application_approved':
      return {
        title: 'Selamat, kamu jadi verifikator',
        body: 'Pengajuanmu disetujui. Keluar lalu masuk lagi ya, biar peran Verifikator aktif di aplikasi.',
        bodyType: 'plain',
      };
case 'verifier_application_rejected':
return {
title: 'Pengajuan verifikator ditolak',
body: 'Pengajuan ditolak. Buka profil untuk memperbaiki.',
bodyType: 'plain',
};
case 'place_contribution_approved':
return {
title: 'Usulan wisata disetujui',
body: 'Usulanmu sudah tayang di daftar wisata. Terima kasih!',
bodyType: 'plain',
};
    case 'place_contribution_rejected':
      return {
        title: 'Usulan wisata ditolak',
        body: 'Usulanmu belum lolos tinjauan. Buka daftar usulan untuk detailnya.',
        bodyType: 'plain',
      };
    case 'event_contribution_approved':
      return {
        title: 'Usulan acara disetujui',
        body: 'Usulanmu sudah tayang di daftar acara. Terima kasih!',
        bodyType: 'plain',
      };
    case 'event_contribution_rejected':
      return {
        title: 'Usulan acara ditolak',
        body: 'Usulanmu belum lolos tinjauan. Buka daftar usulan untuk detailnya.',
        bodyType: 'plain',
      };
    case 'event_contribution_needs_revision':
      return {
        title: 'Usulan acara perlu revisi',
        body: 'Ada bagian yang perlu diperbaiki dulu. Buka daftar usulan untuk detailnya.',
        bodyType: 'plain',
      };
  case 'achievement_awarded':
    // Title/body spesifik achievement selalu dari caller (bukan copy bawaan).
    return { title: 'Pencapaian baru', body: '', bodyType: 'plain' };
  case 'usaha_contribution_approved':
    return {
      title: 'Usulan usaha disetujui',
      body: 'Usulanmu sudah tayang di daftar usaha. Terima kasih!',
      bodyType: 'plain',
    };
  case 'usaha_contribution_rejected':
    return {
      title: 'Usulan usaha ditolak',
      body: 'Usulanmu belum lolos tinjauan. Buka daftar usulan untuk detailnya.',
      bodyType: 'plain',
    };
  case 'usaha_contribution_needs_revision':
    return {
      title: 'Usulan usaha perlu revisi',
      body: 'Ada bagian yang perlu diperbaiki dulu. Buka daftar usulan untuk detailnya.',
      bodyType: 'plain',
    };
  case 'usaha_claim_approved':
    return {
      title: 'Klaim usaha disetujui',
      body: 'Kamu sekarang jadi pengelola usaha ini. Buka Usaha Saya untuk mulai mengelola.',
      bodyType: 'plain',
    };
  case 'usaha_claim_rejected':
    return {
      title: 'Klaim usaha ditolak',
      body: 'Klaim belum bisa disetujui. Buka Usaha Saya untuk lihat alasannya.',
      bodyType: 'plain',
    };
  case 'culinary_contribution_approved':
    return {
      title: 'Usulan kuliner disetujui',
      body: 'Usulanmu sudah tayang di Jelajah Kuliner. Terima kasih!',
      bodyType: 'plain',
    };
  case 'culinary_contribution_rejected':
    return {
      title: 'Usulan kuliner ditolak',
      body: 'Usulanmu belum lolos tinjauan. Buka daftar usulan untuk detailnya.',
      bodyType: 'plain',
    };
  case 'culinary_contribution_needs_revision':
    return {
      title: 'Usulan kuliner perlu revisi',
      body: 'Ada bagian yang perlu diperbaiki dulu. Buka daftar usulan untuk detailnya.',
      bodyType: 'plain',
    };
  case 'culinary_claim_approved':
    return {
      title: 'Klaim tempat disetujui',
      body: 'Kamu sekarang jadi pengelola tempat ini. Buka Jelajah Kuliner untuk mulai mengelola.',
      bodyType: 'plain',
    };
  case 'culinary_claim_rejected':
    return {
      title: 'Klaim tempat ditolak',
      body: 'Klaim belum bisa disetujui. Buka daftar klaim untuk lihat alasannya.',
      bodyType: 'plain',
    };
  case 'baleho_placement_approved':
    return {
      title: 'Pesanan Baleho disetujui',
      body: 'Pesananmu lolos cek. Cek riwayat untuk langkah bayar (48 jam).',
      bodyType: 'plain',
    };
  case 'baleho_placement_rejected':
    return {
      title: 'Pesanan Baleho ditolak',
      body: 'Pesananmu belum lolos tinjauan. Buka riwayat Baleho untuk detailnya.',
      bodyType: 'plain',
    };
  case 'baleho_placement_ending_soon':
    return {
      title: 'Baleho hampir berakhir',
      body: 'Area tayanganmu berakhir dalam 24 jam. Setelah selesai, kamu bisa pesan lagi dari Riwayat.',
      bodyType: 'plain',
    };
  case 'streak_reminder':
    return {
      title: 'SambasKu menunggumu!',
      body: 'Yuk, ramaikan lagi. Satu usulan, satu tinjauan, atau satu obrolan kecil juga berarti.',
      bodyType: 'plain',
    };
  case 'level_up':
    return {
      title: 'Level kamu naik',
      body: 'Karya yang disetujui mengantar kamu ke level baru. Buka profil untuk lihat progressnya.',
      bodyType: 'plain',
    };
  case 'bejelujor_access_revoked':
    return {
      title: 'Akses silsilah dicabut',
      body: 'Pemilik mencabut aksesmu ke silsilah bersama. Salinan lokal di HP tidak ikut dihapus otomatis.',
      bodyType: 'plain',
    };
  case 'bejelujor_tree_deleted':
    return {
      title: 'Silsilah bersama dihapus',
      body: 'Pemilik menghapus silsilah cloud. Sync ke akun ini sudah tidak tersedia.',
      bodyType: 'plain',
    };
  case 'bejelujor_invite_received':
    return {
      title: 'Undangan silsilah',
      body: 'Kamu diundang bergabung ke silsilah keluarga. Buka untuk terima atau tolak.',
      bodyType: 'plain',
    };
  case 'bejelujor_ownership_transferred':
    return {
      title: 'Kamu jadi pemilik silsilah',
      body: 'Pemilik menyerahkan silsilah ke kamu. Kamu bisa kelola anggota dan undangan.',
      bodyType: 'plain',
    };
  case 'bekesah_created':
    return {
      title: 'Bekesah baru',
      body: 'Seseorang yang kamu ikuti menulis Bekesah.',
      bodyType: 'plain',
    };
  case 'user_followed':
    return {
      title: 'Pengikut baru',
      body: 'Seseorang mengikuti kamu.',
      bodyType: 'plain',
    };
}
}
