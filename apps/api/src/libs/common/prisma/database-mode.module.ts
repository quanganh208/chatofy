import { type DynamicModule, Module } from '@nestjs/common';

import { DATABASE_MODE, type DatabaseMode } from './service-database';

/**
 * Binds `DATABASE_MODE` for the whole application. Only a composition root
 * imports it, with `monolith`: `AppModule`, and the credits CLI, an operator
 * tool for the monolith's database. Split roots need not import it, since an
 * unbound mode already means split.
 */
@Module({})
export class DatabaseModeModule {
  static forRoot(mode: DatabaseMode): DynamicModule {
    return {
      module: DatabaseModeModule,
      global: true,
      providers: [{ provide: DATABASE_MODE, useValue: mode }],
      exports: [DATABASE_MODE],
    };
  }
}
