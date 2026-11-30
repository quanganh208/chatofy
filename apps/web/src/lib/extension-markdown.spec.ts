import { createTranslator, en } from '@chatofy/i18n';
import { describe, expect, it } from 'vitest';
import { extensionMarkdown } from './extension-markdown';
import { popupLabels } from './extension-page-content';

const ORIGIN = 'https://chatofy.example';
const t = createTranslator(en);
const RELEASE = {
  version: '0.2.0',
  publishedAt: '2026-11-28T12:00:00Z',
  releaseUrl: 'https://github.com/quanganh208/chatofy/releases/tag/extension-v0.2.0',
  assetUrl: 'https://github.com/quanganh208/chatofy/releases/download/extension-v0.2.0/x.zip',
  size: 1_234_567,
};

/** The twin says what the page says, in each of the page's three release states. */
describe('extensionMarkdown', () => {
  it('offers the download and the version when a build is published', () => {
    const md = extensionMarkdown(t, ORIGIN, 'en', { status: 'found', release: RELEASE });
    expect(md.startsWith(`# ${en['web.meta.extension']}`)).toBe(true);
    expect(md).toContain('Version 0.2.0 · November 28, 2026 · 1.2 MB');
    expect(md).toContain(`(${ORIGIN}/extension/download)`);
    expect(md).toContain(`(${RELEASE.releaseUrl})`);
  });

  it('offers no download before the first build, and says one is coming', () => {
    const md = extensionMarkdown(t, ORIGIN, 'en', { status: 'none' });
    expect(md).toContain(en['web.extensionPage.noRelease']);
    expect(md).not.toContain('/extension/download');
  });

  it('points at GitHub when the release could not be checked', () => {
    const md = extensionMarkdown(t, ORIGIN, 'en', { status: 'unavailable' });
    expect(md).toContain(en['web.extensionPage.unavailable']);
    expect(md).toContain('https://github.com/quanganh208/chatofy/releases');
    expect(md).not.toContain('/extension/download');
  });

  it('carries every step, permission and fix, with the popup labels filled in', () => {
    const md = extensionMarkdown(t, ORIGIN, 'en', { status: 'none' });
    for (const key of [
      'web.extensionPage.installStepThree',
      'web.extensionPage.updateLead',
      'web.extensionPage.updateFirstVersion',
      'web.extensionPage.updateStepOne',
      'web.extensionPage.updateStepTwo',
      'web.extensionPage.permTabCapture',
      'web.extensionPage.troubleDeveloperModeAnswer',
      'web.extensionPage.privacySignIn',
    ] as const) {
      expect(md).toContain(en[key]);
    }
    expect(md).toContain(`“${en['extension.settings.outbound']}”`);
    expect(md).toContain(`“${en['extension.options.translation']}”`);
    expect(md).toContain(`“${en['extension.popup.allowMicrophone']}”`);
    expect(md).toContain(`“${en['extension.popup.start']}”`);
    expect(md).toContain(`“${en['extension.update.reload']}”`);
    expect(md).toContain(t('web.extensionPage.updateSameFolder', popupLabels(t)));
    expect(md).not.toMatch(
      /\{(setting|action|settingsPage|popupAllow|translation|sites|about|restart|start)\}/,
    );
  });

  it('links absolutely, so an agent can follow it without the page', () => {
    const md = extensionMarkdown(t, ORIGIN, 'en', { status: 'found', release: RELEASE });
    for (const [, href] of md.matchAll(/\]\(([^)]+)\)/g)) {
      expect(href).toMatch(/^https:\/\//);
    }
  });
});
