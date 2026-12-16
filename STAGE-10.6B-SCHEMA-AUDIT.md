# Stage 10.6B — Database Compatibility Audit

**Branch:** `stage-10-6b-creative-studio-management`  
**Scope:** Static schema and RPC compatibility review only. No database connection or SQL execution was performed.

## Findings

### Stage 10.5 Studio schema — matched

The Stage 10.5 migration defines the Studio tables and fields used by the Stage 10.6B migration:

- `studio_collection_items`: `item_type`, `ref_id`, `collection_id`, `sort_order`, and identity `id`.
- `studio_assets`: `status`, `assignment_target`, `visibility`, `public_url`, version metadata and timestamps.
- `studio_themes`: `shop_item_id`, `bg_asset_id`, `icon_set_id`, `decor_asset_id`, `status`.
- `studio_icon_sets`: `shop_item_id`, `status`, `created_at`.
- `studio_icon_set_items`: `set_id`, `slot_key`, `asset_id`.
- `studio_collections`: `cover_asset_id`, `status`, `sort_order`, `created_at`.
- `studio_activity_log`: `actor_id`, `action`, `entity_type`, `entity_id`, `summary`, `details`.

The migration's extension of the collection item type check is compatible with the original Stage 10.5 constraint, which allowed `asset`, `theme`, and `shop_item`.

### Stage 10 Shop schema — matched against the Stage 10 definition and live client usage

The Stage 10.5 migration extends `shop_items` with the management fields used by this stage, including `unlock_condition` and `archived`. The Stage 10 core shop schema also provides the purchase, wallet, inventory, and catalogue fields.
- `player_wallets`: `user_id`, `balance`, `updated_at`.
- `credit_transactions`: `id`, `user_id`, `amount`, `transaction_type`, `reason`, `related_puzzle_id`, `created_at`.
- `player_inventory`: `user_id`, `item_id`, `slot`, plus inventory identity/equipment metadata.

The Stage 10.6B UI and RPCs use the Stage 10.5 `unlock_condition` and `archived` columns directly; they are not stored in `preview_configuration`. The original `purchase_item(text)` contract is retained: authentication, availability/date checks, wallet creation and row lock, owned/default checks, insufficient-credit response, purchase ledger insert, wallet debit, inventory insert and success response. The new catalogue-row lock additionally serializes purchase against guarded deletion.

### Stage 9 daily progress — column usage confirmed in the game client

The live game writes `player_progress` rows with `user_id`, `kind`, `puzzle_date`, and a top-level `status` field. The new unlock query's `kind = 'daily'` and `status = 'won'` filters match that client-side row shape.

**Limitation:** The Stage 9 SQL table definition itself is not present in the repository's current main-branch files. The column usage was checked against the actual game serializer and sync queries, not a fresh database catalog.

## Safety and concurrency review

- Purchase row locking is retained for wallet balance serialization; the catalogue row is now locked first to prevent deletion racing a purchase.
- Deletion refuses default, owned, previously purchased, or still-referenced shop listings.
- The ownership and purchase statistics are aggregate-only and restricted to Studio administrators.
- Unlock conditions are checked server-side; unknown keys and malformed values are rejected.
- The public registry only includes published assets/themes/icon sets and published collection members that pass the corresponding live checks.
- No wallet, credit, purchase, or inventory data is intentionally rewritten by the migration.

## Still not verified

1. The Stage 9/10 schema has not been introspected from the actual Supabase project.
2. The migration has not been parsed or executed by PostgreSQL.
3. RLS behavior and RPC permissions have not been tested with real anonymous, player, and Studio-admin sessions.
4. No browser or end-to-end purchase test has been run.

## Decision

**Static compatibility review: no confirmed column/signature mismatch found.** This is not database certification. Keep the migration unexecuted until a backup and a safe test database are available, then run it there and test all three permission levels before considering production.


## Published registry visibility

The public registry only exposes assets with status = published and visibility set to public or shop_only. Stage 10.6B publication checks now apply the same rule to theme backgrounds/decorations, icon mappings, collection covers/members, and available shop artwork. The registry function also filters private or unpublished theme/icon references defensively.
