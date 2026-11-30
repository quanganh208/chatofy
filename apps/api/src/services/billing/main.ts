import { createServiceApp } from '../../libs/common/bootstrap/create-service-app';
import { requireSplitEnv } from '../../libs/common/config/require-split-env';
import { BillingAppModule } from './billing-app.module';

// Billing on its own: the credit ledger, payments and usage records.
// The split environment is checked before Nest builds anything, naming every
// gap at once: the env schema's monolith defaults (in-process clients, no
// event stream) are exactly what a split process must not run on.
requireSplitEnv('billing');
void createServiceApp(BillingAppModule);
