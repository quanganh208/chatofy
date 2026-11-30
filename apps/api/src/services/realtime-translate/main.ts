import { createServiceApp } from '../../libs/common/bootstrap/create-service-app';
import { requireSplitEnv } from '../../libs/common/config/require-split-env';
import { RealtimeTranslateAppModule } from './realtime-translate-app.module';

// Realtime translate on its own: the translation socket and its meter.
// The split environment is checked before Nest builds anything, naming every
// gap at once: the env schema's monolith defaults (in-process clients, no
// event stream) are exactly what a split process must not run on.
requireSplitEnv('realtime-translate');
void createServiceApp(RealtimeTranslateAppModule);
