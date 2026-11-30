import { describe, expect, it } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { DEFAULT_WEB_BASE_URL, type Env } from '../config/env.schema';
import { checkProductionBoot } from './production-boot-check';

/** A ConfigService over a plain map: absent keys read as undefined. */
function configOf(values: Record<string, unknown>): ConfigService<Env, true> {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService<Env, true>;
}

const READY = {
  NODE_ENV: 'production',
  WEB_BASE_URL: 'https://chatofy.example',
  SMTP_HOST: 'smtp.example.test',
  SMTP_PORT: 587,
  SMTP_USER: 'mailer@example.test',
  SMTP_PASS: 'not-a-real-password',
  R2_ACCOUNT_ID: 'account',
  R2_ACCESS_KEY_ID: 'key-id',
  R2_SECRET_ACCESS_KEY: 'not-a-real-secret',
  R2_BUCKET: 'bucket',
  R2_PUBLIC_BASE_URL: 'https://media.example',
};
const EVERYTHING = { sendsMail: true, storesFiles: true };
const NOTHING = { sendsMail: false, storesFiles: false };

describe('checkProductionBoot', () => {
  it('passes a fully configured production application', () => {
    expect(checkProductionBoot(configOf(READY), EVERYTHING)).toEqual({
      refuse: [],
      warn: [],
    });
  });

  it('checks nothing outside production', () => {
    const config = configOf({ NODE_ENV: 'development' });
    expect(checkProductionBoot(config, EVERYTHING)).toEqual({
      refuse: [],
      warn: [],
    });
  });

  it('refuses an application that mails users when SMTP is missing', () => {
    const config = configOf({ ...READY, SMTP_USER: undefined });
    expect(checkProductionBoot(config, EVERYTHING).refuse).toEqual([
      'SMTP_USER/SMTP_PASS are not both set',
    ]);
  });

  it('does not ask SMTP of an application that never mails', () => {
    const config = configOf({ ...READY, SMTP_USER: undefined });
    expect(checkProductionBoot(config, NOTHING).refuse).toEqual([]);
  });

  // Checkout return URLs and the CORS fallback read it too, so an application
  // that never mails is held to it as well.
  it('refuses the default WEB_BASE_URL whether or not the application mails', () => {
    const config = configOf({ ...READY, WEB_BASE_URL: DEFAULT_WEB_BASE_URL });
    for (const wiring of [EVERYTHING, NOTHING]) {
      expect(checkProductionBoot(config, wiring).refuse).toEqual([
        `WEB_BASE_URL is still the default (${DEFAULT_WEB_BASE_URL})`,
      ]);
    }
  });

  it('warns, without refusing, when an application that stores files has no R2', () => {
    const config = configOf({ ...READY, R2_BUCKET: undefined });
    const result = checkProductionBoot(config, EVERYTHING);
    expect(result.refuse).toEqual([]);
    expect(result.warn).toHaveLength(1);
    expect(result.warn[0]).toMatch(/Object storage is not configured/);
  });

  it('says nothing about R2 to an application without storage', () => {
    const config = configOf({ ...READY, R2_BUCKET: undefined });
    expect(checkProductionBoot(config, NOTHING).warn).toEqual([]);
  });
});
