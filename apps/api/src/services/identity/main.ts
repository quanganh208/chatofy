import { createServiceApp } from '../../libs/common/bootstrap/create-service-app';
import { requireSplitEnv } from '../../libs/common/config/require-split-env';
import { IdentityAppModule } from './identity-app.module';

// Identity on its own: accounts, sessions and the tokens every service verifies.
// The split environment is checked before Nest builds anything, naming every
// gap at once: the env schema's monolith defaults (in-process clients, no
// event stream) are exactly what a split process must not run on.
requireSplitEnv('identity');
void createServiceApp(IdentityAppModule);
