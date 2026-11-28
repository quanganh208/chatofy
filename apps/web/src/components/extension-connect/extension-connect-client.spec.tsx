// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '@chatofy/i18n';
import { ApiClientError, NetworkError } from '@chatofy/api-client';
import type { DeliveryOutcome } from '@/lib/extension-sign-in';

/**
 * The confirm step of `/extension/connect`: Connect mints a code and hands it to the
 * extension, and every answer the extension can give lands on its own screen.
 */
const CHALLENGE = 'c'.repeat(43);
const EMAIL = 'reader@example.com';

const createExtensionSignInCode = vi.fn<(challenge: string) => Promise<unknown>>();
const deliver = vi.fn<(code: string) => Promise<DeliveryOutcome>>();
const signOut = vi.fn<(options: unknown) => Promise<void>>();

vi.mock('@/clients/extension-sign-in-api-client', () => ({
  createExtensionSignInCode: (challenge: string) => createExtensionSignInCode(challenge),
}));
vi.mock('@/lib/extension-sign-in', async () => {
  const actual =
    await vi.importActual<typeof import('@/lib/extension-sign-in')>('@/lib/extension-sign-in');
  return { ...actual, deliverCodeToExtension: (code: string) => deliver(code) };
});
vi.mock('next-auth/react', () => ({ signOut: (options: unknown) => signOut(options) }));

const { ExtensionConnectClient } = await import('./extension-connect-client');
const { LocaleProvider } = await import('@/i18n/provider');

let root: Root | undefined;
let container: HTMLElement;

beforeEach(() => {
  localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  createExtensionSignInCode.mockReset();
  deliver.mockReset();
  signOut.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  container.remove();
  vi.unstubAllGlobals();
});

function mount() {
  root = createRoot(container);
  act(() => {
    root?.render(
      <LocaleProvider>
        <ExtensionConnectClient email={EMAIL} challenge={CHALLENGE} />
      </LocaleProvider>,
    );
  });
}

async function press(selector: string) {
  const button = container.querySelector<HTMLButtonElement>(selector);
  if (!button) throw new Error(`no ${selector}`);
  await act(async () => {
    button.click();
    // The code, then the extension's answer: two settled promises before the last view.
    await Promise.resolve();
  });
}

const state = () =>
  container.querySelector('[data-extension-connect]')?.getAttribute('data-extension-connect');

describe('ExtensionConnectClient', () => {
  it('confirms the account with Connect as the one filled control', () => {
    mount();
    expect(state()).toBe('confirm');
    expect(container.textContent).toContain(
      en['web.extensionConnect.signedInAs'].replace('{email}', EMAIL),
    );
    expect(container.querySelector('#extension-connect')?.textContent).toBe(
      en['web.extensionConnect.connect'],
    );
    expect(container.querySelectorAll('.bg-primary')).toHaveLength(1);
  });

  it('clears a return the register form kept, once signed in and back here', async () => {
    const { savePendingExtensionConnect, readPendingExtensionConnect } =
      await import('@/lib/pending-extension-connect');
    savePendingExtensionConnect(CHALLENGE);
    mount();
    expect(readPendingExtensionConnect()).toBeNull();
  });

  it('mints a code for this challenge and reports the extension connected', async () => {
    createExtensionSignInCode.mockResolvedValue({ code: 'one-time', expiresAt: 'x' });
    deliver.mockResolvedValue('connected');
    mount();
    await press('#extension-connect');

    expect(createExtensionSignInCode).toHaveBeenCalledWith(CHALLENGE);
    expect(deliver).toHaveBeenCalledWith('one-time');
    expect(state()).toBe('connected');
    expect(container.textContent).toContain(en['web.extensionConnect.doneTitle']);
    expect(container.querySelector('button')).toBeNull();
  });

  it('shows Connecting while it waits, with both buttons disabled', async () => {
    createExtensionSignInCode.mockReturnValue(new Promise(() => {}));
    mount();
    await press('#extension-connect');
    expect(state()).toBe('connecting');
    const connect = container.querySelector<HTMLButtonElement>('#extension-connect');
    expect(connect?.disabled).toBe(true);
    expect(connect?.textContent).toBe(en['web.extensionConnect.connecting']);
    expect(
      container.querySelector<HTMLButtonElement>('#extension-connect-other-account')?.disabled,
    ).toBe(true);
  });

  it('says the link expired, with nothing to press', async () => {
    createExtensionSignInCode.mockResolvedValue({ code: 'c', expiresAt: 'x' });
    deliver.mockResolvedValue('expired');
    mount();
    await press('#extension-connect');
    expect(state()).toBe('expired');
    expect(container.textContent).toContain(en['web.extensionConnect.expired']);
    expect(container.querySelector('button, a')).toBeNull();
  });

  it('links to the extension page when the extension cannot be reached', async () => {
    createExtensionSignInCode.mockResolvedValue({ code: 'c', expiresAt: 'x' });
    deliver.mockResolvedValue('unreachable');
    mount();
    await press('#extension-connect');
    expect(state()).toBe('unreachable');
    expect(container.textContent).toContain(en['web.extensionConnect.extensionUnreachable']);
    const link = container.querySelector('a');
    expect(link?.getAttribute('href')).toBe('/extension');
    expect(link?.textContent).toBe(en['web.extensionConnect.getExtension']);
  });

  it.each([
    ['the extension fails to redeem the code', () => deliver.mockResolvedValue('failed')],
    [
      'the API cannot be reached',
      () => createExtensionSignInCode.mockRejectedValue(new NetworkError('offline', false)),
    ],
    [
      'the API answers 500',
      () =>
        createExtensionSignInCode.mockRejectedValue(
          new ApiClientError({ code: 'INTERNAL_ERROR', message: 'x' }, 500),
        ),
    ],
  ])('offers Connect again when %s', async (_label, arrange) => {
    createExtensionSignInCode.mockResolvedValue({ code: 'c', expiresAt: 'x' });
    arrange();
    mount();
    await press('#extension-connect');
    expect(state()).toBe('failed');
    expect(container.querySelector('#extension-connect-error')?.textContent).toBe(
      en['web.extensionConnect.failed'],
    );
    expect(container.querySelector<HTMLButtonElement>('#extension-connect')?.disabled).toBe(false);

    createExtensionSignInCode.mockResolvedValue({ code: 'second', expiresAt: 'x' });
    deliver.mockResolvedValue('connected');
    await press('#extension-connect');
    expect(state()).toBe('connected');
  });

  it('sends a 401 that survived renewal back through sign-in to this page', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    createExtensionSignInCode.mockRejectedValue(
      new ApiClientError({ code: 'UNAUTHORIZED', message: 'x' }, 401),
    );
    mount();
    await press('#extension-connect');
    expect(assign).toHaveBeenCalledWith(
      `/login?next=${encodeURIComponent(`/extension/connect?challenge=${CHALLENGE}`)}`,
    );
    expect(deliver).not.toHaveBeenCalled();
  });

  it('signs out to /login, coming back here, for another account', async () => {
    mount();
    await press('#extension-connect-other-account');
    expect(signOut).toHaveBeenCalledWith({
      redirectTo: `/login?next=${encodeURIComponent(`/extension/connect?challenge=${CHALLENGE}`)}`,
    });
  });
});
