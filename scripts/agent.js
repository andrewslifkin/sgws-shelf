// Installs Shelf as a per-user launch agent on macOS, so it starts when you
// log in and restarts if it crashes. No admin rights needed.
//   npm run agent:install
//   npm run agent:uninstall
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const LABEL = 'local.shelf';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plist = path.join(os.homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);
const log = path.join(os.homedir(), 'Library', 'Logs', 'Shelf.log');
const uid = process.getuid();

if (process.platform !== 'darwin') {
  console.error('Launch agents are macOS only. Run `npm run serve` instead.');
  process.exit(1);
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function launchctl(...args) {
  try {
    execFileSync('launchctl', args, { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

const target = `gui/${uid}/${LABEL}`;
const loaded = () => launchctl('print', target);
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// launchd tears a service down in the background, so a bootstrap straight after
// a bootout can be undone by it. Wait until the old one is really gone.
function waitUntil(done, ms = 8000) {
  for (let waited = 0; waited < ms; waited += 200) {
    if (done()) return true;
    pause(200);
  }
  return done();
}

function uninstall() {
  launchctl('bootout', target) || launchctl('unload', plist);
  waitUntil(() => !loaded());
  if (fs.existsSync(plist)) fs.unlinkSync(plist);
}

const cmd = process.argv[2];

if (cmd === 'uninstall') {
  uninstall();
  console.log('Shelf launch agent removed.');
  process.exit(0);
}

if (cmd !== 'install') {
  console.error('Usage: node scripts/agent.js install|uninstall');
  process.exit(1);
}

if (!fs.existsSync(path.join(repo, 'dist', 'index.html'))) {
  console.error('Build the UI first: npm run build');
  process.exit(1);
}

// Builds run through your shell's PATH, so keep the one npm was started with.
const PATH = [path.dirname(process.execPath), process.env.PATH || '', '/usr/local/bin', '/usr/bin', '/bin'].join(':');

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${esc(process.execPath)}</string>
    <string>--disable-warning=ExperimentalWarning</string>
    <string>${esc(path.join(repo, 'server', 'index.js'))}</string>
  </array>
  <key>WorkingDirectory</key><string>${esc(repo)}</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>${esc(PATH)}</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>${esc(log)}</string>
  <key>StandardErrorPath</key><string>${esc(log)}</string>
</dict>
</plist>
`;

uninstall();
fs.mkdirSync(path.dirname(plist), { recursive: true });
fs.writeFileSync(plist, xml);
if (!launchctl('bootstrap', `gui/${uid}`, plist) && !launchctl('load', plist)) {
  console.error(`Wrote ${plist} but launchctl refused to load it. Your MDM may block launch agents; use npm run serve instead.`);
  process.exit(1);
}
if (!waitUntil(loaded, 3000)) {
  console.error(`launchctl accepted ${plist} but the service isn't loaded. Run: launchctl bootstrap gui/${uid} ${plist}`);
  process.exit(1);
}
console.log('Shelf is running at http://localhost:4100 and will start when you log in.');
console.log(`Logs: ${log}`);
