// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { destroyTrackedOverlays, trackOverlay } from './overlay-test-support';
import { Overlay } from '../entrypoints/content/overlay';
import type { OverlayState } from './messages';
import {
  noticeAdmitsStart,
  refuseUnreadNoticeStart,
  unreadNoticeMessage,
} from './recording-notice-refusal';

vi.stubGlobal('chrome', { runtime: { sendMessage: vi.fn(() => Promise.resolve()) } });

const idle: OverlayState = { capturing: false, lines: [], outbound: 'off', errors: {} };

function harness(capturedTabId: number | null, noticeSeen: () => Promise<boolean>) {
  const publishCaptureError =
    vi.fn<(message: string, once: Pick<OverlayState, 'expand'>) => void>();
  const render = vi.fn<(tabId: number, state: OverlayState) => void>();
  const openNotice = vi.fn(() => Promise.resolve());
  return {
    publishCaptureError,
    render,
    openNotice,
    deps: {
      capturedTabId,
      publishCaptureError,
      render,
      idleState: () => idle,
      openNotice,
      noticeSeen,
    },
  };
}

afterEach(() => {
  destroyTrackedOverlays();
  document.body.replaceChildren();
});

describe('noticeAdmitsStart', () => {
  it('lets a start through once the notice has been read, touching nothing', async () => {
    const h = harness(null, () => Promise.resolve(true));

    await expect(noticeAdmitsStart(4, h.deps)).resolves.toBe(true);

    expect(h.openNotice).not.toHaveBeenCalled();
    expect(h.render).not.toHaveBeenCalled();
    expect(h.publishCaptureError).not.toHaveBeenCalled();
  });

  it('refuses while the notice is unread: the notice opens and the tab is told why', async () => {
    const h = harness(null, () => Promise.resolve(false));

    await expect(noticeAdmitsStart(4, h.deps)).resolves.toBe(false);

    expect(h.openNotice).toHaveBeenCalledTimes(1);
    expect(h.render).toHaveBeenCalledWith(4, {
      ...idle,
      errors: { capture: unreadNoticeMessage() },
      expand: true,
    });
  });

  it('fails closed when the notice cannot be read', async () => {
    const h = harness(null, () => Promise.reject(new Error('storage gone')));

    await expect(noticeAdmitsStart(4, h.deps)).rejects.toThrow('storage gone');
  });
});

describe('refuseUnreadNoticeStart', () => {
  it('goes through the publisher on the captured tab, never around it', () => {
    // Its transcript, or a capture whose state is not known yet, is the
    // publisher's to render; an idle push straight to the tab would wipe it.
    const h = harness(4, () => Promise.resolve(false));

    refuseUnreadNoticeStart(4, h.deps);

    expect(h.publishCaptureError).toHaveBeenCalledWith(unreadNoticeMessage(), { expand: true });
    expect(h.render).not.toHaveBeenCalled();
  });

  it('still answers in the overlay when the notice page cannot be opened', () => {
    const h = harness(null, () => Promise.resolve(false));
    h.openNotice.mockImplementationOnce(() => Promise.reject(new Error('no tabs')));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    refuseUnreadNoticeStart(4, h.deps);

    expect(h.render).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('draws as an opened panel with the line in its strip', () => {
    const spy = vi.spyOn(Element.prototype, 'attachShadow');
    const overlay = trackOverlay(new Overlay());
    const root = spy.mock.results[0]?.value as ShadowRoot;
    spy.mockRestore();
    const h = harness(null, () => Promise.resolve(false));

    refuseUnreadNoticeStart(4, h.deps);
    overlay.render(h.render.mock.calls[0]![1]);

    // Literal English, not `t(key)`: against a stale dictionary build `t` hands
    // back the key itself, and comparing key with key would pass.
    expect(root.querySelector('.notice.error .notice-text')?.textContent).toBe(
      'Read how recording works before you start. It’s open in another tab.',
    );
    expect(root.querySelector<HTMLElement>('.panel')?.hidden).toBe(false);
  });
});
