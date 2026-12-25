-- Every team that exists now gets Link Building. Their other tools stay as they are, and an admin can still turn it off under Team.
UPDATE "teams" SET "tools" = "tools" || '["link_building"]'::jsonb WHERE NOT "tools" ? 'link_building';
