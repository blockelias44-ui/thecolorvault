import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const htmlPath = 'index (2) (1).html';
const html = readFileSync(htmlPath, 'utf8');
const studioJs = readFileSync('vault-studio.js', 'utf8');
const migration = readFileSync('supabase-stage-10-6b-management.sql', 'utf8');

new vm.Script(studioJs, { filename: 'vault-studio.js' });

const scriptTags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
let parsedInlineScripts = 0;
for (const [index, match] of scriptTags.entries()) {
  const attrs = match[1] || '';
  if (/\bsrc\s*=/.test(attrs)) continue;
  const type = (attrs.match(/\btype\s*=\s*["']([^"']+)["']/i) || [])[1] || '';
  if (type && !/^(?:text|application)\/javascript(?:;.*)?$/i.test(type)) continue;
  new vm.Script(match[2], { filename: `index-inline-${index + 1}.js` });
  parsedInlineScripts++;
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

console.log(`PASS: vault-studio.js parsed; ${parsedInlineScripts} inline game scripts parsed; migration static safeguards present.`);
console.log('NOTE: This is a static smoke test, not a PostgreSQL migration or browser integration test.');
