import { Module } from '@nestjs/common';

import { PoolBudgetModule } from '../../../libs/common/prisma/pool-budget.module';
import { ConferencePrismaService } from './conference-prisma.service';

/** Not global: only conference's own modules may reach its tables. */
@Module({
  imports: [PoolBudgetModule],
  providers: [ConferencePrismaService],
  exports: [ConferencePrismaService],
})
export class ConferencePrismaModule {}
