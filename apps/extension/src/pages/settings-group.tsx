import type { ReactNode } from 'react';
import { Label, cn } from '@chatofy/ui/react';

/**
 * A named group of settings rows on the settings page: a small heading, then the
 * rows inside one rounded hairline box with a divider between each.
 *
 * The same shape as web's `SettingsSection` (`apps/web/src/components/settings/`),
 * and for the same reason it has no shadow: it is a hairline sheet on the page
 * ground, not an elevated surface. A menu or a select opening over it is what this
 * page spends a surface on.
 *
 * The heading is the 11px uppercase label, which is for section headings only; a
 * control's own label is `text-body` medium.
 */
export function SettingsGroup({
  title,
  note,
  id,
  children,
}: {
  title?: string;
  /** One sentence under the heading, when the group needs explaining. */
  note?: string;
  id?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="flex min-w-0 flex-col gap-2">
      {title || note ? (
        <div className="flex flex-col gap-1 px-1">
          {title ? (
            <h3 className="text-muted-foreground text-label m-0 font-semibold tracking-wide uppercase">
              {title}
            </h3>
          ) : null}
          {note ? <p className="text-prose text-hint m-0 max-w-[62ch]">{note}</p> : null}
        </div>
      ) : null}
      <div className="border-hairline divide-hairline bg-card flex flex-col divide-y rounded-lg border [&>*]:px-4">
        {children}
      </div>
    </section>
  );
}

/**
 * One setting in a {@link SettingsGroup}: what it is on the left, the control on
 * the right. `htmlFor` names the control, so the label is a real `<label>` and a
 * click on the words works the switch.
 */
export function SettingsRow({
  label,
  note,
  htmlFor,
  wide = false,
  inline = false,
  children,
}: {
  label: ReactNode;
  note?: ReactNode;
  htmlFor?: string;
  /**
   * Controls too wide to sit beside the label on a phone-width page (a voice
   * select with its sample button, six speed presets). Below `sm` they go under
   * the label and may wrap, the way a row with a note already does.
   */
  wide?: boolean;
  /**
   * The control is a switch: it stays top-right beside the label and its note
   * at every width. A switch put under its text on a phone sat left-aligned on
   * a line of its own, unlike the switches without a note on the same page.
   */
  inline?: boolean;
  children?: ReactNode;
}) {
  const stacks = (Boolean(note) && !inline) || wide;
  return (
    <div
      className={cn(
        'grid gap-x-6 gap-y-2 py-3.5',
        inline && note ? 'items-start' : 'items-center',
        // A row with a note stacks on a narrow window; a bare label beside a
        // switch fits and stays inline everywhere.
        stacks ? 'grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,1fr)_auto]',
      )}
    >
      <div className="flex min-w-0 max-w-[46ch] flex-col gap-0.5">
        {htmlFor ? (
          <Label htmlFor={htmlFor} className="text-body font-medium">
            {label}
          </Label>
        ) : (
          <span className="text-body font-medium">{label}</span>
        )}
        {note ? <span className="text-muted-foreground text-hint">{note}</span> : null}
      </div>
      {children ? (
        <div
          className={cn(
            'flex min-w-0 items-center gap-2.5',
            stacks ? 'sm:justify-self-end' : 'justify-self-end',
            wide && 'flex-wrap',
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
