import { AppModule } from './app.module';
import { createServiceApp } from './libs/common/bootstrap/create-service-app';

// Every service in one process, for dev; production runs them split.
void createServiceApp(AppModule);
