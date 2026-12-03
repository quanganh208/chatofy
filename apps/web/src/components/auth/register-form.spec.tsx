// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthMessage } from '@chatofy/types';
import { ApiClientError } from '@chatofy/api-client';
import { en } from '@chatofy/i18n';

const register = vi.fn<(body: unknown) => Promise<AuthMessage>>();

vi.mock('@/clients/api-client', () => ({
  register: (body: unknown) => register(body),
}));

const { RegisterForm } = await import('./register-form');
const { LocaleProvider } = await import('@/i18n/provider');

let root: Root | undefined;
let container: HTMLElement;

beforeEach(() => {
  localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  register.mockReset();
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  container.remove();
});

function render(next?: string) {
  act(() => {
    root = createRoot(container);
    root.render(
      <LocaleProvider>
        <RegisterForm next={next} />
      </LocaleProvider>,
    );
  });
}

const inputById = (id: string) => container.querySelector<HTMLInputElement>(`#${id}`)!;

// Plain `input.value = x` does not reach a CONTROLLED input's React state:
// React overrides the DOM node's own `value` setter to track changes, and a
// direct assignment bypasses that override, so the following `input` event
// fires against a tracker that never saw the new value and is dropped as a
// no-op. Going through the native setter first is the standard workaround.
function setValue(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(
    input,
    value,
  );
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function submit() {
  await act(async () => {
    setValue(inputById('register-name'), 'Ada Lovelace');
    setValue(inputById('register-email'), 'ada@example.com');
    setValue(inputById('register-password'), 'correct horse battery staple');
    await Promise.resolve();
  });
  await act(async () => {
    container
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    for (let tick = 0; tick < 5; tick += 1) await Promise.resolve();
  });
}

describe('RegisterForm', () => {
  it('shows a fixed confirmation on 202 and signs nobody in', async () => {
    render();
    register.mockResolvedValueOnce({
      code: 'REGISTRATION_ACCEPTED',
      message: 'whatever the API happens to say',
    });
    await submit();

    expect(register).toHaveBeenCalledWith({
      email: 'ada@example.com',
      password: 'correct horse battery staple',
      name: 'Ada Lovelace',
      // The language the verification mail is written in. It rides the request
      // because there is no row yet to store it on — the row is what redeeming that
      // mail's link creates.
      locale: 'en',
    });
    // The API answers a fresh and an already-registered address identically —
    // the confirmation is a fixed string, not the API's own message, so it
    // cannot vary even if a future response body did.
    const success = container.querySelector('#register-success')!;
    expect(success.getAttribute('role')).toBe('status');
    expect(success.textContent).toBe(
      'Check your email. We sent a link to finish creating your account.',
    );
    expect(container.textContent).not.toContain('whatever the API happens to say');
    // No form left to submit a second time, and nothing that looks like a
    // signed-in state.
    expect(container.querySelector('form')).toBeNull();
  });

  it('has the confirmation region on screen before there is anything to confirm', async () => {
    // A live region has to exist BEFORE its content changes for assistive
    // technology to report the change — `auth-alert.tsx` records the rule for the
    // failure path. This branch used to create the paragraph in the same commit
    // that removed the form, which announces unreliably and drops focus to
    // `<body>` with it.
    render();
    const notice = container.querySelector('#register-success');
    expect(notice?.getAttribute('role')).toBe('status');
    expect(notice?.textContent).toBe('');

    register.mockResolvedValueOnce({ code: 'REGISTRATION_ACCEPTED', message: 'ignored' });
    await submit();

    // The same node, filled in — not a new one carrying the same id.
    expect(container.querySelector('#register-success')).toBe(notice);
    expect(document.activeElement).toBe(notice);
  });

  it('flags every field, because nothing here knows which one was refused', async () => {
    // The API does say: `apiErrorSchema` carries `details[].path`, and the
    // exceptions filter fills it from Zod. `authErrorMessage` reduces the error to
    // one string before this form sees it, so all three fields carry the flag.
    // A deliberate trade, recorded in the form. If `authErrorMessage` ever returns
    // structure, this test is the one that should change.
    render();
    for (const id of ['register-name', 'register-email', 'register-password']) {
      expect(inputById(id).getAttribute('aria-invalid'), id).toBeNull();
    }

    register.mockRejectedValueOnce(
      new ApiClientError({ code: 'VALIDATION_FAILED', message: 'Password is too short' }, 400),
    );
    await submit();

    for (const id of ['register-name', 'register-email', 'register-password']) {
      expect(inputById(id).getAttribute('aria-invalid'), id).toBe('true');
      // The error comes first; the password field also keeps its requirement line.
      expect(inputById(id).getAttribute('aria-describedby')?.split(' ')[0], id).toBe(
        'register-error',
      );
    }
    expect(inputById('register-password').getAttribute('aria-describedby')).toBe(
      'register-error register-password-requirement',
    );
    expect(container.querySelector('#register-error')).not.toBeNull();
  });

  it('announces a refusal in the reader’s words, not the API’s', async () => {
    render();
    register.mockRejectedValueOnce(
      new ApiClientError({ code: 'VALIDATION_FAILED', message: 'Password is too short' }, 400),
    );
    await submit();

    const error = container.querySelector('#register-error')!;
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.textContent).toBe(en['web.auth.createFailed']);
    // The form survives a failed submit — nothing was created.
    expect(container.querySelector('#register-submit')).not.toBeNull();
  });

  describe('a return to the extension connect page', () => {
    const CHALLENGE = 'D'.repeat(43);

    it('is kept on this device once the verify mail is sent', async () => {
      const { readPendingExtensionConnect } = await import('@/lib/pending-extension-connect');
      render(`/extension/connect?challenge=${CHALLENGE}`);
      register.mockResolvedValueOnce({ code: 'REGISTRATION_ACCEPTED', message: 'ignored' });
      await submit();
      expect(readPendingExtensionConnect()).toBe(CHALLENGE);
    });

    it('is not kept when registering fails', async () => {
      const { readPendingExtensionConnect } = await import('@/lib/pending-extension-connect');
      render(`/extension/connect?challenge=${CHALLENGE}`);
      register.mockRejectedValueOnce(
        new ApiClientError({ code: 'VALIDATION_FAILED', message: 'no' }, 400),
      );
      await submit();
      expect(readPendingExtensionConnect()).toBeNull();
    });

    it('is not kept for any other next', async () => {
      const { readPendingExtensionConnect } = await import('@/lib/pending-extension-connect');
      render('/translate/one-way');
      register.mockResolvedValueOnce({ code: 'REGISTRATION_ACCEPTED', message: 'ignored' });
      await submit();
      expect(readPendingExtensionConnect()).toBeNull();
    });
  });
});
