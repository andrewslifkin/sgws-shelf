// runBuild on throwaway folders, with `node -e` as the "build": what the log
// says, what the user is told on each failure, and that a timeout really stops
// the whole process tree instead of waiting for it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runBuild } from '../server/build.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-build-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const project = (name, { modules = true } = {}) => {
  const dir = path.join(tmp, name);
  fs.mkdirSync(modules ? path.join(dir, 'node_modules') : dir, { recursive: true });
  return { dir, log: path.join(tmp, `${name}.log`) };
};
const node = (code) => `node -e ${JSON.stringify(code)}`;

test('a successful build is logged with its command and exit', async () => {
  const { dir, log } = project('ok');
  await runBuild(dir, { command: node('console.log("built")'), timeout: 10 }, log);
  const text = fs.readFileSync(log, 'utf8');
  assert.match(text, /^\$ node -e/);
  assert.match(text, /built/);
  assert.match(text, /# exited 0 after \d+s/);
});

test('a failing build says its exit code', async () => {
  const { dir, log } = project('fail');
  await assert.rejects(runBuild(dir, { command: node('console.error("boom"); process.exit(3)'), timeout: 10 }, log), /exited with code 3/);
  assert.match(fs.readFileSync(log, 'utf8'), /boom/);
});

test('a folder without node_modules is refused and nothing is run', async () => {
  const { dir, log } = project('nomods', { modules: false });
  await assert.rejects(runBuild(dir, { command: node('require("fs").writeFileSync("ran","")'), timeout: 10 }, log), /Dependencies aren’t installed/);
  assert.equal(fs.existsSync(path.join(dir, 'ran')), false);
  assert.match(fs.readFileSync(log, 'utf8'), /No node_modules/);
});

test('the build sees CI and runs in the project folder', async () => {
  const { dir, log } = project('env');
  await runBuild(dir, { command: node('console.log(process.env.CI, process.env.BROWSER, process.cwd())'), timeout: 10 }, log);
  assert.match(fs.readFileSync(log, 'utf8'), new RegExp(`1 none .*${path.basename(dir)}`));
});

test('a timeout stops a build whose grandchild holds the output open', async () => {
  const { dir, log } = project('hang');
  // A shell that starts a long-running child, like `npm run build` does.
  const command = `sh -c 'sleep 30' ; echo after`;
  const t0 = Date.now();
  await assert.rejects(runBuild(dir, { command, timeout: 1 }, log), /timed out after 1s/);
  assert.ok(Date.now() - t0 < 5000, `rejected after ${Date.now() - t0}ms, expected well under the 30s sleep`);
});
