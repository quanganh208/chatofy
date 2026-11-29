import { useEffect, useState } from 'react';
import {
  formatCredits,
  formatSignedCredits,
  loadCredits,
  usageKindLabel,
  type CreditsResult,
} from '../credits';
import { Button } from '@chatofy/ui/react';
import { intlLocale, t } from '../i18n';
import { openWebLinkFromClick } from '../web-links';
import { SettingsGroup, SettingsRow } from './settings-group';

/**
 * The account's credits on the settings page: what is left and where it comes
 * from, the plan, and the newest usage rows.
 *
 * A readout, not a control: nothing here is bought or changed. Buying happens on
 * the web, so an account let in to checkout gets a Top up link there and every
 * other account reads why buying is closed. Read each time the section is shown
 * signed in, which is also how a reader refreshes it.
 */

function day(iso: string): string {
  const at = Date.parse(iso);
  // Built on use, not at load: the interface language can change while a page is open.
  // The month in full: Vietnamese abbreviates it to "thg", which in a sentence
  // reads as a typo.
  const format = new Intl.DateTimeFormat(intlLocale, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  return Number.isNaN(at) ? iso : format.format(at);
}

export function CreditsPane({ apiBaseUrl }: { apiBaseUrl?: string }) {
  const [result, setResult] = useState<CreditsResult>();

  useEffect(() => {
    if (apiBaseUrl === undefined) return;
    let current = true;
    // `loadCredits` never throws; a failure arrives as `message`.
    void loadCredits(apiBaseUrl).then((loaded) => {
      if (current) setResult(loaded);
    });
    return () => {
      current = false;
    };
  }, [apiBaseUrl]);

  const balance = result?.balance ?? null;

  return (
    <>
      <div id="credits" className="flex flex-col gap-6">
        <SettingsGroup
          title={t('common.billing.title')}
          // An account let in to checkout gets the Top up row below, which says
          // where buying happens; only the others need a sentence here.
          note={
            balance && !balance.checkoutAllowed ? t('common.billing.checkoutClosed') : undefined
          }
        >
          {result === undefined ? <SettingsRow label={t('extension.credits.loading')} /> : null}
          {result?.message ? (
            <div role="status" className="text-muted-foreground text-hint py-3.5">
              {result.message}
            </div>
          ) : null}
          {balance ? (
            <>
              <SettingsRow
                label={t('common.billing.totalCredits')}
                note={t('extension.credits.plan', {
                  plan: t(
                    balance.plan === 'pro' ? 'common.billing.planPro' : 'common.billing.planFree',
                  ),
                })}
              >
                <Amount value={formatCredits(balance.totalCredits)} strong />
              </SettingsRow>
              <SettingsRow
                label={t('common.billing.planCredits')}
                note={
                  balance.planResetsAt
                    ? t('common.billing.planResetsOn', { date: day(balance.planResetsAt) })
                    : undefined
                }
              >
                <Amount value={formatCredits(balance.planCredits)} />
              </SettingsRow>
              <SettingsRow
                label={t('common.billing.topupCredits')}
                note={t('common.billing.topupNeverExpire')}
              >
                <Amount value={formatCredits(balance.topupCredits)} />
              </SettingsRow>
            </>
          ) : null}
        </SettingsGroup>

        {result && balance ? (
          <SettingsGroup title={t('common.billing.usageTitle')}>
            {result.usage.length === 0 ? (
              <SettingsRow label={t('common.billing.usageEmpty')} />
            ) : (
              <ul
                id="credit-usage"
                className="divide-hairline m-0 flex list-none flex-col divide-y p-0"
              >
                {result.usage.map((entry) => (
                  <li key={entry.id} className="flex items-baseline justify-between gap-4 py-3">
                    <span className="flex min-w-0 flex-col">
                      <span className="text-body truncate">{usageKindLabel(entry.kind)}</span>
                      <span className="text-muted-foreground text-hint">{day(entry.at)}</span>
                    </span>
                    <span className="text-body shrink-0 tabular-nums">
                      {formatSignedCredits(entry.credits)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </SettingsGroup>
        ) : null}
      </div>
      {/* Beside the readout, not inside it: the block above holds no control. */}
      {balance?.checkoutAllowed ? (
        <SettingsGroup>
          <SettingsRow label={t('extension.web.billing')} note={t('extension.web.billingDetail')}>
            <Button
              id="credits-top-up"
              variant="outline"
              size="sm"
              onClick={() => openWebLinkFromClick('billing')}
            >
              {t('extension.web.topUp')}
            </Button>
          </SettingsRow>
        </SettingsGroup>
      ) : null}
    </>
  );
}

function Amount({ value, strong = false }: { value: string; strong?: boolean }) {
  return (
    <span className={`text-body tabular-nums${strong ? ' font-semibold' : ' text-prose'}`}>
      {value}
    </span>
  );
}
