import { createServiceApp } from '../../libs/common/bootstrap/create-service-app';
import { requireSplitEnv } from '../../libs/common/config/require-split-env';
import { IdentityAppModule } from './identity-app.module';

// Identity on its own: accounts, sessions and the tokens every service verifies.
// The split environment is checked before Nest builds anything, naming every
// gap at once. The transport keys it checks are this process's declaration of
// how it is wired (its root binds the HTTP clients and the event stream
// statically); a key the env schema itself requires is reported by env
// validation instead.
requireSplitEnv('identity');
void createServiceApp(IdentityAppModule);
