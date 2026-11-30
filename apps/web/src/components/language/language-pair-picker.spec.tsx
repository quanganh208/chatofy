// @vitest-environment happy-dom
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LanguagePair, SessionLanguagePair } from '@chatofy/types';
import { LanguagePairPicker } from './language-pair-picker';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let container: HTMLElement;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  container.remove();
  document.body.innerHTML = '';
});

type Props = ComponentProps<typeof LanguagePairPicker<SessionLanguagePair>>;

function mount(value: SessionLanguagePair, extra: Partial<Props> = {}) {
  const onChange = vi.fn();
  act(() => {
    root = createRoot(container);
    root.render(
      <LanguagePairPicker<SessionLanguagePair> value={value} onChange={onChange} {...extra} />,
    );
  });
  return onChange;
}

const mountPair = (value: LanguagePair, extra: Partial<Props> = {}) => mount(value, extra);

const field = (name: string) =>
  container.querySelector<HTMLButtonElement>(`[role="combobox"][aria-label="${name}"]`)!;
const swap = () =>
  container.querySelector<HTMLButtonElement>('button[aria-label^="Swap languages"]')!;
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
const optionNames = () => options().map((option) => option.textContent);
const option = (pattern: RegExp) => options().find((o) => pattern.test(o.textContent ?? ''))!;

/** Opens a select the way a pointer does: Radix listens for `pointerdown`. */
function open(name: string) {
  act(() => {
    field(name).dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }),
    );
  });
}

/** Picks an option the way a mouse does: Radix selects on the click that follows it. */
function choose(pattern: RegExp) {
  const target = option(pattern);
  act(() => {
    for (const type of ['pointerdown', 'pointerup'] as const) {
      target.dispatchEvent(
        new PointerEvent(type, { bubbles: true, button: 0, pointerType: 'mouse' }),
      );
    }
    target.click();
  });
}

describe('LanguagePairPicker', () => {
  it('names each side with its label and shows the chosen languages', () => {
    mountPair({ source: 'vi', target: 'zh' });
    expect(field('Source').textContent).toContain('Vietnamese');
    expect(field('Translation').textContent).toContain('Chinese');
  });

  // happy-dom has no container queries, so the classes are what can be checked:
  // stacked drops the width-based switch to a row and turns the swap for good.
  it('stacks at every width when asked, with the swap pointing up and down', () => {
    mountPair({ source: 'vi', target: 'en' }, { stacked: true });
    const sides = field('Source').closest('div')!.parentElement!;
    expect(sides.className).not.toContain('@2xs:flex-row');
    const arrow = container.querySelector('svg.lucide-arrow-left-right');
    expect(arrow?.getAttribute('class')).toContain('rotate-90');
    expect(arrow?.getAttribute('class')).not.toContain('@max-2xs');
  });

  it('offers every registry language on a side', () => {
    mountPair({ source: 'vi', target: 'en' });
    open('Translation');
    expect(optionNames()).toEqual(['Vietnamese', 'English', 'Chinese']);
  });

  it('a languages prop narrows what either side offers', () => {
    mountPair({ source: 'vi', target: 'en' }, { languages: ['vi', 'en'] });
    open('Source');
    expect(optionNames()).toEqual(['Vietnamese', 'English']);
  });

  it('picking a language goes through pairAfterPick', () => {
    const onChange = mountPair({ source: 'vi', target: 'en' });
    open('Translation');
    choose(/^Chinese$/);
    expect(onChange).toHaveBeenCalledWith({ source: 'vi', target: 'zh' });
  });

  it('picking the language the other side holds swaps the pair', () => {
    const onChange = mountPair({ source: 'vi', target: 'en' });
    open('Translation');
    choose(/^Vietnamese$/);
    expect(onChange).toHaveBeenCalledWith({ source: 'en', target: 'vi' });
  });

  it('the swap reverses the pair, and says so in its name', () => {
    const onChange = mountPair({ source: 'en', target: 'zh' });
    expect(swap().getAttribute('aria-label')).toBe(
      'Swap languages — translate Chinese into English',
    );
    act(() => swap().click());
    expect(onChange).toHaveBeenCalledWith({ source: 'zh', target: 'en' });
  });

  it('disabled blocks all three controls', () => {
    mountPair({ source: 'vi', target: 'en' }, { disabled: true });
    expect(field('Source').disabled).toBe(true);
    expect(field('Translation').disabled).toBe(true);
    expect(swap().disabled).toBe(true);
  });

  it('takes its words and its language names from the caller', () => {
    mountPair(
      { source: 'vi', target: 'en' },
      {
        labels: {
          pair: 'Ngôn ngữ',
          source: 'Nguồn',
          translation: 'Bản dịch',
          swap: (from, to) => `Đổi chiều: dịch ${from} sang ${to}`,
        },
        nameLanguage: (code) => ({ vi: 'Tiếng Việt', en: 'Tiếng Anh', zh: 'Tiếng Trung' })[code],
      },
    );
    expect(field('Nguồn').textContent).toContain('Tiếng Việt');
    expect(
      container.querySelector('button[aria-label="Đổi chiều: dịch Tiếng Anh sang Tiếng Việt"]'),
    ).not.toBeNull();
  });

  it('spends no accent: no control here is filled with the primary colour', () => {
    mountPair({ source: 'vi', target: 'en' });
    expect(container.querySelector('.bg-primary')).toBeNull();
  });

  it('without a detect option, offers exactly the registry and keeps the swap live', () => {
    mountPair({ source: 'vi', target: 'en' });
    expect(swap().disabled).toBe(false);
    open('Source');
    expect(optionNames()).toEqual(['Vietnamese', 'English', 'Chinese']);
  });
});

describe('LanguagePairPicker with a detect option', () => {
  const detectOption = { label: 'Auto-detect' };

  it('leads the source side with it, and only the source side', () => {
    mount({ source: 'vi', target: 'en' }, { detectOption });
    open('Source');
    expect(optionNames()).toEqual(['Auto-detect', 'Vietnamese', 'English', 'Chinese']);
  });

  it('does not lead the translation side with it', () => {
    mount({ source: 'vi', target: 'en' }, { detectOption });
    open('Translation');
    expect(optionNames()).toEqual(['Vietnamese', 'English', 'Chinese']);
  });

  it('can be picked, and keeps the translation side', () => {
    const onChange = mount({ source: 'vi', target: 'en' }, { detectOption });
    open('Source');
    choose(/Auto-detect/);
    expect(onChange).toHaveBeenCalledWith({ source: 'detect', target: 'en' });
  });

  it('shows it as the chosen source, with no swap to offer', () => {
    mount({ source: 'detect', target: 'en' }, { detectOption });
    expect(field('Source').textContent).toContain('Auto-detect');
    expect(swap().disabled).toBe(true);
  });

  it('shows the short face in the closed field and the full label in the list', () => {
    mount(
      { source: 'detect', target: 'vi' },
      { detectOption: { label: 'Auto-detect', short: 'Auto' } },
    );
    expect(field('Source').textContent).toContain('Auto');
    expect(field('Source').textContent).not.toContain('Auto-detect');
    open('Source');
    expect(optionNames()[0]).toBe('Auto-detect');
  });

  it('leaves a declared source named in full', () => {
    mount(
      { source: 'en', target: 'vi' },
      { detectOption: { label: 'Auto-detect', short: 'Auto' } },
    );
    expect(field('Source').textContent).toContain('English');
  });
});

describe('LanguagePairPicker with unavailable languages', () => {
  const unavailable = { codes: ['zh'] as const, reason: 'not available two-way' };

  it('lists them disabled, with the reason, on a side', () => {
    mountPair({ source: 'vi', target: 'en' }, { unavailable });
    open('Source');
    const chinese = option(/Chinese/);
    expect(chinese.getAttribute('aria-disabled')).toBe('true');
    expect(chinese.textContent).toContain('not available two-way');
    expect(option(/^English$/).getAttribute('aria-disabled')).not.toBe('true');
  });

  it('cannot be picked', () => {
    const onChange = mountPair({ source: 'vi', target: 'en' }, { unavailable });
    open('Translation');
    choose(/Chinese/);
    expect(onChange).not.toHaveBeenCalled();
  });
});
