-- Defense in depth on top of the API-role lockdown: with RLS on and no policies,
-- Supabase API roles see nothing even if a grant reappears. The Prisma owner role bypasses RLS.
ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ticket_purchases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mint_vouchers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "planets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "planet_ownership_history" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "processed_blockchain_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "indexer_cursors" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "daily_snapshots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "leaderboard_periods" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "leaderboard_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "planet_artifacts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "backend_planets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mineral_accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "planet_upgrade_purchases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mineral_economy_cutover" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "siwe_nonces" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "galaxy_pulse_rounds" ENABLE ROW LEVEL SECURITY;
