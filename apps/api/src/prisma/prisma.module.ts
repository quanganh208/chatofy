import { Global, Module } from '@nestjs/common';
import { PoolBudgetModule } from '../libs/common/prisma/pool-budget.module';
import { PrismaService } from './prisma.service';

/**
 * @Global so PrismaService is injectable everywhere without repeated imports.
 */
@Global()
@Module({
  imports: [PoolBudgetModule],
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
