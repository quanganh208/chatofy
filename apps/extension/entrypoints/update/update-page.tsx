import { t } from '../../src/i18n';
import { Eyebrow, PageFrame, PageHeading, PageLead } from '../../src/pages/page-frame';
import { FirstRunGuide, RunFailure, RunProgress, SavedFolder } from './update-action-panel';
import { UpdateReleaseNotes } from './update-release-notes-view';
import { useUpdateRun } from './use-update-run';

/**
 * The page that installs a new release over the folder Chrome runs this extension
 * from.
 *
 * A tab and not the popup, because the directory picker and Chrome's permission
 * prompt both take focus, and a popup that loses focus closes — taking the update
 * with it. Top to bottom: the two versions, the one thing to do now (a guide the
 * first time, one button after that, the progress while it runs, the failure and
 * its way on when it stops), and what's new in the release.
 */
export function UpdatePage() {
  const { state, saved, access, available, running, install, chooseFolder } = useUpdateRun();
  const target =
    state.kind === 'installing' || state.kind === 'done' ? state.version : available?.version;

  let action = null;
  switch (state.kind) {
    case 'loading':
      break;
    case 'idle':
      action = saved ? (
        <SavedFolder
          folder={saved.name}
          askAgain={access !== 'granted'}
          onInstall={install}
          onChooseOther={chooseFolder}
        />
      ) : (
        <FirstRunGuide onChoose={chooseFolder} />
      );
      break;
    case 'error':
      action = (
        <RunFailure
          failure={state.failure}
          runningVersion={running.version}
          onRetry={install}
          onChooseFolder={chooseFolder}
        />
      );
      break;
    case 'installing':
    case 'done':
      action = <RunProgress kind={state.kind} version={state.version} />;
      break;
    default:
      action = <RunProgress kind={state.kind} />;
  }

  return (
    <PageFrame pageName={t('extension.page.update')}>
      <section aria-labelledby="update-title" className="flex flex-col gap-8">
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

        {action}

        {available?.notes ? (
          <UpdateReleaseNotes version={available.version} notes={available.notes} />
        ) : null}
      </section>
    </PageFrame>
  );
}
