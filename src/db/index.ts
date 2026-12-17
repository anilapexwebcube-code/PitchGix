import { Pool, type PoolConfig } from "pg";
import { drizzle, type NodePgDatabase, type NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import * as schema from "./schema";
import { env } from "@/lib/env";

type DB = NodePgDatabase<typeof schema>;
/** The database or an open transaction: lets a helper take part in its caller's transaction. */
export type Executor = PgDatabase<NodePgQueryResultHKT, typeof schema>;
const g = globalThis as unknown as { __pgxPool?: Pool; __pgxDb?: DB };

const isLocalHost = (host: string) => /^(localhost|127\.|\[?::1\]?$)/i.test(host);

/** Is the database server's certificate checked? "unverified" = encrypted, but DATABASE_CA is not set. */
export function databaseTls(url = env.databaseUrl): "local" | "verified" | "unverified" {
  if (isLocalHost(new URL(url).hostname)) return "local";
  return process.env.DATABASE_CA?.trim() ? "verified" : "unverified";
}

/**
 * Pool settings for both a long-running server and serverless functions (Vercel).
 * - Hosted databases (Supabase etc.) get TLS. DATABASE_CA (PEM) verifies the server certificate;
 *   without it the connection is still encrypted but the certificate is not checked (Settings shows a warning).
 * - sslmode in the URL is removed so these TLS settings are the ones used (pg lets the URL win otherwise).
 */
export function poolConfig(url: string, max: number): PoolConfig {
  const u = new URL(url);
  u.searchParams.delete("sslmode");
  const ca = process.env.DATABASE_CA?.trim().replace(/\\n/g, "\n");
  return {
    connectionString: u.toString(),
    max,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 15_000,
    ssl: isLocalHost(u.hostname) ? undefined : ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false },
  };
}

function create(): DB {
  const serverless = !!process.env.VERCEL || !!process.env.AWS_LAMBDA_FUNCTION_NAME;
  const pool = new Pool(poolConfig(env.databaseUrl, Number(process.env.DB_POOL_MAX || (serverless ? 3 : 10))));
  pool.on("error", (e) => console.error("[db] idle client error", e.message));
  g.__pgxPool = pool;
  return drizzle(pool, { schema });
}

/** One pool per process (kept across hot reloads in development). */
export const db: DB = new Proxy({} as DB, {
  get(_t, prop) {
    if (!g.__pgxDb) g.__pgxDb = create();
    const real = g.__pgxDb;
    const v = Reflect.get(real, prop);
    return typeof v === "function" ? v.bind(real) : v;
  },
});

export const pool = () => {
  if (!g.__pgxDb) g.__pgxDb = create();
  return g.__pgxPool!;
};

export * as t from "./schema";
