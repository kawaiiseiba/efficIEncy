/**
 * Workspace password rules (pure, no storage): hashing a workspace password,
 * checking it. There is no bypass code: only the admin page can remove a lock.
 */
export type WorkspaceLock = { salt: string; hash: string };

export const PASSWORD_MIN = 4;
export const PASSWORD_MAX = 64;
const ITERATIONS = 100_000;
const hex = (buf: ArrayBuffer | Uint8Array) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Message for a new password that breaks the rules, or null when it is fine. */
export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  if (password !== confirm) return "The two passwords don't match.";
  return null;
}

async function derive(password: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: ITERATIONS }, key, 256);
  return hex(bits);
}

/** Salted hash of a new workspace password; the password itself is never stored. */
export async function createLock(password: string): Promise<WorkspaceLock> {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await derive(password, salt) };
}

export async function matchesLock(lock: WorkspaceLock, password: string): Promise<boolean> {
  if (!password) return false;
  return (await derive(password, lock.salt)) === lock.hash;
}

/** A locked workspace opens only with its own password. */
export async function opensLock(lock: WorkspaceLock | undefined, password: string): Promise<boolean> {
  if (!lock) return true;
  return matchesLock(lock, password);
}

export function readLock(raw: unknown): WorkspaceLock | undefined {
  const r = raw as Partial<WorkspaceLock> | undefined;
  return r && typeof r.salt === "string" && typeof r.hash === "string" && r.salt && r.hash ? { salt: r.salt, hash: r.hash } : undefined;
}
