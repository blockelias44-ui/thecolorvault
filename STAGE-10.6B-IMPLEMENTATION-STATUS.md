# Stage 10.6B — Implementation Status

**Branch:** `stage-10-6b-creative-studio-management`  
**Base:** latest `main` at branch creation  
**Current scope:** Creative Studio management only. Player-facing Shop redesign (10.6C) and Vault Pass (10.6D) are not included.

## Implemented in this development branch

### Asset Library and lifecycle
- Added grid/list views, search, category/status/format/assignment filters, sorting and client-side pagination.
- Added lazy image previews for public and private assets, with a short-lived signed-URL cache.
- Expanded the inspector with file, storage, assignment, date and association information.
- Added byte-level upload progress and cancellation using XMLHttpRequest.
- Added duplicate-upload protection and best-effort cleanup of failed uploads.
- Asset duplication now copies the underlying file to a new private storage path and creates its own initial version; it no longer shares the original storage object.
- Replacement and historical restore now clean up staged objects/version rows when the asset pointer was not switched.
- Added side-by-side current/previous version comparison.
- Added explicit unpublish and archive storage transitions back to the private bucket.
- Permanent deletion is blocked while an asset is assigned to the live game or referenced by a theme, icon set, collection or shop listing.
- Unpublish/archive is blocked while published/live content still depends on the asset.
- Enforced the actual 10 MB Supabase Storage ceiling in validation.

### Backgrounds, icon sets, themes and collections
- Background targets now list only screens supported by the current renderer.
- Added background position controls.
- Icon sets can be selected, renamed, duplicated with their mappings, published/unpublished, archived/restored and linked to a Symbols shop listing.
- The live registry now needs to include `shop_item_id` for icon sets; the proposed migration supplies this field.
- Explicit equipped Symbols cosmetics take precedence over a theme-associated icon set.
- Theme Builder now edits a unique slug, heading/body/mono typography, palette, background and published icon-set association; it validates slugs, colours and references.
- Collections now support unique slugs, covers, descriptions, assets, themes, icon sets and shop listings; members can be reordered; collections can be duplicated, published/unpublished and archived/restored.
- Collection publication checks that its cover and linked items are published/live.
- Preview Studio now shows actual linked artwork where available and marks its previews as isolated visual previews rather than live-game simulations.

### Vault Shop Manager and safety
- Reworked the administrative listing editor for name, description, price, category, slot, linked asset/theme, collection, dates, featured state, publication state, availability and supported unlock conditions.
- Publication and player availability are separate. Restoring an archived listing returns it to an unavailable draft.
- Archived listings are forced to remain unavailable by the UI and the proposed purchase RPC migration.
- Unlock conditions supported by the proposed server-side RPC:
  - `min_daily_wins`
  - `required_item_id`
- Added optional ownership and paid-purchase counts, shown only when the administrator-only stats RPC exists.
- Added a guarded deletion RPC. It refuses deletion for default items, owned/purchased items, or items referenced by themes, icon sets or collections.
- The purchase RPC keeps the existing wallet lock, balance debit, ledger and inventory flow; it adds archived-state and unlock-condition checks.

### Dashboard and activity
- Added live, unavailable and archived shop counts; icon-set counts; paid-purchase count when verified stats are available.
- Expanded recent activity to ten entries and show action/entity metadata.
- Added shortcuts for creating shop listings and managing icon sets.
- Added activity entries for key icon-set, collection and blocked-deletion actions.

### Schema compatibility verification
- Rechecked the actual Stage 10.5 migration file in the branch. It explicitly adds `shop_items.unlock_condition` and `shop_items.archived`.
- Kept the Studio editor and purchase RPC aligned with those real columns.
- Extended static validation to assert that Stage 10.5 defines both columns and that Stage 10.6B reads/writes them directly.

## Proposed SQL migration

File: `supabase-stage-10-6b-management.sql`

It:
- Extends collection item types to include icon sets.
- Adds uniqueness guards for one published background per assignment target and one icon set per Symbols shop item.
- Updates `get_published_registry()` to return icon-set shop links and published collection members.
- Updates `purchase_item()` to reject archived listings and enforce the two supported unlock conditions.
- Adds administrator-only shop usage statistics and guarded shop-item deletion RPCs.

**This SQL has not been executed.** It depends on the existing Stage 10 and Stage 10.5 schema being present. It must be reviewed and tested on a Supabase test project or backup before production approval.

## Checks performed

- JavaScript syntax parsing passed for `vault-studio.js`.
- JavaScript syntax parsing passed for all four inline scripts in the game HTML.
- No service-role key or secret key was added.
- GitHub branch comparison shows this branch is ahead of `main`; `main` is unchanged.
- No GitHub Actions workflows were configured for the current commit.
- No browser, Netlify, or live Supabase integration tests have been run.

## Known incomplete items / required verification

1. **Browser testing is still required.** Upload progress/cancellation, signed previews, theme rendering, icon activation, archive/restore and shop workflows have not been exercised in a browser.
2. **Supabase integration testing is still required.** The migration has not been executed. RLS, Storage policies, RPC behaviour and rollback paths need a test-project run.
3. Asset metadata is currently loaded for the Studio and paginated in the interface; true server-side filtering/pagination for very large libraries remains to be implemented.
4. Uploads are staged immediately as private drafts; there is not yet a separate pre-upload metadata queue.
5. The current Stage 10 shop schema supports categories `theme`, `board`, `symbols` and `profile`, and slots `theme`, `board`, `symbols`, `frame`, `avatar`, `pbg` and `ach`. Backgrounds and collections can be managed as Studio content, but should not be sold/equipped as player cosmetics until the player-facing support is implemented and tested in Stage 10.6C.
6. Purchase history for zero-credit items is not written to `credit_transactions`; the dashboard therefore reports **paid purchases** and current owners, not a fabricated all-time purchase total.
7. The repository's game file is named `index (2) (1).html`; no root `index.html`, `netlify.toml`, `package.json` or `_redirects` file was found on `main`. Verify the Netlify publish/build configuration before creating a branch preview. Do not rename or duplicate the entry file without confirming the site's configuration.

## Safety status

- No production deployment.
- No merge to `main`.
- No database migration execution.
- No player balances, inventory or purchase history were modified.


## Additional code-review fixes

- Corrected the PostgreSQL dollar-quote delimiters in both duplicate-detection blocks and the published-registry function. The migration previously would not parse.
- Corrected the migration header so it accurately states that the migration replaces `purchase_item()` while preserving the existing wallet, ledger and inventory flow.
- The purchase RPC now locks the selected shop catalogue row, serializing a purchase against an administrator's guarded deletion of that same listing.
- Storage deletion now checks the HTTP response, treats an already-missing object as cleaned up, and surfaces other failures instead of silently reporting success.
- Asset unpublish/archive rollback now restores both the asset row and its version-history pointer if cleanup of the former public object fails.
- Permanent asset deletion now removes historical objects before the current object, so a failed historical cleanup does not first remove the current file.
- Icon-set shop-link changes now require verified zero ownership for the new listing, prevent changing an existing live listing, and prevent linking an unpublished set to an available listing.
- Re-ran JavaScript syntax parsing for `vault-studio.js` and all four inline scripts in the game HTML; all passed.

These remain static/code-review checks only. The SQL has not been run against PostgreSQL or Supabase, and browser/integration testing is still outstanding.


## Database compatibility audit

Added [STAGE-10.6B-SCHEMA-AUDIT.md](./STAGE-10.6B-SCHEMA-AUDIT.md). Static review found no confirmed Stage 10.5 Studio or Stage 10 Shop column/signature mismatch. The daily-progress filters match the actual game serializer and sync row shape. The Stage 9 SQL definition is not tracked in the repository, and no PostgreSQL/Supabase execution, RLS test, or browser test has been performed. The migration remains review-only and must not be run against production yet.


## Automated static validation

Added a dependency-free Node.js smoke-test script at `scripts/validate-stage-10-6b.mjs` and a GitHub Actions workflow at `.github/workflows/stage-10-6b-validation.yml`. The workflow was registered and its first push run completed successfully (run #1). The checks parsed `vault-studio.js` and the inline game scripts, and verified expected migration safeguards and balanced PostgreSQL dollar-quote delimiters. The checks are intentionally static and do not execute SQL or deploy the game.

### Published asset visibility safeguard
- Studio publication now verifies linked assets are included in the public registry (published and public/shop_only) before publishing themes, icon sets, collections, or available shop listings.
- The registry RPC now nulls unavailable theme background/icon-set references and excludes private or unpublished icon mappings.
- Static validation asserts these checks. This protects the live game from published content that points to private storage assets.
- Published collection shop-item members also respect availability start/end timestamps, matching the Studio's live-availability check.



### Unlock-condition numeric safety
- The Studio editor and purchase RPC now reject daily-win requirements above PostgreSQL's signed integer limit. The SQL uses a length-guarded CASE expression before numeric conversion, preventing malformed oversized values from causing an integer-cast failure during a purchase attempt.
