-- Row Level Security for the tables added in 0014-0022, 0024 and 0025, which did not turn it on themselves.
-- Same lock as every other table (see 0002): the Supabase Data API roles see nothing, the app's own connection
-- (the table owner) is not affected. Safe on plain Postgres and safe to run on a table that is already locked.
DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'gmb_deep_audits',
    'audit_requests', 'audit_widgets',
    'site_ignores', 'site_pages', 'site_projects', 'site_runs',
    'google_links',
    'gbp_connections', 'gbp_invites', 'gbp_locations',
    'gmb_posts', 'gmb_reply_templates', 'gmb_review_drafts', 'gmb_review_inboxes', 'gmb_reviews',
    'gmb_review_asks', 'gmb_review_customers', 'gmb_review_notes', 'gmb_review_requests',
    'gmb_photos', 'gmb_post_approvals', 'gmb_post_plans',
    'birdeye_filters', 'gbp_alerts', 'gbp_daily', 'gbp_health', 'gmb_workspace_items', 'gmb_workspaces',
    'user_stats'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', tbl);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM authenticated', tbl);
    END IF;
  END LOOP;
END $$;
