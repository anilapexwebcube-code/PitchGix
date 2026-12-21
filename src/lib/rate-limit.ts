// Database-backed limits hold across serverless instances.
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

/** Atomically allows up to max requests per window, then locks the key for lockMin. */
export async function consumeRateLimit(key: string, l: Limit): Promise<boolean> {
  const r = await pool().query<{ allowed: boolean }>(
    `INSERT INTO auth_attempts (key, fails, first_at) VALUES ($1, 1, now())
     ON CONFLICT (key) DO UPDATE SET
       fails = CASE
         WHEN auth_attempts.locked_until > now() THEN auth_attempts.fails
         WHEN auth_attempts.first_at < now() - make_interval(mins => $2) THEN 1
         WHEN auth_attempts.fails < $3 THEN auth_attempts.fails + 1
         ELSE 0
       END,
       first_at = CASE
         WHEN auth_attempts.locked_until > now() THEN auth_attempts.first_at
         WHEN auth_attempts.first_at < now() - make_interval(mins => $2) THEN now()
         WHEN auth_attempts.fails < $3 THEN auth_attempts.first_at
         ELSE now()
       END,
       locked_until = CASE
         WHEN auth_attempts.locked_until > now() THEN auth_attempts.locked_until
         WHEN auth_attempts.first_at < now() - make_interval(mins => $2) THEN NULL
         WHEN auth_attempts.fails < $3 THEN NULL
         ELSE now() + make_interval(mins => $4)
       END
     RETURNING locked_until IS NULL OR locked_until <= now() AS allowed`,
    [key, l.windowMin, l.max, l.lockMin],
  );
  return r.rows[0]?.allowed === true;
}

export async function clearFailures(keys: string[]) {
  if (keys.length) await pool().query(`DELETE FROM auth_attempts WHERE key = ANY($1)`, [keys]);
}
