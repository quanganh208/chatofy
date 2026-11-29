import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@chatofy/ui/react';
import { t } from '../i18n';
import { openWebLinkFromClick } from '../web-links';
import { SettingsRow } from './settings-group';
import type { AccountSettings } from './use-account-settings';

/**
 * Stands for "no context" in the picker's own value space.
 *
 * Radix `Select` reserves an empty string to mean "nothing selected", so a real
 * option cannot use it. A context's id is a `z.uuid()`, so this never collides.
 */
const NO_CONTEXT_VALUE = 'none';

/** Which saved AI Context a meeting runs under. Rendered inside Translation. */
export function ContextRow({ account, signedIn }: { account: AccountSettings; signedIn: boolean }) {
  const { settings, contexts } = account;
  return (
    // Authoring happens on web; this only selects. With nothing to select the
    // row says where contexts come from instead of showing an empty control.
    <SettingsRow
      label={t('extension.settings.context')}
      htmlFor={contexts.length > 0 ? 'context' : undefined}
      note={
        contexts.length > 0 ? undefined : signedIn ? (
          <>
            {t('extension.options.noContexts')} <CreateOnWebLink />
          </>
        ) : (
          // The way in, not only the reason: Account holds the sign-in.
          <a
            id="contexts-sign-in"
            href="#account"
            className="text-foreground font-medium underline underline-offset-2"
          >
            {t('extension.options.contextsSignIn')}
          </a>
        )
      }
    >
      {contexts.length > 0 ? (
        <div className="flex flex-col items-start gap-1 sm:items-end">
          <Select
            // Reconciled against the list: a context deleted on web leaves its id in
            // storage, and a value no item carries renders a blank trigger.
            value={
              settings?.contextId && contexts.some((context) => context.id === settings.contextId)
                ? settings.contextId
                : NO_CONTEXT_VALUE
            }
            disabled={!settings}
            onValueChange={(value) =>
              account.setContext(value === NO_CONTEXT_VALUE ? undefined : value)
            }
          >
            <SelectTrigger id="context" className="w-64">
              <SelectValue placeholder={t('extension.settings.noContext')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_CONTEXT_VALUE}>{t('extension.settings.noContext')}</SelectItem>
              {contexts.map((context) => (
                <SelectItem key={context.id} value={context.id}>
                  {context.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <CreateOnWebLink />
        </div>
      ) : null}
    </SettingsRow>
  );
}

/**
 * The way to the web's AI Context tab, where a context is created and edited.
 * A link-styled button, not an accent one: it leads away from the page and the
 * screen's one filled control is spent elsewhere.
 */
function CreateOnWebLink() {
  return (
    <Button
      id="contexts-on-web"
      variant="link"
      size="sm"
      className="h-auto p-0"
      onClick={() => openWebLinkFromClick('aiContext')}
    >
      {t('extension.web.editContexts')}
    </Button>
  );
}
