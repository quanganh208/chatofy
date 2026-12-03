import type { ConfigService } from '@nestjs/config';
import { DEFAULT_WEB_BASE_URL, type Env } from '../config/env.schema';
import { getSmtpConfig } from '../../mail/mail.module';
import { getR2Config } from '../../storage/storage.module';

/** What the application's module graph actually contains. */
export interface ApplicationWiring {
  /** MAIL_SENDER is bound: the app mails users (verification, reset, invites). */
  sendsMail: boolean;
  /** An R2-backed storage token is bound: the app keeps avatars or recordings. */
  storesFiles: boolean;
}

export interface ProductionBootCheck {
  /** Reasons to refuse the boot; empty when it may start. */
  refuse: string[];
  /** Misconfigurations worth a log line but not an outage. */
  warn: string[];
}

/**
 * The production-only boot rules, as a pure function of config and wiring so
 * each case is testable without booting an application.
 *
 * WEB_BASE_URL is OPTIONAL at the schema level, but every application builds
 * user-facing URLs from it: mailed links, checkout return URLs, the CORS
 * fallback. Left at its default, they point at localhost: plausible-looking
 * and wrong, which is worse than a broken link a user can report. So any
 * production application refuses it.
 *
 * SMTP is required only of an application that mails. Without it NoopMailSender
 * silently drops every verification, reset and invite mail. Refuse rather than
 * warn: this mirrors the auth keys, where there is no "auth off" mode to fall
 * back to.
 *
 * Storage, by contrast, only WARNS. Mail is how an account is verified and
 * recovered, so a deployment that cannot send it is broken; avatars and
 * conversation audio are secondary, and refusing to boot over them would block
 * an unrelated hotfix. Their endpoints report the cause themselves with a 4xx;
 * this line makes the misconfiguration findable in a log instead of only
 * through a user complaint.
 */
export function checkProductionBoot(
  config: ConfigService<Env, true>,
  wiring: ApplicationWiring,
): ProductionBootCheck {
  const result: ProductionBootCheck = { refuse: [], warn: [] };
  if (config.get('NODE_ENV', { infer: true }) !== 'production') return result;

  if (wiring.sendsMail && getSmtpConfig(config) === undefined) {
    result.refuse.push('SMTP_USER/SMTP_PASS are not both set');
  }
  if (config.get('WEB_BASE_URL', { infer: true }) === DEFAULT_WEB_BASE_URL) {
    result.refuse.push(
      `WEB_BASE_URL is still the default (${DEFAULT_WEB_BASE_URL})`,
    );
  }
  if (wiring.storesFiles && getR2Config(config) === undefined) {
    result.warn.push(
      'Object storage is not configured — R2_ACCOUNT_ID/R2_ACCESS_KEY_ID/' +
        'R2_SECRET_ACCESS_KEY/R2_BUCKET/R2_PUBLIC_BASE_URL must all be set. ' +
        'Avatar and conversation-audio storage will be refused; everything else works.',
    );
  }
  return result;
}
