// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { GlossaryItem } from '@chatofy/types';
import { LocaleProvider } from '@/i18n/provider';
import { GlossaryTermList } from './glossary-term-list';

it('filters the visible terms without requiring Vietnamese diacritics', () => {
  const fixture = {
    glossaryId: '00000000-0000-4000-8000-000000000000',
    targetLang: 'vi',
    createdAt: '2026-01-01T00:00:00Z',
    notes: null,
  } as const;
  const items: GlossaryItem[] = [
    {
      ...fixture,
      id: '00000000-0000-4000-8000-000000000001',
      original: 'Tiếng Việt',
      translation: 'Vietnamese',
      targetLang: 'en',
    },
    {
      ...fixture,
      id: '00000000-0000-4000-8000-000000000002',
      original: 'map',
      translation: 'Bản đồ',
    },
  ];
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    act(() => {
      root.render(
        <LocaleProvider locale="en">
          <GlossaryTermList
            items={items}
            status="ready"
            readOnly
            onEdit={vi.fn()}
            onRemove={vi.fn()}
          />
        </LocaleProvider>,
      );
    });
    const rows = () => Array.from(container.querySelectorAll('[data-slot="glossary-term"]'));
    const input = container.querySelector<HTMLInputElement>('input[aria-label="Filter terms…"]');
    expect(input).not.toBeNull();
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    expect(setValue).toBeDefined();
    const type = (value: string) =>
      act(() => {
        setValue?.call(input, value);
        input?.dispatchEvent(new Event('input', { bubbles: true }));
      });

    expect(rows()).toHaveLength(2);
    type('tieng');
    expect(rows()).toHaveLength(1);
    expect(rows()[0]?.textContent).toContain('Tiếng Việt');

    type('BAN DO');
    expect(rows()).toHaveLength(1);
    expect(rows()[0]?.textContent).toContain('Bản đồ');

    type('');
    expect(rows()).toHaveLength(2);
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});
