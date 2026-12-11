// Environment for both the Next.js app and the worker. Next loads .env itself; scripts and the worker call
// loadEnv() first. Missing values fail loudly instead of silently using a weak default.
import fs from "node:fs";
import path from "node:path";

export function loadEnv() {
  const file = path.join(process.cwd(), ".env");
  if (fs.existsSync(file) && typeof process.loadEnvFile === "function") process.loadEnvFile(file);
}

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}. Run "npm run setup" or see .env.example.`);
  return v;
}

export const env = {
  get databaseUrl() { return need("DATABASE_URL"); },
  /** Public base URL of this app, e.g. https://pitchgix.vercel.app - used for OAuth redirects. */
  get appUrl() {
    // On Vercel the production address is known even without APP_URL
    const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    if (!process.env.APP_URL && vercel) return `https://${vercel}`;
    return need("APP_URL").replace(/\/+$/, "");
  },
  /** Shared secret the cron service sends to /api/cron. */
  get cronSecret() { return process.env.CRON_SECRET || ""; },
  /** Secret for session tokens and signed tracking / unsubscribe links. */
  get appSecret() { return need("APP_SECRET"); },
  /** 32-byte key (base64) that encrypts mailbox passwords and OAuth tokens at rest. */
  get encryptionKey() { return need("ENCRYPTION_KEY"); },
  get isProd() { return process.env.NODE_ENV === "production"; },
};
