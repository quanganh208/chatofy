// The api's service-boundary allowlist may only shrink.
//
// `apps/api/eslint.config.mjs` lets the files in BOUNDARY_ALLOWLIST import
// across a service line until each edge gets a port. Without a ceiling, a new
// edge is one more line in that list and the lint never says no. Delete entries
// as their edges go, and lower MAX_ALLOWLISTED_FILES to the new count in the
// same change.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { BOUNDARY_ALLOWLIST } from '../apps/api/eslint.config.mjs';

const API = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'api');
const MAX_ALLOWLISTED_FILES = 19;

const files = BOUNDARY_ALLOWLIST.flatMap((entry) => entry.files);

test('the boundary allowlist does not grow', () => {
  assert.ok(
    files.length <= MAX_ALLOWLISTED_FILES,
    `${files.length} allowlisted files, ceiling ${MAX_ALLOWLISTED_FILES}: give the new edge a port instead`,
  );
});

test('every allowlisted file exists and is listed once', () => {
  assert.equal(new Set(files).size, files.length, 'a file is listed twice');
  for (const file of files) assert.ok(existsSync(join(API, file)), `${file} no longer exists`);
});
