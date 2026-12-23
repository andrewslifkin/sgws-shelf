import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const GRACE_MS = 2000;

// Run a project's build command in `dir`, logging to `logPath`. Resolves when
// it exits 0; rejects with a message fit to show the user otherwise. Never
// installs anything: a folder without node_modules is refused.
//
// The command runs in its own process group so a timeout can stop the whole
// tree (npm -> sh -> vite), not just the shell: grandchildren holding the
// output pipes would otherwise keep the build "running" long past the timeout.
export function runBuild(dir, { command, timeout }, logPath) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(path.join(dir, 'node_modules'))) {
      fs.writeFileSync(logPath, `No node_modules in ${dir}\n`);
      reject(new Error('Dependencies aren’t installed. Run npm install in this folder, then retry.'));
      return;
    }
    const started = Date.now();
    const out = fs.createWriteStream(logPath);
    out.write(`$ ${command}\n# ${dir}\n\n`);
    const child = spawn(command, {
      cwd: dir,
      shell: true,
      detached: true,
      env: { ...process.env, CI: '1', BROWSER: 'none', FORCE_COLOR: '0' },
    });
    const killGroup = (signal) => {
      try {
        process.kill(-child.pid, signal);
      } catch {
        /* already gone */
      }
    };
    child.stdout.pipe(out, { end: false });
    child.stderr.pipe(out, { end: false });

    let timedOut = false;
    let settled = false;
    let hardKill = null;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(hardKill);
      fn(value);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup('SIGTERM');
      hardKill = setTimeout(() => killGroup('SIGKILL'), GRACE_MS);
      // Don't wait on pipes a stubborn grandchild still holds open.
      hardKill.unref?.();
      setTimeout(() => {
        out.end(`\n# timed out after ${timeout}s\n`);
        finish(reject, new Error(`${command} timed out after ${timeout}s.`));
      }, GRACE_MS + 250).unref?.();
    }, timeout * 1000);

    child.on('close', (code, signal) => {
      const secs = Math.round((Date.now() - started) / 1000);
      if (settled) return;
      out.end(`\n# exited ${code ?? signal} after ${secs}s\n`);
      if (timedOut || signal) finish(reject, new Error(`${command} timed out after ${timeout}s.`));
      else if (code !== 0) finish(reject, new Error(`${command} exited with code ${code} after ${secs}s.`));
      else finish(resolve);
    });
    child.on('error', (err) => finish(reject, err));
  });
}
