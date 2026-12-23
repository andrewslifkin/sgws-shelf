import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSettings } from '../server/settings.js';

const ok = (patch) => assert.equal(validateSettings(patch), null);
const bad = (patch, message) => assert.equal(validateSettings(patch), message);

test('what the Settings screen sends is accepted', () => {
  ok({ capture: { width: 1440, height: 900 } });
  ok({ capture: { settle: 0 } });
  ok({ capture: { quiet: 5 } });
  ok({ build: { enabled: false } });
  ok({ build: { command: 'npm run build', outDirs: ['dist', 'out'], timeout: 120 } });
  ok({ versions: { group: false } });
  ok({ ignore: ['node_modules/', '*.psd'] });
  ok({ ignore: [] });
  ok({});
});

test('other settings in config.json are accepted too', () => {
  ok({ capture: { scale: 2, timeout: 20000 } });
  ok({ chrome: { channel: 'chrome', executablePath: null } });
  ok({ chrome: { executablePath: '/Applications/Chromium.app' } });
  ok({ shareBase: null });
  ok({ shareBase: '/Users/me/OneDrive' });
});

test('numbers must be numbers in range', () => {
  bad({ capture: { width: '1440' } }, 'capture.width must be a number above 0.');
  bad({ capture: { height: 0 } }, 'capture.height must be a number above 0.');
  bad({ capture: { scale: -1 } }, 'capture.scale must be a number above 0.');
  bad({ capture: { settle: -5 } }, 'capture.settle must be a number, 0 or more.');
  bad({ capture: { quiet: 0 } }, 'capture.quiet must be a number, 1 or more.');
  bad({ capture: { timeout: NaN } }, 'capture.timeout must be a number above 0.');
  bad({ build: { timeout: Infinity } }, 'build.timeout must be a number above 0.');
});

test('strings, lists and booleans keep their types', () => {
  bad({ build: { enabled: 'yes' } }, 'build.enabled must be true or false.');
  bad({ build: { command: '   ' } }, 'build.command must be a non-empty string.');
  bad({ build: { outDirs: 'dist' } }, 'build.outDirs must be a list of non-empty strings.');
  bad({ build: { outDirs: ['dist', ''] } }, 'build.outDirs must be a list of non-empty strings.');
  bad({ ignore: 'node_modules/' }, 'ignore must be a list of non-empty strings.');
  bad({ versions: { group: 1 } }, 'versions.group must be true or false.');
  bad({ chrome: { executablePath: 5 } }, 'chrome.executablePath must be text or null.');
});

test('unknown settings and wrong shapes are refused', () => {
  bad({ port: 1 }, 'Unknown setting “port”.');
  bad({ folders: [] }, 'Unknown setting “folders”.');
  bad({ projectAliases: {} }, 'Unknown setting “projectAliases”.');
  bad({ build: { shell: 'x' } }, 'Unknown setting “build.shell”.');
  bad({ capture: 5 }, 'capture must be an object.');
  bad(null, 'Settings must be an object.');
  bad([], 'Settings must be an object.');
});

test('the first problem is the one reported', () => {
  bad({ capture: { width: 'x', height: 'y' } }, 'capture.width must be a number above 0.');
});
