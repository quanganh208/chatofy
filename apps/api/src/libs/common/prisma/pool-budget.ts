import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';

/**
 * Connections each Prisma client may open, and the boot check that the clients
 * in one process fit the server.
 *
 * Sized per client rather than split evenly: billing's ledger transactions wait
 * on per-account advisory locks while holding a connection, so it keeps the 20
 * the single client has always had; the others need less. `legacy` is the
 * whole-database client, now opened only by the credits CLI for its `User`
 * lookup; no server composition root builds it, so the monolith holds the four
 * service pools alone.
 */
export const POOL_SIZE = {
  legacy: 20,
  identity: 10,
  workspace: 16,
  billing: 20,
  conference: 10,
} as const;
export type PoolName = keyof typeof POOL_SIZE;

/** Left for psql, migrations and the superuser's reserved slots. */
export const RESERVED_CONNECTIONS = 10;

/** A Prisma client that opens its own pool. */
export interface PooledDatabaseClient {
  readonly poolName: PoolName;
  readonly poolSize: number;
  maxConnections(): Promise<number>;
}

export function isPooledDatabaseClient(
  value: unknown,
): value is PooledDatabaseClient {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<PooledDatabaseClient>;
  return (
    typeof candidate.poolName === 'string' &&
    typeof candidate.poolSize === 'number' &&
    typeof candidate.maxConnections === 'function'
  );
}

/** Throws when the pools could together exhaust the server. */
export function assertPoolsFit(
  pools: readonly Pick<PooledDatabaseClient, 'poolName' | 'poolSize'>[],
  maxConnections: number,
): void {
  const total = pools.reduce((sum, pool) => sum + pool.poolSize, 0);
  const allowed = maxConnections - RESERVED_CONNECTIONS;
  if (total > allowed) {
    const each = pools.map((p) => `${p.poolName} ${p.poolSize}`).join(', ');
    throw new Error(
      `database pools need ${total} connections (${each}), but max_connections ${maxConnections} leaves ${allowed}`,
    );
  }
}

/**
 * Sums the pools of the clients THIS application holds, found through Nest's
 * container rather than a process-wide registry: a test process boots many
 * applications, and a registry would count every one of them. Runs at
 * bootstrap, after every client has connected, so a deployment whose pools
 * cannot fit refuses to start instead of failing under load.
 */
@Injectable()
export class PoolBudgetCheck implements OnApplicationBootstrap {
  private readonly logger = new Logger(PoolBudgetCheck.name);

  constructor(private readonly discovery: DiscoveryService) {}

  async onApplicationBootstrap(): Promise<void> {
    const pools = [
      ...new Set(
        this.discovery
          .getProviders()
          .map((wrapper) => wrapper.instance as unknown)
          .filter(isPooledDatabaseClient),
      ),
    ];
    const [first] = pools;
    if (!first) return;
    // One server today. Once a split service's pools reach several servers,
    // each needs its own sum; the role CONNECTION LIMIT is the cluster-wide cap.
    const maxConnections = await first.maxConnections();
    assertPoolsFit(pools, maxConnections);
    const total = pools.reduce((sum, pool) => sum + pool.poolSize, 0);
    this.logger.log(
      `database pools: ${total} of ${maxConnections - RESERVED_CONNECTIONS} connections (${pools.map((p) => p.poolName).join(', ')})`,
    );
  }
}
