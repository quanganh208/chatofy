// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTranslator, en } from '@chatofy/i18n';
import type { AvailableUpdate } from '../update-check';
import type { UpdateFailureReason } from '../update-package';
import type { installLatest } from '../update-run';
import {
  filledControls,
  harness,
  installChrome,
  renderPage,
  unmountPage,
  until,
} from './page-test-harness';

/**
 * The update page's two ways in — the first-run guide and the one-button saved
 * folder — the popup's "update on arrival", and every failure's one way on.
 *
 * The folder, the install and the release check are stubbed at their modules:
 * happy-dom has no File System Access API and no IndexedDB, and what is under test
 * here is which screen the page draws and which call each button makes.
 */

vi.setConfig({ testTimeout: 20_000 });

const t = createTranslator(en);

type Install = typeof installLatest;

const stub = {
  saved: null as FileSystemDirectoryHandle | null,
  access: 'granted' as PermissionState | null,
  picked: null as FileSystemDirectoryHandle | null,
  available: null as AvailableUpdate | null,
  install: vi.fn<Install>(),
  pick: vi.fn(),
  allow: vi.fn(),
};

vi.mock('../update-folder-handle', async (original) => ({
  ...(await original<typeof import('../update-folder-handle')>()),
  loadSavedFolder: () => Promise.resolve(stub.saved),
  writeAccess: () => Promise.resolve(stub.access),
  allowWriting: (...args: unknown[]) => {
    stub.allow(...args);
    return Promise.resolve();
  },
  pickFolder: () => {
    stub.pick();
    return Promise.resolve(stub.picked);
  },
  saveFolder: () => Promise.resolve(),
  directoryFolder: () => ({}),
}));
vi.mock('../update-run', async (original) => ({
  ...(await original<typeof import('../update-run')>()),
  installLatest: (...args: Parameters<Install>) => stub.install(...args),
}));
vi.mock('../update-check', async (original) => ({
  ...(await original<typeof import('../update-check')>()),
  checkForUpdate: () => Promise.resolve(stub.available),
}));

const folder = (name: string) => ({ name }) as FileSystemDirectoryHandle;

/** An install that stops for `reason`, thrown as the page's own `UpdateFailure`. */
const failingWith = (reason: UpdateFailureReason) => async () => {
  const { UpdateFailure } = await import('../update-package');
  throw new UpdateFailure(reason, 'stubbed', { folderVersion: '0.3.0' });
};

/** An install that reports its stages and then never settles, so its progress stays on screen. */
const hangingAfter =
  (stage: 'downloading' | 'installing'): Install =>
  ({ onStage }) => {
    onStage('downloading');
    if (stage === 'installing') onStage('installing', '0.5.0');
    return new Promise(() => undefined);
  };

async function open(hash = '') {
  installChrome();
  const runtime = (globalThis as { chrome: { runtime: Record<string, unknown> } }).chrome.runtime;
  runtime.getManifest = () => ({ version: '0.4.0', key: 'the-key' });
  runtime.id = 'the-id';
  await renderPage(async () => {
    const { UpdatePage } = await import('../../entrypoints/update/update-page');
    return <UpdatePage />;
  }, hash);
}

const byId = (id: string) => document.getElementById(id);
const click = (id: string) => act(() => byId(id)!.click());

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(stub, { saved: null, access: 'granted', picked: null, available: null });
  stub.install.mockReset();
  stub.pick.mockReset();
  stub.allow.mockReset();
  (window as { showDirectoryPicker?: unknown }).showDirectoryPicker = () => undefined;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(async () => {
  await unmountPage();
  delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the update page’s first run', () => {
  it('opens on the guide: which folder, why, and what Chrome will ask', async () => {
    await open();
    await until(() => byId('first-run') !== null);
    const guide = byId('first-run')!.textContent;
    expect(guide).toContain(t('extension.update.firstRunWhich'));
    expect(guide).toContain(t('extension.update.firstRunWhy'));
    expect(guide).toContain(t('extension.update.firstRunPrompt'));
    expect(filledControls().map((el) => el.textContent)).toEqual([
      t('extension.update.chooseFolder'),
    ]);
  });

  it('opens the picker on the click, and comes back to the guide when it is closed', async () => {
    await open();
    await until(() => byId('primary') !== null);
    click('primary');
    await until(() => byId('first-run') !== null);
    expect(stub.pick).toHaveBeenCalledOnce();
    expect(stub.install).not.toHaveBeenCalled();
  });

  it('does not start on arrival without a saved folder, even from the popup', async () => {
    await open('#start');
    await until(() => byId('first-run') !== null);
    expect(stub.pick).not.toHaveBeenCalled();
    expect(stub.install).not.toHaveBeenCalled();
  });

  it('opens Chrome’s Extensions page at Chatofy, where the folder is named', async () => {
    await open();
    await until(() => byId('open-extensions') !== null);
    click('open-extensions');
    expect(harness.opened).toEqual(['chrome://extensions/?id=the-id']);
  });
});

describe('the update page with a saved folder', () => {
  it('is one button, without the guide, and says nothing about Chrome asking', async () => {
    stub.saved = folder('chatofy-extension');
    await open();
    await until(() => byId('saved-folder') !== null);
    expect(byId('saved-folder')!.textContent).toBe(
      t('extension.update.savedFolder', { folder: 'chatofy-extension' }),
    );
    expect(byId('first-run')).toBeNull();
    expect(byId('permission-hint')).toBeNull();
    expect(filledControls().map((el) => el.textContent)).toEqual([
      t('extension.update.installNow'),
    ]);
    expect(stub.install).not.toHaveBeenCalled();
  });

  it('says Chrome will ask again only when it no longer holds the permission', async () => {
    stub.saved = folder('chatofy-extension');
    stub.access = 'prompt';
    await open();
    await until(() => byId('permission-hint') !== null);
    expect(byId('permission-hint')!.textContent).toBe(t('extension.update.savedFolderAsk'));
  });

  it('asks for the permission on the click, then shows the progress in words', async () => {
    stub.saved = folder('chatofy-extension');
    stub.access = 'prompt';
    stub.install.mockImplementation(hangingAfter('installing'));
    await open();
    await until(() => byId('primary') !== null);
    click('primary');
    await until(() => byId('progress')?.getAttribute('data-kind') === 'installing');
    expect(stub.allow).toHaveBeenCalledOnce();
    expect(byId('status')!.textContent).toContain(
      t('extension.update.progressStep', { step: 3, total: 3 }),
    );
    expect(byId('status')!.textContent).toContain(
      t('extension.update.installing', { version: '0.5.0' }),
    );
    // Nothing left to decide while it runs.
    expect(filledControls()).toHaveLength(0);
  });

  it('starts on arrival from the popup when Chrome still lets it write the folder', async () => {
    stub.saved = folder('chatofy-extension');
    stub.install.mockImplementation(hangingAfter('downloading'));
    await open('#start');
    await until(() => byId('progress')?.getAttribute('data-kind') === 'downloading');
    expect(stub.install).toHaveBeenCalledOnce();
    expect(stub.pick).not.toHaveBeenCalled();
    // Cleared, so reloading the tab does not start a second run.
    expect(location.hash).toBe('');
  });

  it('waits for the click from the popup when Chrome would have to ask', async () => {
    stub.saved = folder('chatofy-extension');
    stub.access = 'prompt';
    await open('#start');
    await until(() => byId('permission-hint') !== null);
    expect(stub.install).not.toHaveBeenCalled();
  });

  it('shows the finished update and its restart, with no control left', async () => {
    stub.saved = folder('chatofy-extension');
    stub.install.mockResolvedValue('0.5.0');
    const reload = vi.fn();
    await open();
    (globalThis as { chrome: { runtime: Record<string, unknown> } }).chrome.runtime.reload = reload;
    click('primary');
    await until(() => byId('progress')?.getAttribute('data-kind') === 'done');
    expect(byId('status')!.textContent).toContain(
      t('extension.update.restarting', { version: '0.5.0' }),
    );
    expect(filledControls()).toHaveLength(0);
  });
});

describe('an update that stops', () => {
  const ACTIONS: Record<
    Exclude<UpdateFailureReason, 'not-newer'>,
    'retry' | 'choose-folder' | 'manual'
  > = {
    unsupported: 'manual',
    // A release without its package is a stop, not news that this copy is current.
    'no-release': 'manual',
    permission: 'choose-folder',
    'wrong-folder': 'choose-folder',
    'other-copy': 'choose-folder',
    download: 'retry',
    'bad-package': 'manual',
    write: 'retry',
  };

  // Retrying would ask the same server the same question, so nothing is
  // pressed on the reader: the news, and updating by hand, quietly.
  it.each(['not-newer'] as const)(
    'stopped for %s says the version is the latest, with no filled step',
    async (reason) => {
      stub.saved = folder('chatofy-extension');
      stub.install.mockImplementation(failingWith(reason));
      await open();
      click('primary');
      await until(() => byId('failure') !== null);
      expect(byId('failure')!.getAttribute('data-reason')).toBe(reason);
      expect(byId('problem-text')!.textContent).toBe(t('extension.update.upToDate'));
      expect(byId('problem-text')!.getAttribute('role')).toBe('status');
      expect(byId('problem')).toBeNull();
      expect(filledControls()).toHaveLength(0);
      expect(byId('primary')).toBeNull();
      click('manual');
      expect(harness.opened.at(-1)).toMatch(/\/extension#update$/);
    },
  );

  it.each(Object.entries(ACTIONS))(
    'stopped for %s offers exactly one next step: %s',
    async (reason, action) => {
      stub.saved = folder('chatofy-extension');
      stub.install.mockImplementation(failingWith(reason as UpdateFailureReason));
      await open();
      click('primary');
      await until(() => byId('failure') !== null);
      expect(byId('failure')!.getAttribute('data-reason')).toBe(reason);
      expect(filledControls().map((el) => el.getAttribute('data-action'))).toEqual([action]);
      expect(byId('problem-text')!.textContent).not.toMatch(/\{\w+\}/);
      // Updating by hand stays one click away from every failure.
      expect(byId('manual') !== null).toBe(action !== 'manual');

      stub.install.mockClear();
      stub.install.mockImplementation(hangingAfter('downloading'));
      click('primary');
      if (action === 'retry') {
        await until(() => stub.install.mock.calls.length === 1);
        expect(stub.pick).not.toHaveBeenCalled();
      } else if (action === 'choose-folder') {
        await until(() => stub.pick.mock.calls.length === 1);
      } else {
        expect(harness.opened.at(-1)).toMatch(/\/extension#update$/);
      }
    },
  );

  it('says so at rest, with updating by hand, when the browser cannot edit folders', async () => {
    delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
    await open();
    await until(() => byId('failure') !== null);
    expect(byId('problem-text')!.textContent).toBe(t('extension.update.errorUnsupported'));
    expect(filledControls().map((el) => el.textContent)).toEqual([
      t('extension.update.actionManual'),
    ]);
  });
});

describe('what’s new', () => {
  it('shows the release notes as text, never as HTML', async () => {
    stub.available = {
      version: '0.5.0',
      downloadUrl: 'https://chatofy.example/extension/download',
      notes: '## Fixes\n- Faster start\n- <img src=x onerror="alert(1)">',
    };
    await open();
    await until(() => byId('whats-new') !== null);
    const notes = byId('whats-new')!;
    expect(notes.querySelector('h2')!.textContent).toBe(
      t('extension.update.notesTitle', { version: '0.5.0' }),
    );
    expect(notes.querySelector('img')).toBeNull();
    expect([...notes.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      'Faster start',
      '<img src=x onerror="alert(1)">',
    ]);
  });

  it('leaves the section out when the release has no notes', async () => {
    stub.available = {
      version: '0.5.0',
      downloadUrl: 'https://chatofy.example/extension/download',
    };
    await open();
    await until(() => byId('primary') !== null);
    expect(byId('whats-new')).toBeNull();
  });
});
