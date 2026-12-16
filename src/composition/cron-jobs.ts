/** Entrypoint job terjadwal kampanye notifikasi, dipanggil script CLI (Dagu). */

import { db } from "@/shared/database/drizzle/client";
import { WaUsageRepositoryImpl } from "@/modules/wa/infrastructure/wa-message.repository.impl";
import { WA_PROVIDERS } from "@/modules/wa/domain/entities/wa-message.entity";
import { NotificationCampaignRepositoryImpl } from "@/modules/notification-campaign/infrastructure/notification-campaign.repository.impl";
import {
  ProcessCampaignDeliveryUseCase,
  ProcessDueCampaignsUseCase,
} from "@/modules/notification-campaign/application/use-cases/campaign.use-cases";
import * as di from "./container";

const waUsageRepo = new WaUsageRepositoryImpl(db);
const notificationCampaignRepo = new NotificationCampaignRepositoryImpl(db);
const processCampaignDelivery = new ProcessCampaignDeliveryUseCase(
  notificationCampaignRepo,
  di.notificationRepo,
  di.deviceTokenRepo,
  di.pushSender,
);
const processDueCampaigns = new ProcessDueCampaignsUseCase(
  notificationCampaignRepo,
  processCampaignDelivery,
);

/** Dipanggil Dagu untuk scheduled + lanjutkan chunk sending + reset kuota WA bulanan. */
export async function runDueNotificationCampaigns(): Promise<{
  processed: number;
}> {
  await resetWaUsageIfNewPeriod();
  return processDueCampaigns.execute(5);
}

/**
 * Cron WA: reset used_count tiap awal bulan (tanggal 1, 00:00:01 WIB).
 * Idempoten - lazy reset di WaUsageRepository jadi jaring pengaman.
 */
async function resetWaUsageIfNewPeriod(): Promise<void> {
  try {
    for (const provider of WA_PROVIDERS) {
      await waUsageRepo.getActive(provider);
    }
  } catch (err) {
    console.error(
      JSON.stringify({
        level: "error",
        msg: "reset kuota wa bulanan gagal",
        error: err instanceof Error ? err.message : String(err),
      }),
    );
  }
}
