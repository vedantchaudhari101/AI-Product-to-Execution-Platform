import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../config/env';

/**
 * Private file storage for uploaded documents. Keys are `<orgId>/<random hex>`: the org id is a
 * validated ObjectId and the file name is random, so no user input ever reaches the file path.
 * Files are written with owner-only permissions and are never served over HTTP.
 */
const root = () => path.resolve(env.UPLOAD_DIR);
const KEY_RX = /^[a-f\d]{24}\/[a-f\d]{32}$/;

function resolveKey(key: string): string {
  if (!KEY_RX.test(key)) throw new Error('Invalid storage key');
  const full = path.resolve(root(), key);
  if (!full.startsWith(root() + path.sep)) throw new Error('Invalid storage key');
  return full;
}

export async function saveFile(orgId: string, data: Buffer): Promise<string> {
  const key = `${orgId}/${randomBytes(16).toString('hex')}`;
  const full = resolveKey(key);
  await fs.mkdir(path.dirname(full), { recursive: true, mode: 0o700 });
  await fs.writeFile(full, data, { mode: 0o600, flag: 'wx' });
  return key;
}

export async function deleteFile(key: string): Promise<void> {
  await fs.rm(resolveKey(key), { force: true });
}
