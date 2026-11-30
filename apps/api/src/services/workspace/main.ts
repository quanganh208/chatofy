import { createServiceApp } from '../../libs/common/bootstrap/create-service-app';
import { requireSplitEnv } from '../../libs/common/config/require-split-env';
import { WorkspaceAppModule } from './workspace-app.module';

// Workspace on its own: history, minutes, contexts, glossaries and teams.
// The split environment is checked before Nest builds anything, naming every
// gap at once: the env schema's monolith defaults (in-process clients, no
// event stream) are exactly what a split process must not run on.
requireSplitEnv('workspace');
void createServiceApp(WorkspaceAppModule);
