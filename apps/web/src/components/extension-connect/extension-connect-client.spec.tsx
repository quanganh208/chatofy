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
const signIn =
  vi.fn<
    (
      provider: string,
      options: Record<string, unknown>,
      authorizationParams?: Record<string, string>,
    ) => Promise<unknown>
  >();

vi.mock('@/clients/extension-sign-in-api-client', () => ({
  createExtensionSignInCode: (challenge: string) => createExtensionSignInCode(challenge),
}));
vi.mock('@/lib/extension-sign-in', async () => {
  const actual =
    await vi.importActual<typeof import('@/lib/extension-sign-in')>('@/lib/extension-sign-in');
  return { ...actual, deliverCodeToExtension: (code: string) => deliver(code) };
});
vi.mock('next-auth/react', () => ({
  signOut: (options: unknown) => signOut(options),
  signIn: (
    provider: string,
    options: Record<string, unknown>,
    authorizationParams?: Record<string, string>,
  ) =>
    authorizationParams === undefined
      ? signIn(provider, options)
      : signIn(provider, options, authorizationParams),
}));

const { ExtensionConnectClient } = await import('./extension-connect-client');
const { LocaleProvider } = await import('@/i18n/provider');

let root: Root | undefined;
let container: HTMLElement;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  createExtensionSignInCode.mockReset();
  deliver.mockReset();
  signOut.mockReset().mockResolvedValue(undefined);
  signIn.mockReset();
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  container.remove();
  vi.unstubAllGlobals();
});

function mount({
  googleSignIn = false,
  email = EMAIL,
  reauthError,
}: {
  googleSignIn?: boolean;
  email?: string;
  reauthError?: 'google' | 'server';
} = {}) {
  root = createRoot(container);
  act(() => {
    root?.render(
      <LocaleProvider>
        <ExtensionConnectClient
          email={email}
          challenge={CHALLENGE}
          googleSignIn={googleSignIn}
          reauthError={reauthError}
        />
      </LocaleProvider>,
    );
  });
}

/** The API's answer to a session whose last sign-in is too old. */
const reauthRequired = () => new ApiClientError({ code: 'REAUTH_REQUIRED', message: 'x' }, 403);

/** Types a password and submits the re-auth form, letting the sign-in settle. */
async function confirmPassword(password: string) {
  const field = container.querySelector<HTMLInputElement>('#extension-reauth-password');
  const form = field?.closest('form');
  if (!field || !form) throw new Error('no re-auth form');
  field.value = password;
  await act(async () => {
    form.requestSubmit();
    // The sign-in, then the second mint, then the extension's answer.
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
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

  describe('a sign-in too old to approve an extension', () => {
    it('asks for the password with one filled control, without signing out', async () => {
      const assign = vi.fn();
      vi.stubGlobal('location', { ...window.location, assign });
      createExtensionSignInCode.mockRejectedValue(reauthRequired());
      mount();
      await press('#extension-connect');

      expect(state()).toBe('reauth');
      expect(container.textContent).toContain(en['web.extensionConnect.reauthTitle']);
      expect(container.textContent).toContain(
        en['web.extensionConnect.signedInAs'].replace('{email}', EMAIL),
      );
      expect(container.querySelector('#extension-reauth-submit')?.textContent).toBe(
        en['web.extensionConnect.reauthSubmit'],
      );
      expect(container.querySelectorAll('.bg-primary')).toHaveLength(1);
      // A 403 is not a dead session: nothing navigates and nothing signs out.
      expect(assign).not.toHaveBeenCalled();
      expect(signOut).not.toHaveBeenCalled();
      expect(deliver).not.toHaveBeenCalled();
      // No Google on a deployment that does not offer it.
      expect(container.querySelector('#extension-reauth-google')).toBeNull();
    });

    it('signs in again as the same account, then mints and connects', async () => {
      createExtensionSignInCode.mockRejectedValueOnce(reauthRequired());
      createExtensionSignInCode.mockResolvedValueOnce({ code: 'after-reauth', expiresAt: 'x' });
      signIn.mockResolvedValue({ error: undefined, ok: true });
      deliver.mockResolvedValue('connected');
      mount();
      await press('#extension-connect');
      await confirmPassword('the-password');

      expect(signIn).toHaveBeenCalledWith('credentials', {
        email: EMAIL,
        password: 'the-password',
        redirect: false,
      });
      expect(createExtensionSignInCode).toHaveBeenCalledTimes(2);
      expect(deliver).toHaveBeenCalledWith('after-reauth');
      expect(state()).toBe('connected');
    });

    it.each([
      ['a wrong password', 'CredentialsSignin', 'web.auth.credentialsRejected'],
      ['a server fault', 'CallbackRouteError', 'web.auth.signInServerFault'],
    ] as const)('stays on the step and says so for %s', async (_label, error, key) => {
      createExtensionSignInCode.mockRejectedValue(reauthRequired());
      signIn.mockResolvedValue({ error, ok: false });
      mount();
      await press('#extension-connect');
      await confirmPassword('wrong');

      expect(state()).toBe('reauth');
      expect(container.querySelector('#extension-reauth-error')?.textContent).toBe(en[key]);
      expect(createExtensionSignInCode).toHaveBeenCalledTimes(1);
      expect(container.querySelector<HTMLButtonElement>('#extension-reauth-submit')?.disabled).toBe(
        false,
      );
    });

    it('offers Google as an outline, coming back to this page', async () => {
      createExtensionSignInCode.mockRejectedValue(reauthRequired());
      signIn.mockResolvedValue(undefined);
      mount({ googleSignIn: true });
      await press('#extension-connect');

      const google = container.querySelector<HTMLButtonElement>('#extension-reauth-google');
      expect(google).not.toBeNull();
      expect(container.querySelectorAll('.bg-primary')).toHaveLength(1);
      await act(async () => {
        google?.click();
        await Promise.resolve();
      });
      // `select_account` so the reader sees which account they are choosing.
      expect(signIn).toHaveBeenCalledWith(
        'google',
        { redirectTo: `/extension/connect?challenge=${CHALLENGE}` },
        { prompt: 'select_account' },
      );
    });

    it.each([
      ['google', 'web.extensionConnect.reauthGoogleRefused'],
      ['server', 'web.extensionConnect.reauthUnavailable'],
    ] as const)(
      'opens on the step, saying why, when a Google re-auth came back refused (%s)',
      (reauthError, key) => {
        mount({ googleSignIn: true, reauthError });
        expect(state()).toBe('reauth');
        expect(container.querySelector('#extension-reauth-error')?.textContent).toBe(en[key]);
        // Not about the password: the field is not marked invalid or pointed at it.
        const field = container.querySelector('#extension-reauth-password');
        expect(field?.getAttribute('aria-invalid')).not.toBe('true');
        expect(field?.getAttribute('aria-describedby') ?? '').not.toContain(
          'extension-reauth-error',
        );
        expect(createExtensionSignInCode).not.toHaveBeenCalled();
      },
    );

    it('points out a different account coming back from Google, before minting', async () => {
      createExtensionSignInCode.mockRejectedValue(reauthRequired());
      signIn.mockResolvedValue(undefined);
      mount({ googleSignIn: true });
      await press('#extension-connect');
      await act(async () => {
        container.querySelector<HTMLButtonElement>('#extension-reauth-google')?.click();
        await Promise.resolve();
      });
      act(() => root?.unmount());
      root = undefined;

      // The round trip returns as another account; the page loads afresh.
      const other = 'someone.else@example.com';
      mount({ email: other });
      expect(state()).toBe('confirm');
      expect(container.querySelector('[data-account-changed]')?.textContent).toBe(
        en['web.extensionConnect.accountChanged']
          .replaceAll('{email}', other)
          .replace('{previous}', EMAIL),
      );
      // Nothing is minted until the reader presses Connect for the account shown.
      expect(createExtensionSignInCode).toHaveBeenCalledTimes(1);
      expect(container.querySelectorAll('.bg-primary')).toHaveLength(1);
    });

    it('says nothing when the same account comes back, and forgets it on Connect', async () => {
      createExtensionSignInCode.mockRejectedValue(reauthRequired());
      signIn.mockResolvedValue(undefined);
      mount({ googleSignIn: true });
      await press('#extension-connect');
      await act(async () => {
        container.querySelector<HTMLButtonElement>('#extension-reauth-google')?.click();
        await Promise.resolve();
      });
      act(() => root?.unmount());
      root = undefined;

      mount({ email: EMAIL.toUpperCase() });
      expect(container.querySelector('[data-account-changed]')).toBeNull();
      expect(sessionStorage.length).toBe(1);

      createExtensionSignInCode.mockReturnValue(new Promise(() => {}));
      await press('#extension-connect');
      expect(sessionStorage.length).toBe(0);
    });
  });

  it('signs out to /login, coming back here, for another account', async () => {
    mount();
    await press('#extension-connect-other-account');
    expect(signOut).toHaveBeenCalledWith({
      redirectTo: `/login?next=${encodeURIComponent(`/extension/connect?challenge=${CHALLENGE}`)}`,
    });
  });
});
