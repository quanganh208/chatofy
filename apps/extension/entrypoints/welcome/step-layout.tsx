import type { ReactNode } from 'react';
import { Button } from '@chatofy/ui/react';
import { t } from '../../src/i18n';
import { Eyebrow, PageHeading, PageLead } from '../../src/pages/page-frame';

/**
 * One welcome step: what kind of step it is, its question, what it means, its own
 * body, and one footer row that sits in the same place on every step — Back on
 * the left when there is a step before, then the step's secondary action (Skip,
 * Cancel), then its primary on the right.
 *
 * Below 420 px that row does not fit a Vietnamese footer, and letting it wrap
 * dropped Back alone onto a second line under the other two. It breaks on
 * purpose instead: the primary full width on top, Back and the secondary action
 * under it, at the two ends. The DOM keeps the wide order, so Tab still runs
 * Back, secondary, primary.
 */
export function StepLayout({
  eyebrow,
  title,
  lead,
  onBack,
  secondary,
  primary,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
  onBack?: () => void;
  secondary?: ReactNode;
  primary?: ReactNode;
  children?: ReactNode;
}) {
  const hasLeading = onBack !== undefined || secondary !== undefined;
  return (
    <section aria-labelledby="step-title" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Eyebrow>{eyebrow}</Eyebrow>
        <PageHeading id="step-title">{title}</PageHeading>
        {lead ? <PageLead>{lead}</PageLead> : null}
      </div>
      {children}
      <div
        id="step-footer"
        className="flex flex-col-reverse gap-3 pt-2 min-[420px]:flex-row min-[420px]:items-center"
      >
        {hasLeading ? (
          <div className="flex flex-1 items-center justify-between gap-2">
            {onBack ? (
              <Button id="welcome-back" variant="ghost" onClick={onBack}>
                {t('extension.welcome.back')}
              </Button>
            ) : (
              <span />
            )}
            {secondary}
          </div>
        ) : (
          <span className="hidden flex-1 min-[420px]:block" />
        )}
        {primary ? (
          <div className="flex flex-col gap-2 min-[420px]:flex-row [&>*]:w-full min-[420px]:[&>*]:w-auto">
            {primary}
          </div>
        ) : null}
      </div>
    </section>
  );
}
