import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Every internal controller carries `InternalGuard` on the class. The path
 * gate in front of it is middleware, which a process can forget to mount;
 * the guard is what still refuses an unauthenticated caller then.
 */
const SERVICES = join(__dirname, '../../services');

const internalControllers = readdirSync(SERVICES).flatMap((service) => {
  const dir = join(SERVICES, service, 'internal');
  let files: string[];
  try {
    files = readdirSync(dir);
  } catch {
    return [];
  }
  return files
    .filter((f) => f.endsWith('.controller.ts'))
    .map((f) => join(dir, f));
});

describe('internal controllers', () => {
  it('exist where the scan looks for them', () => {
    expect(internalControllers.length).toBeGreaterThanOrEqual(2);
  });

  it.each(internalControllers)('%s is guarded by InternalGuard', (file) => {
    const source = readFileSync(file, 'utf8');
    expect(source).toMatch(
      /@UseGuards\(InternalGuard\)\s*\n@Controller\('internal\//,
    );
  });
});
