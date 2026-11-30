import { AppModule } from './app.module';
import { createServiceApp } from './libs/common/bootstrap/create-service-app';

// The monolith: every service in one process. It sends verification, reset
// and invite mail, so production holds it to the mail boot gate.
void createServiceApp(AppModule, { sendsMail: true });
