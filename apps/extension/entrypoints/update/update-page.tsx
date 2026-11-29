import type { MessageKey } from '@chatofy/i18n';
import {
  Alert,
  AlertDescription,
  Button,
  StatusIndicator,
  type StatusTone,
} from '@chatofy/ui/react';
import { t } from '../../src/i18n';
import { Eyebrow, PageFrame, PageHeading, PageLead } from '../../src/pages/page-frame';
import {
  UPDATE_STEPS,
  updateStepStates,
  type UpdateStepName,
  type UpdateStepState,
} from '../../src/pages/update-steps';
import { WEB_BASE_URL } from '../../src/settings';
import type { UpdateFailureReason } from '../../src/update-package';
import { useUpdateRun } from './use-update-run';

/**
 * The page that installs a new release over the folder Chrome runs this extension
 * from.
 *
 * A tab and not the popup, because the directory picker and Chrome's permission
 * prompt both take focus, and a popup that loses focus closes — taking the update
 * with it. The page names the two versions, walks the three steps with a state
 * beside each, and keeps the by-hand path one click away on every failure.
 */

const FAILURE_KEYS: Record<UpdateFailureReason, MessageKey> = {
  unsupported: 'extension.update.errorUnsupported',
  permission: 'extension.update.errorPermission',
  'wrong-folder': 'extension.update.errorWrongFolder',
  'other-copy': 'extension.update.errorOtherCopy',
  'no-release': 'extension.update.errorNoRelease',
  'not-newer': 'extension.update.errorNoRelease',
  download: 'extension.update.errorDownload',
  'bad-package': 'extension.update.errorBadPackage',
  write: 'extension.update.errorWrite',
};

const STEP_LABEL: Record<UpdateStepName, MessageKey> = {
  download: 'extension.page.updateStepDownload',
  copy: 'extension.page.updateStepCopy',
  restart: 'extension.page.updateStepRestart',
};

/** `failed` has no tone: it is drawn in `destructive` below, so it cannot pass for waiting. */
const STATE_VIEW: Record<UpdateStepState, { tone?: StatusTone; label: MessageKey }> = {
  notStarted: { tone: 'idle', label: 'extension.page.stepNotStarted' },
  waiting: { tone: 'idle', label: 'extension.page.stepWaiting' },
  active: { tone: 'busy', label: 'extension.page.stepActive' },
  done: { tone: 'speaking', label: 'extension.page.stepDone' },
  failed: { label: 'extension.page.stepFailed' },
};

/**
 * A step's state beside it. The shared indicator has no failure tone, and a
 * failed step in its grey `idle` looked exactly like one still waiting; this is
 * the same dot and label in the `destructive` token.
 */
function StepStatus({ state }: { state: UpdateStepState }) {
  const view = STATE_VIEW[state];
  if (view.tone) return <StatusIndicator tone={view.tone} label={t(view.label)} />;
  return (
    <span
      role="status"
      data-state={state}
      className="text-hint text-destructive inline-flex items-center gap-2 px-2 py-0.5 font-semibold"
    >
      <span aria-hidden className="bg-destructive inline-flex size-2 shrink-0 rounded-full" />
      {t(view.label)}
    </span>
  );
}

const MANUAL_URL = new URL('/extension#update', WEB_BASE_URL).toString();

export function UpdatePage() {
  const { state, saved, available, running, install, chooseOther } = useUpdateRun();
  const busy = state.kind !== 'idle' && state.kind !== 'error';
  const target =
    state.kind === 'installing' || state.kind === 'done' ? state.version : available?.version;
  const steps = updateStepStates(
    state.kind === 'error' ? { kind: 'error', failedAt: state.failedAt } : { kind: state.kind },
  );

  const status =
    state.kind === 'choosing'
      ? t('extension.update.choosing')
      : state.kind === 'downloading'
        ? t('extension.update.downloading')
        : state.kind === 'installing'
          ? t('extension.update.installing', state)
          : state.kind === 'done'
            ? t('extension.update.restarting', state)
            : '';

  return (
    <PageFrame pageName={t('extension.page.update')}>
      <section aria-labelledby="update-title" className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Eyebrow>
            {t(target ? 'extension.page.updateNew' : 'extension.page.updateCurrent')}
          </Eyebrow>
          <PageHeading id="update-title">
            {target ? (
              <>
                <span className="sr-only">
                  {t('extension.page.updateFromTo', { from: running.version, to: target })}
                </span>
                <span aria-hidden className="tabular-nums">
                  {running.version} <span className="text-muted-foreground">→</span> {target}
                </span>
              </>
            ) : (
              <span className="tabular-nums">{running.version}</span>
            )}
          </PageHeading>
          {available ? (
            <p id="available" className="sr-only">
              {t('extension.update.available', { version: available.version })}
            </p>
          ) : null}
          <p id="installed" className="sr-only">
            {t('extension.update.installedVersion', { version: running.version })}
          </p>
          <PageLead>{t('extension.update.pageIntro')}</PageLead>
        </div>

        <ol className="border-hairline divide-hairline bg-card m-0 flex list-none flex-col divide-y rounded-lg border p-0">
          {UPDATE_STEPS.map((name, index) => {
            return (
              <li key={name} className="flex items-center gap-3 px-4 py-3">
                <span className="text-muted-foreground text-hint w-4 tabular-nums">
                  {index + 1}
                </span>
                <span className="text-body flex-1">{t(STEP_LABEL[name])}</span>
                <StepStatus state={steps[name]} />
              </li>
            );
          })}
        </ol>

        {/* Which folder: the first run names what to pick, later runs name what was picked. */}
        <p id={saved ? 'saved-folder' : 'folder-hint'} className="text-prose text-body m-0">
          {saved
            ? t('extension.update.savedFolder', { folder: saved.name })
            : t('extension.update.folderHint')}
        </p>

        <p
          id="status"
          role="status"
          aria-live="polite"
          className="text-body text-foreground m-0 font-medium empty:hidden"
        >
          {status}
        </p>

        {state.kind === 'error' ? (
          <Alert id="problem" variant="warning" role="alert">
            <AlertDescription className="flex flex-col items-start gap-2">
              <span id="problem-text">
                {t(FAILURE_KEYS[state.failure.reason], {
                  ...state.failure.detail,
                  version: running.version,
                })}
              </span>
              <a
                id="manual"
                href={MANUAL_URL}
                target="_blank"
                rel="noopener"
                className="text-foreground font-medium underline underline-offset-2"
              >
                {t('extension.update.howTo')}
              </a>
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-2">
          {saved ? (
            <Button id="other-folder" variant="ghost" disabled={busy} onClick={chooseOther}>
              {t('extension.update.chooseOtherFolder')}
            </Button>
          ) : null}
          <Button id="primary" disabled={busy} onClick={install}>
            {state.kind === 'error'
              ? t('extension.page.tryAgain')
              : t(saved ? 'extension.update.installNow' : 'extension.update.chooseFolder')}
          </Button>
        </div>
      </section>
    </PageFrame>
  );
}
