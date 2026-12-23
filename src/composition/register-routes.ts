/** Mount semua route domain (lihat `composition/routes/`). */
import type { OpenAPIHono } from '@hono/zod-openapi';
import type { AppVariables } from '@/shared/types';
import { registerCoreRoutes } from './routes/register-core-routes';
import { registerDictionaryRoutes } from './routes/register-dictionary-routes';
import { registerExploreRoutes } from './routes/register-explore-routes';
import { registerSocialRoutes } from './routes/register-social-routes';
import { registerCommunityRoutes } from './routes/register-community-routes';
import { registerTuturAdatRoutes } from './routes/register-tutur-adat-routes';
import { registerUgcCommentLemmaRoutes } from './routes/register-ugc-comment-lemma-routes';
import * as di from './container';

export function registerRoutes(app: OpenAPIHono<{ Variables: AppVariables }>): void {
  // Sebelum semua route: aktivitas apa pun mengisi hari streak.
  app.use('/api/v1/*', di.recordActivityDay);
  registerCoreRoutes(app);
  registerDictionaryRoutes(app);
  registerExploreRoutes(app);
  registerSocialRoutes(app);
  registerCommunityRoutes(app);
  registerTuturAdatRoutes(app);
  registerUgcCommentLemmaRoutes(app, di);
}
