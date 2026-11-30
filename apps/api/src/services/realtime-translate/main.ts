import { createServiceApp } from '../../libs/common/bootstrap/create-service-app';
import { requireSplitEnv } from '../../libs/common/config/require-split-env';
import { RealtimeTranslateAppModule } from './realtime-translate-app.module';

// Realtime translate on its own: the translation socket and its meter.
// The split environment is checked before Nest builds anything, naming every
// gap at once. The transport keys it checks are this process's declaration of
// how it is wired (its root binds the HTTP clients and the event stream
// statically); a key the env schema itself requires is reported by env
// validation instead.
requireSplitEnv('realtime-translate');
void createServiceApp(RealtimeTranslateAppModule);
