import {
  Logger,
  type INestApplicationContext,
  type Type,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ModulesContainer, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { WsAdapter } from '@nestjs/platform-ws';
import type { Env } from '../config/env.schema';
import { applyServiceEdge } from '../../internal-http/apply-service-edge';
import { requestIdMiddleware } from '../middleware/request-id.middleware';
import { registerNarrowBodyLimits } from '../middleware/narrow-body-limits';
import { MAIL_SENDER } from '../../mail/interfaces/mail-sender.interface';
import { AVATAR_STORAGE } from '../../storage/interfaces/avatar-storage.interface';
import { CONVERSATION_AUDIO_STORAGE } from '../../storage/interfaces/conversation-audio-storage.interface';
import { setupSwagger } from '../swagger/setup-swagger';
import { checkProductionBoot } from './production-boot-check';

/**
 * Creates, configures and starts one HTTP + WebSocket application: the
 * monolith's `main.ts` and every service's main boot through here, so the edge
 * each one presents (body limits, proxy trust, CORS, request ids, the
 * `/internal` gate, docs, shutdown hooks) cannot drift between them.
 */
export async function createServiceApp(
  rootModule: Type<unknown>,
): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(rootModule, {
    // Basic logger levels; swap for nestjs-pino integration later
    logger: ['error', 'warn', 'log'],
  });

  // Per-path body ceilings, registered BEFORE the 12mb parser below and
  // deliberately not with it — see the function for why order decides which
  // limit wins, and why it is a function rather than three inline lines.
  registerNarrowBodyLimits(app);

  // Raise the JSON body limit so POST /translate can carry base64 audio for a
  // short utterance. Must run before listen so it replaces the default parser.
  app.useBodyParser('json', { limit: '12mb' });

  // Raw WebSocket adapter (ws) — registered before listen so gateway picks it up
  app.useWebSocketAdapter(new WsAdapter(app));

  // Zod-validated env (defaults included) — the single config read path, with
  // no exception left in src: the Prisma clients take their connection strings
  // from here too, so a key absent from the schema is readable by nothing.
  const config = app.get(ConfigService<Env, true>);

  // Which production rules apply follows from what the module graph holds, not
  // from a flag each main would have to keep true by hand: an application
  // that binds the mail sender is held to SMTP, one that binds storage gets
  // the R2 warning.
  const boot = checkProductionBoot(config, {
    sendsMail: binds(app, MAIL_SENDER),
    storesFiles:
      binds(app, AVATAR_STORAGE) || binds(app, CONVERSATION_AUDIO_STORAGE),
  });
  if (boot.refuse.length > 0) {
    throw new Error(
      `Refusing to boot in production: ${boot.refuse.join(' and ')}`,
    );
  }
  for (const warning of boot.warn) new Logger('bootstrap').warn(warning);

  // Before anything reads an IP. The auth routes are rate limited per client
  // address, and Express decides what "client address" means from this: with it
  // unset behind a proxy, every request appears to come from the proxy and the
  // limit becomes a shared bucket that one attacker can exhaust for everybody.
  const trustProxyHops = config.get('TRUST_PROXY_HOPS', { infer: true });
  if (trustProxyHops > 0) app.set('trust proxy', trustProxyHops);

  // CORS — the web origin unless CORS_ORIGIN lists others (or '*'). `||`, not
  // `??`: a blank `CORS_ORIGIN=` line reaches ConfigService as '' — see
  // mail.module.ts. `.origin` drops any path or trailing slash.
  const corsOrigin =
    config.get('CORS_ORIGIN', { infer: true }) ||
    new URL(config.get('WEB_BASE_URL', { infer: true })).origin;
  const origins =
    corsOrigin === '*' ? '*' : corsOrigin.split(',').map((o) => o.trim());
  app.enableCors({ origin: origins, credentials: origins !== '*' });

  // Correlation id for every HTTP request (Express 5: app.use, not forRoutes).
  app.use(requestIdMiddleware);

  // The `/internal` path gate and the request-credential scope.
  applyServiceEdge(app);

  // Global pipeline (filter + interceptors + validation pipe) is registered as
  // DI providers in CommonModule so they also load in module-based e2e tests.

  // OpenAPI / Swagger UI at /docs — non-production only (gated on NODE_ENV).
  const docsMounted = setupSwagger(app);

  // Without this, Nest never calls onModuleDestroy on SIGTERM and every
  // lifecycle-based teardown in the app is decoration — the Redis connection
  // above all, which would be dropped rather than closed on every deploy.
  app.enableShutdownHooks();

  const port = config.get('PORT', { infer: true });
  await app.listen(port);

  // The address this process is actually listening on, as a clickable startup
  // log. Deliberately the LOCAL address rather than a configurable public one:
  // behind a proxy the two differ, and a log line does not earn an env var that
  // nothing else reads. The public origin that DOES have to be right is
  // `WEB_BASE_URL`, because mailed links are built from it.
  const baseUrl = `http://localhost:${port}`;
  const logger = new Logger('Bootstrap');
  logger.log(`Application is running on: ${baseUrl}`);
  if (docsMounted) {
    logger.log(`Swagger docs available at: ${baseUrl}/docs`);
  }
  return app;
}

/**
 * Whether any module in the application provides `token`.
 *
 * Read from the module registry, never by trying `app.get(token)` and catching
 * the miss: NestFactory runs every call on the application inside its
 * abort-on-error zone, so a lookup that misses ends the process before any
 * catch sees it. The monolith binds every token and never missed one; a split
 * service that sends no mail would die at boot.
 */
export function binds(app: INestApplicationContext, token: symbol): boolean {
  for (const module of app.get(ModulesContainer).values()) {
    if (module.providers.has(token)) return true;
  }
  return false;
}
