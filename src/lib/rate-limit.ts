// Brute-force protection kept in the database, so it holds across serverless instances.
import { pool } from "@/db";

export type Limit = { max: number; windowMin: number; lockMin: number };

export const LIMITS = {
  /** wrong passwords for one account */
  email: { max: 5, windowMin: 15, lockMin: 15 },
  /** wrong passwords from one network address, any account */
  ip: { max: 25, windowMin: 15, lockMin: 30 },
  /** wrong two-step codes for one account */
  mfa: { max: 5, windowMin: 15, lockMin: 15 },
  /** wrong current password when changing it, or when turning 2FA off */
  reauth: { max: 5, windowMin: 15, lockMin: 15 },
} satisfies Record<string, Limit>;

/** Minutes left on a lock for any of the keys, or 0. */
export async function lockedFor(keys: string[]): Promise<number> {
  if (!keys.length) return 0;
  const r = await pool().query<{ m: number | null }>(
    `SELECT ceil(extract(epoch FROM max(locked_until) - now()) / 60)::int AS m
     FROM auth_attempts WHERE key = ANY($1) AND locked_until > now()`, [keys]);
  return r.rows[0]?.m ?? 0;
}

/** Counts a failure; returns true when this failure locked the key. */
export async function recordFailure(key: string, l: Limit): Promise<boolean> {
  const r = await pool().query<{ fails: number }>(
    `INSERT INTO auth_attempts (key, fails, first_at) VALUES ($1, 1, now())
     ON CONFLICT (key) DO UPDATE SET
       fails = CASE WHEN auth_attempts.first_at < now() - make_interval(mins => $2) THEN 1 ELSE auth_attempts.fails + 1 END,
       first_at = CASE WHEN auth_attempts.first_at < now() - make_interval(mins => $2) THEN now() ELSE auth_attempts.first_at END
     RETURNING fails`, [key, l.windowMin]);
  if ((r.rows[0]?.fails ?? 0) < l.max) return false;
  await pool().query(
    `UPDATE auth_attempts SET fails = 0, first_at = now(), locked_until = now() + make_interval(mins => $2) WHERE key = $1`,
    [key, l.lockMin]);
  return true;
}

export async function clearFailures(keys: string[]) {
  if (keys.length) await pool().query(`DELETE FROM auth_attempts WHERE key = ANY($1)`, [keys]);
}
