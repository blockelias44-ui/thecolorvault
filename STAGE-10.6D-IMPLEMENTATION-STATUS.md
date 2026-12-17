# Stage 10.6D — Vault Pass Implementation Status

**Branch:** stage-10-6d-vault-pass  
**Pull request:** #6 — draft, unmerged  
**Base:** main (branch ancestry includes Stage 10.6B and 10.6C development work)  
**Database:** the Stage 10.6D SQL migration is review-only and has not been applied.

## Implemented

### Player experience
- Added a Vault Pass entry in the game navigation and a dedicated player dialog.
- Added season name/description, current level, XP progress and progress-to-next-level display.
- Added daily and weekly mission cards with progress and XP rewards.
- Added separate Free and Vault+ reward tracks.
- Added claim actions for earned rewards, with claimed/locked states.
- Vault+ unlock spends existing in-game Vault Credits only. No real-money payment provider or checkout flow was introduced.
- Reward claims refresh the player's pass state and shop wallet/inventory.

### Creative Studio
- Added a Vault Pass section for creating/editing seasons.
- Added reward definitions by season, level and track.
- Added daily/weekly mission definitions with supported progress metrics.
- Added delete controls for season, reward and mission records.
- Missing Stage 10.6D tables are handled as an optional feature so the rest of Creative Studio remains available before migration.

### Database design (proposed migration)
- Added season, reward, mission, player unlock and reward-claim tables.
- Enabled RLS on all five tables.
- Public season catalogue reads are limited to non-draft seasons; player progress/claim reads are owner-only.
- Player pass progress and claims cannot be written directly through table grants.
- Added authenticated RPCs for state, reward claiming and Vault+ unlocking.
- Reward claims use a unique (user_id, reward_id) constraint and a single transaction for granting the item/credits.
- XP is derived from the user's saved daily player_progress rows, with archive records excluded.
- Premium unlock uses the existing wallet and credit ledger; it is not a real-money purchase.
- SECURITY DEFINER functions have fixed empty search paths, explicit authentication checks and restricted execute grants.

## Important integrity limitation

The existing game allows an account owner to insert/update their own player_progress rows through the current sync system. The pass calculates XP server-side from those rows, but those source records are still user-editable. This prevents duplicate reward claims and protects the wallet/claim transaction flow; it does not make puzzle outcomes tamper-proof. A future server-validated puzzle engine is needed for strong anti-cheat guarantees.

## Validation

- Added scripts/validate-stage-10-6d.mjs to parse both game HTML files and the Creative Studio script, and to check expected schema/RLS/RPC/claim safeguards.
- Added .github/workflows/stage-10-6d-validation.yml.
- Static validation initially caught a case-sensitive assertion mismatch in the test itself; that assertion was corrected. The Vault Pass validation workflow now passes on the latest implementation, including both game entry files and Creative Studio code.
- No PostgreSQL execution, Supabase migration, browser test, signed-in player test or Studio-admin end-to-end test has been performed.

## Release gates

1. Review the migration and apply it to a safe test database before production.
2. Run Supabase security/performance advisors and test anonymous, player and Studio-admin permissions.
3. Create a draft season and sample reward/missions in Creative Studio.
4. Test XP calculations, season boundaries, level locks, duplicate claims, insufficient credits, cosmetic rewards and wallet ledger entries.
5. Exercise the player pass in desktop and mobile browsers.
6. Keep PR #6 draft until these checks and the Stage 10.6B/10.6C dependency release order are resolved.

**No merge, production deployment or database migration execution has been performed.**
