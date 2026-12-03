import { Module } from '@nestjs/common';

import { PoolBudgetModule } from '../../../libs/common/prisma/pool-budget.module';
import { WorkspacePrismaService } from './workspace-prisma.service';

/** Not global: only workspace's own modules may reach its tables. */
@Module({
  imports: [PoolBudgetModule],
  providers: [WorkspacePrismaService],
  exports: [WorkspacePrismaService],
})
export class WorkspacePrismaModule {}
