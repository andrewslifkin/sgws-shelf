// The shipped defaults, straight through the config module (on a throwaway data dir).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-config-'));
process.env.SHELF_HOME = home;
test.after(() => fs.rmSync(home, { recursive: true, force: true }));

test('a fresh install does not run project builds until the user turns it on', async () => {
  const { loadConfig } = await import('../server/config.js');
  assert.equal(loadConfig().build.enabled, false);
});
