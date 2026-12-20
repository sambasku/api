import { BadRequestError, ConflictError, NotFoundError } from '@/shared/errors/app-error';
import { isValidStatisticCategorySlug } from '../../domain/statistic-category-slug';
import type { StatisticRepository } from '../../domain/repositories/statistic.repository';

export class ListStatisticCategoriesUseCase {
  constructor(private readonly repo: StatisticRepository) {}

  execute() {
    return this.repo.listCategories();
  }
}

export class CreateStatisticCategoryUseCase {
  constructor(private readonly repo: StatisticRepository) {}

  async execute(input: { slug: string; label: string; sortOrder?: number }) {
    const slug = input.slug.trim();
    const label = input.label.trim();
    if (!isValidStatisticCategorySlug(slug)) {
      throw new BadRequestError('VALIDATION_ERROR', 'Slug kategori tidak valid', [
        {
          field: 'slug',
          message: 'Pakai huruf kecil, angka, underscore; awalan huruf; 2-49 karakter',
        },
      ]);
    }
    if (label.length === 0) {
      throw new BadRequestError('VALIDATION_ERROR', 'Label wajib', [
        { field: 'label', message: 'Isi label kategori' },
      ]);
    }
    try {
      return await this.repo.createCategory({ slug, label, sortOrder: input.sortOrder });
    } catch (e) {
      if (e instanceof ConflictError) throw e;
      throw e;
    }
  }
}

export class UpdateStatisticCategoryUseCase {
  constructor(private readonly repo: StatisticRepository) {}

  async execute(input: {
    id: string;
    slug?: string;
    label?: string;
    sortOrder?: number;
  }) {
    if (input.slug !== undefined && !isValidStatisticCategorySlug(input.slug.trim())) {
      throw new BadRequestError('VALIDATION_ERROR', 'Slug kategori tidak valid', [
        { field: 'slug', message: 'Format slug tidak valid' },
      ]);
    }
    if (input.label !== undefined && input.label.trim().length === 0) {
      throw new BadRequestError('VALIDATION_ERROR', 'Label wajib', [
        { field: 'label', message: 'Isi label kategori' },
      ]);
    }
    const updated = await this.repo.updateCategory({
      id: input.id,
      slug: input.slug?.trim(),
      label: input.label?.trim(),
      sortOrder: input.sortOrder,
    });
    if (!updated) {
      throw new NotFoundError('CATEGORY_NOT_FOUND', 'Kategori tidak ditemukan');
    }
    return updated;
  }
}

export class DeleteStatisticCategoryUseCase {
  constructor(private readonly repo: StatisticRepository) {}

  async execute(id: string) {
    const existing = await this.repo.findCategoryById(id);
    if (!existing) {
      throw new NotFoundError('CATEGORY_NOT_FOUND', 'Kategori tidak ditemukan');
    }
    const n = await this.repo.countStatisticsUsingCategory(id);
    if (n > 0) {
      throw new BadRequestError('CATEGORY_IN_USE', 'Kategori masih dipakai master', [
        {
          field: 'id',
          message: `Lepas kategori dari ${n} master dulu`,
        },
      ]);
    }
    await this.repo.deleteCategory(id);
  }
}

export async function resolveOptionalCategoryId(
  repo: StatisticRepository,
  categoryId: string | null | undefined,
): Promise<string | null | undefined> {
  if (categoryId === undefined) return undefined;
  if (categoryId === null) return null;
  const cat = await repo.findCategoryById(categoryId);
  if (!cat) {
    throw new BadRequestError('VALIDATION_ERROR', 'Kategori tidak ditemukan', [
      { field: 'category_id', message: 'Pilih kategori yang masih ada' },
    ]);
  }
  return categoryId;
}