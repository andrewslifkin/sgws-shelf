// Item ids: the first 10 hex chars of sha1 of a path. A merged group has no
// path of its own, so its id comes from the group, which keeps a star when the
// latest version changes. Moving a folder changes its id.
import crypto from 'node:crypto';

export const idFor = (abs) => crypto.createHash('sha1').update(abs).digest('hex').slice(0, 10);

export const groupIdFor = (group) => idFor(`group:${group}`);
