import { Module } from '@nestjs/common';

import { PoolBudgetModule } from '../../../libs/common/prisma/pool-budget.module';
import { BillingPrismaService } from './billing-prisma.service';

/** Not global: only billing's own modules may reach its tables. */
@Module({
  imports: [PoolBudgetModule],
  providers: [BillingPrismaService],
  exports: [BillingPrismaService],
})
export class BillingPrismaModule {}
