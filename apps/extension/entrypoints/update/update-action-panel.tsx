import { Alert, AlertDescription, Button, Progress } from '@chatofy/ui/react';
import { t } from '../../src/i18n';
import {
  UPDATE_STEP_COUNT,
  updateProgress,
  type UpdateRunKind,
} from '../../src/pages/update-steps';
import { WEB_BASE_URL } from '../../src/settings';
import { UPDATE_ACTION_LABEL, UPDATE_FAILURE_VIEW } from '../../src/update-failure-view';
import type { UpdateFailure } from '../../src/update-package';

/**
 * The part of the update page that changes with the run: the first-run guide,
 * the one-button saved state, the progress, or the failure and its one way on.
 *
 * Exactly one accent-filled control in any state that has a decision (`#primary`),
 * and none while a run is under way or done: there is nothing left to decide.
 */

export const MANUAL_URL = new URL('/extension#update', WEB_BASE_URL).toString();

const openTab = (url: string) => void chrome.tabs.create({ url });

/** Chrome's Extensions page at Chatofy's own details, where "Source" names the folder. */
const extensionsPage = () => `chrome://extensions/?id=${chrome.runtime.id}`;

/** The three things a first-time reader needs before the picker opens. */
export function FirstRunGuide({ onChoose }: { onChoose: () => void }) {
  const points = [
    [t('extension.update.firstRunWhich'), t('extension.update.firstRunFind')],
    [t('extension.update.firstRunWhy')],
    [t('extension.update.firstRunPrompt')],
  ];
  return (
    <section id="first-run" aria-labelledby="first-run-title" className="flex flex-col gap-4">
      <h2 id="first-run-title" className="text-body m-0 font-semibold">
        {t('extension.update.firstRunTitle')}
      </h2>
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {points.map((lines, index) => (
          <li key={index} className="flex gap-3">
            <span
              aria-hidden
              className="border-hairline text-hint text-muted-foreground flex size-6 shrink-0 items-center justify-center rounded-full border tabular-nums"
            >
              {index + 1}
            </span>
            <div className="text-prose text-body flex flex-col gap-1 text-pretty">
              {lines.map((line) => (
                <p key={line} className="m-0">
                  {line}
                </p>
              ))}
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <Button id="primary" onClick={onChoose}>
          {t('extension.update.chooseFolder')}
        </Button>
        <Button id="open-extensions" variant="ghost" onClick={() => openTab(extensionsPage())}>
          {t('extension.update.openExtensions')}
        </Button>
      </div>
    </section>
  );
}

/** Every later run: the folder it will write, and one button. */
export function SavedFolder({
  folder,
  askAgain,
  onInstall,
  onChooseOther,
}: {
  folder: string;
  /** Chrome no longer holds the permission and will prompt on the click. */
  askAgain: boolean;
  onInstall: () => void;
  onChooseOther: () => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p id="saved-folder" className="text-body text-foreground m-0">
          {t('extension.update.savedFolder', { folder })}
        </p>
        {askAgain ? (
          <p id="permission-hint" className="text-prose text-hint m-0 text-pretty">
            {t('extension.update.savedFolderAsk')}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button id="primary" onClick={onInstall}>
          {t('extension.update.installNow')}
        </Button>
        <Button id="other-folder" variant="ghost" onClick={onChooseOther}>
          {t('extension.update.chooseOtherFolder')}
        </Button>
      </div>
    </div>
  );
}

/** Where a run is: the step out of three, in words, and a bar for how far along. */
export function RunProgress({ kind, version }: { kind: UpdateRunKind; version?: string }) {
  const view = updateProgress(kind);
  const step = t('extension.update.progressStep', { step: view.step, total: UPDATE_STEP_COUNT });
  return (
    <div id="progress" data-kind={kind} className="flex flex-col gap-3">
      <Progress value={view.percent} aria-label={t('extension.update.progressLabel')} />
      <p
        id="status"
        role="status"
        aria-live="polite"
        className="text-body m-0 flex flex-col gap-0.5"
      >
        <span className="text-hint text-muted-foreground tabular-nums">{step}</span>
        <span className="text-foreground font-medium">
          {t(view.label, { version: version ?? '' })}
        </span>
      </p>
    </div>
  );
}

/** A stopped run: what happened in one sentence, and the one step that gets past it. */
export function RunFailure({
  failure,
  runningVersion,
  onRetry,
  onChooseFolder,
}: {
  failure: UpdateFailure;
  runningVersion: string;
  onRetry: () => void;
  onChooseFolder: () => void;
}) {
  const view = UPDATE_FAILURE_VIEW[failure.reason];
  const sentence = t(view.cause, { ...failure.detail, version: runningVersion });
  const manual = (
    <Button id="manual" variant="ghost" onClick={() => openTab(MANUAL_URL)}>
      {t('extension.update.actionManual')}
    </Button>
  );
  // Nothing newer to install is news, not a problem: said as a status on the
  // page ground, with no filled step — Retry would only ask the same question.
  if (view.action === 'up-to-date') {
    return (
      <div className="flex flex-col gap-4" data-reason={failure.reason} id="failure">
        <p id="problem-text" role="status" className="text-body text-foreground m-0">
          {sentence}
        </p>
        <div className="flex flex-wrap items-center gap-2">{manual}</div>
      </div>
    );
  }
  const action = view.action;
  const act =
    action === 'retry'
      ? onRetry
      : action === 'choose-folder'
        ? onChooseFolder
        : () => openTab(MANUAL_URL);
  return (
    <div className="flex flex-col gap-4" data-reason={failure.reason} id="failure">
      <Alert id="problem" variant="warning" role="alert">
        <AlertDescription id="problem-text">{sentence}</AlertDescription>
      </Alert>
      <div className="flex flex-wrap items-center gap-2">
        <Button id="primary" data-action={action} onClick={act}>
          {t(UPDATE_ACTION_LABEL[action])}
        </Button>
        {action === 'manual' ? null : manual}
      </div>
    </div>
  );
}
