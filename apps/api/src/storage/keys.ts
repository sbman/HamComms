import { v7 as uuidv7 } from 'uuid';

// Keys look like 2026/12/<uuid>.pdf. Anything else is rejected, which rules
// out path traversal such as ../../etc/passwd.
const KEY_PATTERN = /^\d{4}\/\d{2}\/[0-9a-f-]{36}(\.[a-z0-9]{1,10})?$/;

/** A new, unguessable storage key, filed by month. */
export function newStorageKey(extension?: string): string {
  const now = new Date();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${now.getUTCFullYear()}/${month}/${uuidv7()}${sanitizeExtension(extension)}`;
}

/** Throws unless `key` is one `newStorageKey` could have made. */
export function checkStorageKey(key: string): string {
  if (!KEY_PATTERN.test(key)) throw new Error(`Invalid storage key: ${key}`);
  return key;
}

function sanitizeExtension(extension: string | undefined): string {
  const cleaned = (extension ?? '').toLowerCase().replace(/^\./, '');
  return /^[a-z0-9]{1,10}$/.test(cleaned) ? `.${cleaned}` : '';
}
