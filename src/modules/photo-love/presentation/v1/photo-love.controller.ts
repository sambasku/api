import type { Context } from 'hono';
import type { PhotoCommentKind } from '@/modules/photo-comment/domain/entities/photo-comment.entity';
import { UnauthorizedError } from '@/shared/errors/app-error';
import type { AppVariables } from '@/shared/types';
import type {
  DeletePhotoLoveUseCase,
  GetPhotoLoveUseCase,
  LoveCountsUseCase,
  PutPhotoLoveUseCase,
} from '../../application/use-cases/photo-love.use-cases';

type Ctx = Context<{ Variables: AppVariables }>;

function requireUser(c: Ctx) {
  const user = c.get('user');
  if (!user) throw new UnauthorizedError();
  return user;
}

export interface PhotoLoveControllerDeps {
  putLove: PutPhotoLoveUseCase;
  deleteLove: DeletePhotoLoveUseCase;
  getLove: GetPhotoLoveUseCase;
  loveCounts: LoveCountsUseCase;
}

export class PhotoLoveController {
  constructor(private readonly deps: PhotoLoveControllerDeps) {}

  async putLove(c: Ctx) {
    const user = requireUser(c);
    const { kind, ref } = c.req.valid('param' as never) as {
      kind: PhotoCommentKind;
      ref: string;
    };
    const data = await this.deps.putLove.execute({
      kind,
      ref,
      userId: user.user_id,
    });
    return c.json({ success: true as const, data }, 200);
  }

  async deleteLove(c: Ctx) {
    const user = requireUser(c);
    const { kind, ref } = c.req.valid('param' as never) as {
      kind: PhotoCommentKind;
      ref: string;
    };
    const data = await this.deps.deleteLove.execute({
      kind,
      ref,
      userId: user.user_id,
    });
    return c.json({ success: true as const, data }, 200);
  }

  async getLove(c: Ctx) {
    const user = c.get('user');
    const { kind, ref } = c.req.valid('param' as never) as {
      kind: PhotoCommentKind;
      ref: string;
    };
    const data = await this.deps.getLove.execute({
      kind,
      ref,
      userId: user?.user_id ?? null,
    });
    return c.json({ success: true as const, data }, 200);
  }

  async loveCounts(c: Ctx) {
    const user = c.get('user');
    const q = c.req.valid('query' as never) as {
      kind: PhotoCommentKind;
      refs: string[];
    };
    const data = await this.deps.loveCounts.execute({
      kind: q.kind,
      refs: q.refs,
      userId: user?.user_id ?? null,
    });
    return c.json({ success: true as const, data }, 200);
  }
}
