import type { ReactNode } from 'react';
import { Button } from '@chatofy/ui/react';
import { t } from '../../src/i18n';
import { Eyebrow, PageHeading, PageLead } from '../../src/pages/page-frame';

/**
 * One welcome step: what kind of step it is, its question, what it means, its own
 * body, and the actions along the bottom — Back on the left when there is a step
 * before, the step's actions on the right.
 */
export function StepLayout({
  eyebrow,
  title,
  lead,
  onBack,
  actions,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
  onBack?: () => void;
  actions: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section aria-labelledby="step-title" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Eyebrow>{eyebrow}</Eyebrow>
        <PageHeading id="step-title">{title}</PageHeading>
        {lead ? <PageLead>{lead}</PageLead> : null}
      </div>
      {children}
      <div className="flex flex-wrap-reverse items-center justify-between gap-3 pt-2">
        {onBack ? (
          <Button variant="ghost" onClick={onBack}>
            {t('extension.welcome.back')}
          </Button>
        ) : (
          <span />
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">{actions}</div>
      </div>
    </section>
  );
}
