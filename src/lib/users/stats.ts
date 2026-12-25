// The numbers of the admins' Users table. Counted from the real rows and kept in user_stats, so the table can be
// sorted by them without counting every user's data on each visit.
import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { waitingCount } from "@/lib/dashboard";

const BATCH = 25;

/** Counts the given users again. */
export async function refreshUserStats(ids: string[]) {
  if (!ids.length) return;
  const waiting = await waitingCount(sql`u.id`);
  await db.execute(sql`
    INSERT INTO user_stats (user_id, businesses, checks, contacts, campaigns, waiting, last_active_at, counted_at)
    SELECT u.id,
      (SELECT count(*) FROM gmb_clients g WHERE g.created_by = u.id),
      (SELECT count(*) FROM gmb_audits x JOIN gmb_clients g ON g.id = x.client_id WHERE g.created_by = u.id)
        + (SELECT count(*) FROM gmb_deep_audits x WHERE x.created_by = u.id) + (SELECT count(*) FROM grid_scans x WHERE x.created_by = u.id)
        + (SELECT count(*) FROM site_runs x JOIN site_projects p ON p.id = x.project_id WHERE p.created_by = u.id),
      (SELECT count(*) FROM contacts c WHERE c.created_by = u.id),
      (SELECT count(*) FROM campaigns c WHERE c.owner_id = u.id) + (SELECT count(*) FROM link_campaigns c WHERE c.owner_id = u.id),
      ${waiting},
      greatest(u.last_login_at, (SELECT max(s.last_seen_at) FROM sessions s WHERE s.user_id = u.id), (SELECT a.created_at FROM audit_log a WHERE a.user_id = u.id ORDER BY a.id DESC LIMIT 1)),
      now()
    FROM users u WHERE u.id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
    ORDER BY u.id -- two counts at once lock the rows in the same order
    ON CONFLICT (user_id) DO UPDATE SET businesses = excluded.businesses, checks = excluded.checks, contacts = excluded.contacts,
      campaigns = excluded.campaigns, waiting = excluded.waiting, last_active_at = excluded.last_active_at, counted_at = excluded.counted_at`);
}

/**
 * Background: users never counted first, then the oldest counts. Someone who did something is counted again after
 * 15 minutes, everyone else after an hour (mail and reviews arrive without them). Stops at the deadline.
 */
export async function userStatsTick(until: number) {
  while (Date.now() < until) {
    const r = await db.execute<{ id: string }>(sql`
      SELECT u.id FROM users u LEFT JOIN user_stats s ON s.user_id = u.id
      WHERE s.user_id IS NULL OR s.counted_at < now() - interval '1 hour' OR (s.counted_at < now() - interval '15 minutes' AND (
        EXISTS (SELECT 1 FROM sessions x WHERE x.user_id = u.id AND x.last_seen_at > s.counted_at)
        OR (SELECT a.created_at FROM audit_log a WHERE a.user_id = u.id ORDER BY a.id DESC LIMIT 1) > s.counted_at))
      ORDER BY s.counted_at NULLS FIRST LIMIT ${BATCH}`);
    if (!r.rows.length) return;
    await refreshUserStats(r.rows.map((x) => x.id));
    if (r.rows.length < BATCH) return;
  }
}
