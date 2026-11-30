import { createServiceApp } from '../../libs/common/bootstrap/create-service-app';
import { requireSplitEnv } from '../../libs/common/config/require-split-env';
import { ConferenceAppModule } from './conference-app.module';

// Conference on its own: meeting rooms and their signalling socket.
// The split environment is checked before Nest builds anything, naming every
// gap at once: the env schema's monolith defaults (in-process clients, no
// event stream) are exactly what a split process must not run on.
requireSplitEnv('conference');
void createServiceApp(ConferenceAppModule);
