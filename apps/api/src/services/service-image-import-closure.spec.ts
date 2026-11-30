import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * A service image ships `dist/services/<svc>`, `dist/libs` and the deployed
 * node modules, nothing else (apps/api/Dockerfile, `SERVICE` build arg). A
 * runtime import from a service into another service, into the legacy
 * `src/prisma`, into `app.module` or into the monolith's default Prisma client
 * builds and passes every test, then throws MODULE_NOT_FOUND only when that
 * image boots. This spec walks each service's runtime import closure in source
 * and fails on any edge that leaves `services/<svc>` ∪ `libs`.
 *
 * `import type` and `export type` are skipped: the compiler erases them, so
 * they never reach the image.
 */

const SRC = resolve(__dirname, '..');
const SERVICES = readdirSync(join(SRC, 'services'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

/**
 * Directories compiled into a service's tree that its image does not ship.
 * The owner credits CLI binds the monolith database mode and the monolith's
 * PrismaService, so it runs from the monolith image; the Dockerfile deletes
 * this directory from the billing image. Keep the two lists in step.
 */
const MONOLITH_ONLY = ['services/billing/cli/'];

/** The monolith's default client; a service image carries only its own. */
// Any entry into the default client, except the runtime every generated
// client is built on.
const MONOLITH_PRISMA_CLIENT =
  /^(@prisma\/client|\.prisma\/client)(\/(?!runtime\/).*)?$/;
// The tsconfig path alias: a compiled image has no resolver for it, so any use
// in a service's closure is an escape until the build rewrites it.
const PATH_ALIAS = /^@\//;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /(?<!\.d|\.spec|\.harness)\.ts$/.test(entry.name) ? [path] : [];
  });
}

/** Module specifiers a file loads at runtime: value imports, re-exports, import() and require(). */
function runtimeSpecifiers(file: string): string[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    false,
  );
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isImportDeclaration(node) &&
      !node.importClause?.isTypeOnly &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      found.push(node.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(node) &&
      !node.isTypeOnly &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      found.push(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) &&
          node.expression.text === 'require'))
    ) {
      const [argument] = node.arguments;
      if (argument && ts.isStringLiteralLike(argument)) {
        found.push(argument.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** Resolves a relative specifier the way the compiled CommonJS will. */
function resolveRelative(from: string, specifier: string): string | null {
  const base = resolve(dirname(from), specifier.replace(/\.js$/, ''));
  const candidates = [`${base}.ts`, join(base, 'index.ts')];
  return (
    candidates.find((path) => existsSync(path) && statSync(path).isFile()) ??
    null
  );
}

function toPosix(path: string): string {
  return relative(SRC, path).split(sep).join('/');
}

/** Every edge in `entries`' closure that the image of `service` cannot satisfy. */
function escapingEdges(service: string, entries: string[]): string[] {
  const allowed = (rel: string) =>
    (rel.startsWith('libs/') || rel.startsWith(`services/${service}/`)) &&
    !MONOLITH_ONLY.some((prefix) => rel.startsWith(prefix));
  const seen = new Set<string>();
  const queue = [...entries];
  const escapes: string[] = [];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const specifier of runtimeSpecifiers(file)) {
      const edge = `${toPosix(file)} -> ${specifier}`;
      if (!specifier.startsWith('.')) {
        if (
          MONOLITH_PRISMA_CLIENT.test(specifier) ||
          PATH_ALIAS.test(specifier)
        )
          escapes.push(edge);
        continue;
      }
      const target = resolveRelative(file, specifier);
      if (!target) {
        escapes.push(`${edge} (unresolved)`);
        continue;
      }
      if (!allowed(toPosix(target))) {
        escapes.push(`${edge} (${toPosix(target)})`);
        continue;
      }
      queue.push(target);
    }
  }
  return escapes;
}

describe('service image import closure', () => {
  it('finds the five services', () => {
    expect([...SERVICES].sort()).toEqual([
      'billing',
      'conference',
      'identity',
      'realtime-translate',
      'workspace',
    ]);
  });

  it.each(SERVICES)(
    '%s loads nothing outside its own directory and libs',
    (service) => {
      const entries = sourceFiles(join(SRC, 'services', service)).filter(
        (file) =>
          !MONOLITH_ONLY.some((prefix) => toPosix(file).startsWith(prefix)),
      );
      expect(entries).toContain(join(SRC, 'services', service, 'main.ts'));
      expect(escapingEdges(service, entries)).toEqual([]);
    },
  );

  it('libs loads nothing outside libs, since every service image ships all of it', () => {
    const escapes = escapingEdges(
      '\0no-service',
      sourceFiles(join(SRC, 'libs')),
    );
    expect(escapes).toEqual([]);
  });

  it('flags an import that leaves the service, and skips a type-only one', () => {
    const cli = join(
      SRC,
      'services',
      'billing',
      'cli',
      'credits-cli.module.ts',
    );
    expect(escapingEdges('billing', [cli])).toEqual(
      expect.arrayContaining([
        expect.stringContaining('(prisma/prisma.service.ts)'),
      ]),
    );
    const typeOnly = join(
      SRC,
      'services',
      'billing',
      'cli',
      'cli-identity-client.ts',
    );
    expect(
      escapingEdges('billing', [typeOnly]).filter((edge) =>
        edge.includes('prisma/prisma.service'),
      ),
    ).toEqual([]);
  });
});
