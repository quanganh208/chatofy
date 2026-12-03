import { Module } from '@nestjs/common';

import { PoolBudgetModule } from '../../../libs/common/prisma/pool-budget.module';
import { IdentityPrismaService } from './identity-prisma.service';

/** Not global: only identity's own modules may reach its tables. */
@Module({
  imports: [PoolBudgetModule],
  providers: [IdentityPrismaService],
  exports: [IdentityPrismaService],
})
export class IdentityPrismaModule {}
