import type { ReactNode } from 'react';
import { BrandMark, BrandWordmark, cn } from '@chatofy/ui/react';

/**
 * The frame every extension tab page stands in: a header with the mark, the
 * wordmark and the page's name, and one content column under it.
 *
 * On the page ground, with a hairline under the header like the popup's, and no
 * card at rest — the pages are regions on the ground, and what they spend a
 * surface on is a menu or a dialog that opens over them.
 *
 * `width` picks the column: `narrow` for a page that is one task read top to
 * bottom (welcome, update, microphone), `wide` for settings, whose column holds a
 * section nav beside the content.
 */
export function PageFrame({
  pageName,
  aside,
  width = 'narrow',
  children,
}: {
  pageName: string;
  /** Right-aligned header text: a step count, a version. */
  aside?: ReactNode;
  width?: 'narrow' | 'wide';
  children: ReactNode;
}) {
  return (
    <>
      <header className="border-hairline flex flex-none items-center gap-3 border-b px-4 py-3 sm:px-8">
        {/* The outlined wordmark, as in the popup: these pages ship Be Vietnam Pro
            only, so the serif reaches them as a path. */}
        <span className="flex items-center gap-1.5">
          <BrandMark size={22} />
          <BrandWordmark height={24} />
        </span>
        <span aria-hidden className="bg-hairline h-4 w-px" />
        <span className="text-muted-foreground text-body truncate">{pageName}</span>
        {aside ? (
          <span className="text-muted-foreground text-hint ml-auto shrink-0 tabular-nums">
            {aside}
          </span>
        ) : null}
      </header>
      <main
        className={cn(
          'mx-auto flex w-full flex-1 flex-col px-4 py-8 sm:px-8',
          width === 'narrow' ? 'max-w-xl' : 'max-w-5xl',
        )}
      >
        {children}
      </main>
    </>
  );
}

/** A small uppercase line above a page heading: which step, which state. */
export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="text-muted-foreground text-label font-semibold tracking-wide uppercase">
      {children}
    </p>
  );
}

/** A page's own heading, the largest text in its column. */
export function PageHeading({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h1 id={id} className="text-heading m-0 font-semibold tracking-tight text-balance">
      {children}
    </h1>
  );
}

/** Supporting prose under a heading. */
export function PageLead({ children }: { children: ReactNode }) {
  return <p className="text-prose text-body m-0 text-pretty">{children}</p>;
}
