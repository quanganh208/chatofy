import type { DiscoveryService } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';

import {
  assertPoolsFit,
  POOL_SIZE,
  PoolBudgetCheck,
  RESERVED_CONNECTIONS,
} from './pool-budget';

function pooled(poolName: keyof typeof POOL_SIZE, maxConnections = 100) {
  return {
    poolName,
    poolSize: POOL_SIZE[poolName],
    maxConnections: vi.fn().mockResolvedValue(maxConnections),
  };
}

function checkOver(instances: unknown[]) {
  const discovery = {
    getProviders: () => instances.map((instance) => ({ instance })),
  } as unknown as DiscoveryService;
  return new PoolBudgetCheck(discovery);
}

describe('assertPoolsFit', () => {
  it('passes when the pools leave the reserved connections free', () => {
    expect(() =>
      assertPoolsFit([{ poolName: 'billing', poolSize: 90 }], 100),
    ).not.toThrow();
  });

  it('refuses when they would eat into the reserve, naming each pool', () => {
    expect(() =>
      assertPoolsFit(
        [
          { poolName: 'billing', poolSize: 80 },
          { poolName: 'conference', poolSize: 11 },
        ],
        100,
      ),
    ).toThrow(/need 91 connections \(billing 80, conference 11\).*leaves 90/);
  });

  it('fits every client in one process within a default server', () => {
    const all = Object.values(POOL_SIZE).reduce((sum, size) => sum + size, 0);
    expect(all).toBeLessThanOrEqual(100 - RESERVED_CONNECTIONS);
  });
});

describe('PoolBudgetCheck', () => {
  it('sums the clients this application holds and asks one for the limit', async () => {
    const billing = pooled('billing');
    const conference = pooled('conference');
    await expect(
      checkOver([
        billing,
        conference,
        { unrelated: true },
      ]).onApplicationBootstrap(),
    ).resolves.toBeUndefined();
    expect(billing.maxConnections).toHaveBeenCalledTimes(1);
    expect(conference.maxConnections).not.toHaveBeenCalled();
  });

  it('refuses to boot when they do not fit', async () => {
    await expect(
      checkOver([
        pooled('billing', 30),
        pooled('conference', 30),
      ]).onApplicationBootstrap(),
    ).rejects.toThrow(/need 30 connections.*leaves 20/);
  });

  it('counts a client bound under two tokens once', async () => {
    const billing = pooled('billing', 31);
    await expect(
      checkOver([billing, billing]).onApplicationBootstrap(),
    ).resolves.toBeUndefined();
  });

  it('does nothing when every client is a test fake', async () => {
    await expect(
      checkOver([{ $queryRaw: vi.fn() }]).onApplicationBootstrap(),
    ).resolves.toBeUndefined();
  });
});
