import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const htmlPaths = ['index (2) (1).html', 'index.html'];
const htmlSources = htmlPaths.map(path => [path, readFileSync(path, 'utf8')]);
const html = htmlSources[0][1];
for (const [path, source] of htmlSources) {
  for (const required of ['function paintShopResults(host)', 'const shopAvailable =', 'const unlockLines = it =>' , 'Search this collection', 'Not owned', 'UNLOCK REQUIREMENTS']) {
    assert.ok(source.includes(required), `${path} is missing Stage 10.6C shop feature: ${required}`);
  }
  assert.ok(source.includes('!it.archived'), `${path} must hide archived listings from the player shop`);
  assert.ok(source.includes('if (isOwned(it))'), `${path} must prevent duplicate purchases in the client flow`);
}
const studioJs = readFileSync('vault-studio.js', 'utf8');
const migration = readFileSync('supabase-stage-10-6b-management.sql', 'utf8');
const stage105 = readFileSync('supabase-stage-10-5 (1).sql', 'utf8');

// Stage 10.5 explicitly adds these shop_items columns; keep UI and RPC aligned with that schema.
assert.ok(stage105.includes('add column if not exists unlock_condition jsonb'), 'Stage 10.5 must define shop_items.unlock_condition');
assert.ok(stage105.includes('add column if not exists archived boolean'), 'Stage 10.5 must define shop_items.archived');
assert.ok(studioJs.includes('cur.unlock_condition'), 'Shop editor must read the Stage 10.5 unlock_condition column');
assert.ok(studioJs.includes('unlock_condition: unlockJson'), 'Shop editor must save the Stage 10.5 unlock_condition column');
assert.ok(migration.includes("coalesce(it.unlock_condition, '{}'::jsonb)"), 'Purchase RPC must read the Stage 10.5 unlock_condition column');
assert.ok(studioJs.includes('unlockJson.min_daily_wins > 2147483647'), 'Studio must reject unlock win counts outside PostgreSQL integer range');
assert.ok(migration.includes("translate(v_unlock->>'min_daily_wins', '0123456789', '') <> ''") && migration.includes("length(v_unlock->>'min_daily_wins') > 10") && migration.includes("(v_unlock->>'min_daily_wins')::numeric > 2147483647"), 'Purchase RPC must validate numeric win counts and reject integer overflow');
assert.ok(studioJs.includes('function isRegistryVisibleAsset(asset)'), 'Studio must validate public registry asset visibility');
assert.ok(studioJs.includes("asset.domain !== 'icon' || !isRegistryVisibleAsset(asset)"), 'Icon-set publication must reject private mapped assets');
assert.ok(studioJs.includes("if ((cur.cover_asset_id && !isRegistryVisibleAsset(cover)) || invalidMembers.length)"), 'Collection publication must reject private covers and members');
assert.ok(studioJs.includes("willBeAvailable && linkedAsset && !isRegistryVisibleAsset(linkedAsset)"), 'Available shop listings must reject private linked artwork');
assert.ok(migration.includes("'bg_asset_id', case"), 'Published registry must omit private theme background references');
assert.ok(migration.includes("a.visibility in ('public', 'shop_only')"), 'Published registry must filter private icon mappings');
assert.ok(migration.includes('si.available_from <= now()') && migration.includes('si.available_until >= now()'), 'Published collections must respect shop listing availability windows');


new vm.Script(studioJs, { filename: 'vault-studio.js' });

let parsedInlineScripts = 0;
for (const [htmlPath, source] of htmlSources) {
  const scriptTags = [...source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  for (const [index, match] of scriptTags.entries()) {
    const attrs = match[1] || '';
    if (/\bsrc\s*=/.test(attrs)) continue;
    const type = (attrs.match(/\btype\s*=\s*["']([^"']+)["']/i) || [])[1] || '';
    if (type && !/^(?:text|application)\/javascript(?:;.*)?$/i.test(type)) continue;
    new vm.Script(match[2], { filename: `${htmlPath}-inline-${index + 1}.js` });
    parsedInlineScripts++;
  }
}
assert.ok(parsedInlineScripts > 0, 'Expected at least one inline JavaScript block');

const dollarPairs = (migration.match(/\$\$/g) || []).length;
assert.equal(dollarPairs % 2, 0, 'PostgreSQL $$ quote delimiters must be paired');
assert.equal(migration.split(/\r?\n/).filter(line => line.trim() === '$;').length, 0,
  'Found an invalid single-dollar closing delimiter');

for (const required of [
  'create or replace function public.get_published_registry()',
  'create or replace function public.purchase_item(p_item text)',
  'create or replace function public.studio_shop_item_usage()',
  'create or replace function public.studio_delete_shop_item(p_item text)',
  'for update',
  "'min_daily_wins'",
  "'required_item_id'"
]) {
  assert.ok(migration.includes(required), `Migration is missing expected safeguard: ${required}`);
}

console.log(`PASS: vault-studio.js parsed; ${parsedInlineScripts} inline game scripts parsed across both game entry files; Stage 10.6B migration and Stage 10.6C shop safeguards present.`);
console.log('NOTE: This is a static smoke test, not a PostgreSQL migration or browser integration test.');
