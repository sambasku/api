import type { PublicImageStoragePort } from '../ports/public-image-storage.port';
import {
  buildCampaignImagePath,
  buildCulinaryImagePath,
  buildEncyclopediaImagePath,
  buildEventImagePath,
  buildBalehoImagePath,
  buildLayananImagePath,
  buildPlaceImagePath,
  buildStickerImagePath,
  buildCommunityImagePath,
  buildKaryaImagePath,
  buildJinyeImagePath,
  buildBekesahImagePath,
  buildTujumanImagePath,
  buildWordCardShareImagePath,
  buildAchievementLottiePath,
  buildUsahaImagePath,
  buildWordImagePath,
} from '../utils/public-image-path';
import { validateImageFile } from '../utils/validate-image-file';
import { validateAchievementLottieFile } from '../utils/validate-achievement-lottie-file';

export type PublicImagePurpose =
  | 'word'
  | 'campaign'
  | 'place'
  | 'event'
  | 'usaha'
  | 'culinary'
  | 'encyclopedia'
  | 'layanan'
  | 'baleho'
  | 'sticker'
  | 'community'
  | 'karya'
  | 'jinye'
  | 'bekesah'
  | 'tujuman'
  | 'word_card'
  | 'achievement';

export interface UploadPublicImageResult {
  url: string;
  provider: string;
  providerFileId: string;
  sha: string;
}

function pathForPurpose(purpose: PublicImagePurpose, mimeType: string): string {
  switch (purpose) {
    case 'campaign':
      return buildCampaignImagePath(mimeType);
    case 'place':
      return buildPlaceImagePath(mimeType);
    case 'event':
      return buildEventImagePath(mimeType);
    case 'usaha':
      return buildUsahaImagePath(mimeType);
    case 'culinary':
      return buildCulinaryImagePath(mimeType);
    case 'encyclopedia':
      return buildEncyclopediaImagePath(mimeType);
    case 'layanan':
      return buildLayananImagePath(mimeType);
    case 'baleho':
      return buildBalehoImagePath(mimeType);
    case 'sticker':
      return buildStickerImagePath(mimeType);
    case 'community':
      return buildCommunityImagePath(mimeType);
    case 'karya':
      return buildKaryaImagePath(mimeType);
    case 'jinye':
      return buildJinyeImagePath(mimeType);
    case 'bekesah':
      return buildBekesahImagePath(mimeType);
    case 'tujuman':
      return buildTujumanImagePath(mimeType);
    case 'word_card':
      return buildWordCardShareImagePath(mimeType);
    case 'achievement':
      throw new Error('achievement purpose memakai path Lottie khusus');
    case 'word':
    default:
      return buildWordImagePath(mimeType);
  }
}

/** Upload gambar publik (GitHub). Avatar punya use-case sendiri. */
export class UploadPublicImageUseCase {
  constructor(private readonly storage: PublicImageStoragePort) {}

  async execute(input: {
    bytes: Uint8Array;
    mimeType: string | null | undefined;
    filename?: string | null;
    purpose?: PublicImagePurpose;
  }): Promise<UploadPublicImageResult> {
    const purpose = input.purpose ?? 'word';
    if (purpose === 'achievement') {
      const lottie = validateAchievementLottieFile(input);
      const path = buildAchievementLottiePath(lottie.kind);
      const uploaded = await this.storage.upload({
        path,
        content: lottie.bytes,
        mimeType: lottie.mimeType,
      });
      return {
        url: uploaded.url,
        provider: this.storage.providerName,
        providerFileId: uploaded.path,
        sha: uploaded.sha,
      };
    }
    const file = validateImageFile(input, { allowGif: purpose === 'sticker' });
    const path = pathForPurpose(purpose, file.mimeType);
    const uploaded = await this.storage.upload({
      path,
      content: file.bytes,
      mimeType: file.mimeType,
    });
    return {
      url: uploaded.url,
      provider: this.storage.providerName,
      providerFileId: uploaded.path,
      sha: uploaded.sha,
    };
  }
}
