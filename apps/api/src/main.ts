import { AppModule } from './app.module';
import { createServiceApp } from './libs/common/bootstrap/create-service-app';

// The monolith: every service in one process.
void createServiceApp(AppModule);
