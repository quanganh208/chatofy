/**
 * The microphone page: raises Chrome's microphone prompt from a tab, the one kind
 * of extension page that can (`src/microphone-permission.ts`).
 */
import { mountPage } from '../../src/pages/mount-page';
import { MicrophonePage } from './microphone-page';

mountPage(() => <MicrophonePage />);
