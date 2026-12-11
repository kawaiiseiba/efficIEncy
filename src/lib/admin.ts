/**
 * Hidden admin gate. The admin code is never stored: only its SHA-256 digest.
 * On the credits page the code is typed key by key; a pause longer than
 * ADMIN_KEY_GAP_MS between keys starts over.
 */
export const ADMIN_HASH = "76f37e18c8f45c09ac9e215a72bffd7b2b3161bba618958c463ca5faf9745f44";
export const ADMIN_CODE_LENGTH = 19;
export const ADMIN_KEY_GAP_MS = 1500;
const SESSION_KEY = "efficiency:admin-session";

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function isAdminCode(text: string): Promise<boolean> {
  return text.length === ADMIN_CODE_LENGTH && (await sha256Hex(text)) === ADMIN_HASH;
}

/** Rolling key buffer: returns the last ADMIN_CODE_LENGTH keys typed without a long pause. */
export class KeySequence {
  private keys = "";
  private last = 0;
  push(key: string, at: number): string {
    if (at - this.last > ADMIN_KEY_GAP_MS) this.keys = "";
    this.last = at;
    this.keys = (this.keys + key).slice(-ADMIN_CODE_LENGTH);
    return this.keys;
  }
  reset() { this.keys = ""; this.last = 0; }
}

export function grantAdmin() { try { sessionStorage.setItem(SESSION_KEY, "1"); } catch { /* unavailable */ } }
export function revokeAdmin() { try { sessionStorage.removeItem(SESSION_KEY); } catch { /* unavailable */ } }
export function hasAdmin(): boolean { try { return sessionStorage.getItem(SESSION_KEY) === "1"; } catch { return false; } }
