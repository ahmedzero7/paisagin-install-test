// Pure helpers for reading dates out of an iOS provisioning profile
// (embedded.mobileprovision). The file is a signed binary wrapper around a
// plain-text plist, so it is searched as bytes and never decoded as a whole.
// No imports, so this file can be tested with plain Node.

// Plist dates look like 2026-12-13T10:20:30Z. This is checked before
// Date.parse, because what Date.parse does with other text depends on the
// JavaScript engine.
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const OPEN = '<date>';
const CLOSE = '</date>';

function matchesAt(bytes: Uint8Array, needle: string, at: number): boolean {
  if (at < 0 || at + needle.length > bytes.length) return false;
  for (let j = 0; j < needle.length; j++) {
    if (bytes[at + j] !== needle.charCodeAt(j)) return false;
  }
  return true;
}

function indexOfAscii(bytes: Uint8Array, needle: string, from = 0): number {
  for (let i = Math.max(0, from); i + needle.length <= bytes.length; i++) {
    if (matchesAt(bytes, needle, i)) return i;
  }
  return -1;
}

function isSpace(b: number | undefined): boolean {
  return b === 0x20 || b === 0x09 || b === 0x0a || b === 0x0d;
}

/** The date stored under a plist key, or null when it is missing or is not a UTC plist date. */
export function readPlistDate(bytes: Uint8Array, key: string): Date | null {
  const marker = `<key>${key}</key>`;
  const keyAt = indexOfAscii(bytes, marker);
  if (keyAt < 0) return null;
  let p = keyAt + marker.length;
  while (isSpace(bytes[p])) p++;
  if (!matchesAt(bytes, OPEN, p)) return null;
  const valueAt = p + OPEN.length;
  const closeAt = indexOfAscii(bytes, CLOSE, valueAt);
  if (closeAt < 0 || closeAt - valueAt > 40) return null;
  const iso = String.fromCharCode(...bytes.subarray(valueAt, closeAt)).trim();
  if (!ISO_UTC.test(iso)) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : new Date(ms);
}
