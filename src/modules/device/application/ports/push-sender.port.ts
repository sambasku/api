export interface PushMessage {
  title: string;
  body: string;
  bodyType?: 'plain' | 'html' | 'md' | 'webview';
  /** HTTPS URL untuk rich image (Android tray / FCM notification.image). */
  imageUrl?: string;
  /** iOS APNs badge (launcher); di-clamp caller ke 0–99. */
  badge?: number;
  data?: Record<string, string>;
}

export interface PushSendResult {
  success: string[];
  failed: string[];
  /** Bagian dari `failed`: token yang dinyatakan mati oleh FCM. */
  unregistered: string[];
}

/** Port kirim push (FCM). Impl no-op jika kredensial belum di-set. */
export interface PushSenderPort {
  readonly isConfigured: boolean;
  send(fcmTokens: string[], message: PushMessage): Promise<PushSendResult>;
  /**
   * Sinkron badge launcher tanpa banner (data + APNs background).
   * `unreadCount` asli untuk client Android; `badge` sudah di-clamp 0–99.
   */
  sendBadgeSync(
    fcmTokens: string[],
    badge: number,
    unreadCount: number,
  ): Promise<PushSendResult>;
  /** Kirim ke FCM topic (1 request). Return false jika gagal / no-op. */
  sendToTopic(topic: string, message: PushMessage): Promise<boolean>;
}
