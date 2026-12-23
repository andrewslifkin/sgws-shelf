// What a settings change may contain. Checked before anything is saved, so a
// bad value (a string where a list belongs, a negative timeout) is a 400 with a
// message, not a crash later in capture or the scanner. Only the keys the
// Settings screen and config.json use are accepted; folders, port and project
// aliases have their own endpoints.

const positive = { expect: 'a number above 0', ok: (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 };
const nonNegative = { expect: 'a number, 0 or more', ok: (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 };
const atLeastOne = { expect: 'a number, 1 or more', ok: (v) => typeof v === 'number' && Number.isFinite(v) && v >= 1 };
const bool = { expect: 'true or false', ok: (v) => typeof v === 'boolean' };
const text = { expect: 'a non-empty string', ok: (v) => typeof v === 'string' && v.trim() !== '' };
const textOrNull = { expect: 'text or null', ok: (v) => v === null || typeof v === 'string' };
const list = { expect: 'a list of non-empty strings', ok: (v) => Array.isArray(v) && v.every((s) => typeof s === 'string' && s.trim() !== '') };

const SCHEMA = {
  capture: { width: positive, height: positive, scale: positive, settle: nonNegative, quiet: atLeastOne, timeout: positive },
  build: { enabled: bool, command: text, outDirs: list, timeout: positive },
  versions: { group: bool },
  chrome: { channel: text, executablePath: textOrNull },
  ignore: list,
  shareBase: textOrNull,
};

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// The first problem with `patch` as a sentence, or null if it is fine.
export function validateSettings(patch) {
  if (!isObject(patch)) return 'Settings must be an object.';
  for (const [key, value] of Object.entries(patch)) {
    const rule = SCHEMA[key];
    if (!rule) return `Unknown setting “${key}”.`;
    if (typeof rule.ok === 'function') {
      if (!rule.ok(value)) return `${key} must be ${rule.expect}.`;
      continue;
    }
    if (!isObject(value)) return `${key} must be an object.`;
    for (const [sub, v] of Object.entries(value)) {
      const r = rule[sub];
      if (!r) return `Unknown setting “${key}.${sub}”.`;
      if (!r.ok(v)) return `${key}.${sub} must be ${r.expect}.`;
    }
  }
  return null;
}
