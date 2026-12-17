# Stage 10.6C — Player-Facing Vault Shop

**Branch:** `stage-10-6c-vault-shop-redesign`  
**Pull request base:** `main` (PR #5 was retargeted to `main` to request an integrated Netlify Deploy Preview).  
**Development dependency:** Stage 10.6B is included in the branch history and remains a prerequisite for the Stage 10.6C shop redesign.  
**Scope:** Player-facing shop experience. This branch is layered on the unmerged Stage 10.6B development branch; it does not change `main`.

## Implemented

- Reworked the shop header and credit balance into a clearer editorial layout.
- Added category tabs with live item counts.
- Added catalogue search across item name, description, category and equipment slot.
- Added owned / not-owned filters and sorting by recommended order, price and name.
- Added clearer product cards with preview action, category/slot metadata, ownership/equipped status, price and unlock requirements.
- Added unlock-condition descriptions for the existing Stage 10.5 / 10.6B supported fields: `min_daily_wins` and `required_item_id`.
- Added item-detail disclosure of unlock requirements and clearer unavailable states.
- Player-facing listings now exclude unavailable, archived and out-of-window items while retaining catalogue metadata for owned inventory and purchase history.
- Added client-side purchase preflight for unavailable, already-owned and insufficient-credit items. The database purchase RPC remains authoritative.
- Kept the existing server-side purchase, wallet, inventory, equip and credit-history RPC flows.
- Added responsive shop controls and card styling for narrow screens.
- Kept the original game HTML and root `index.html` entry file aligned.

## Validation

- Extended the static validation script to parse inline JavaScript in both game HTML entry files.
- Added static assertions for the Stage 10.6C search, filters, sorting, unlock-condition presentation, archived-item visibility and duplicate-purchase guard.
- GitHub Actions validation is configured to run on pushes to this branch.

## Not included / not claimed

- No new database migration was required; this stage uses the existing `unlock_condition`, `archived`, availability and purchase RPC schema.
- No new cosmetic slot types or equip RPC contracts were introduced.
- No live browser or end-to-end purchase testing has been performed by the assistant.
- No production merge or deployment has been performed.
- Stage 10.6B remains a prerequisite because this branch is based on the 10.6B development branch.
