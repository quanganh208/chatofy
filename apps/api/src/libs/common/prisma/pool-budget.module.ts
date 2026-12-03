import { Module } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';

import { PoolBudgetCheck } from './pool-budget';

/**
 * Imported by every module that provides a Prisma client. Nest keeps one
 * instance per application however many import it, so the check runs once.
 */
@Module({
  imports: [DiscoveryModule],
  providers: [PoolBudgetCheck],
})
export class PoolBudgetModule {}
