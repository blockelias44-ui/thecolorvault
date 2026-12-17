import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const htmlPaths = ['index (2) (1).html', 'index.html'];
const htmlSources = htmlPaths.map(path => [path, readFileSync(path, 'utf8')]);
const studio = readFileSync('vault-studio.js', 'utf8');
const migration = readFileSync('supabase-stage-10-6d-vault-pass.sql', 'utf8');

for (const [path, source] of htmlSources) {
  for (const required of [
    'id="navPass"', 'id="dPass"', 'id="passB"',
    "cloud.rpc('vault_pass_state'", "cloud.rpc('claim_vault_pass_reward'",
    "cloud.rpc('unlock_vault_pass_premium'", 'function paintPass()',
    'FREE TRACK', 'VAULT+ TRACK', 'MISSIONS'
  ]) assert.ok(source.includes(required), path + ' is missing Vault Pass feature: ' + required);
  assert.equal((source.match(/const vaultPass = \{/g) || []).length, 1, path + ' must declare Vault Pass state once');
  const ids = [...source.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
  assert.ok(!duplicates.includes('navPass') && !duplicates.includes('dPass') && !duplicates.includes('passB'),
    path + ' contains duplicate Vault Pass element IDs');
  const scripts = [...source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  for (const [index, match] of scripts.entries()) {
    const attrs = match[1] || '';
    if (/\bsrc\s*=/.test(attrs)) continue;
    const type = (attrs.match(/\btype\s*=\s*["']([^"']+)["']/i) || [])[1] || '';
    if (type && !/^(?:text|application)\/javascript(?:;.*)?$/i.test(type)) continue;
    new vm.Script(match[2], { filename: path + '-inline-' + (index + 1) + '.js' });
  }
}

new vm.Script(studio, { filename: 'vault-studio.js' });
for (const required of [
  "{ id: 'vaultpass',      label: 'Vault Pass' }",
  "case 'vaultpass': renderVaultPassManager(body); break;",
  'function renderVaultPassManager(body)',
  "savePassRecord('vault_pass_seasons'",
  "savePassRecord('vault_pass_rewards'",
  "savePassRecord('vault_pass_missions'",
  'passMigrationReady'
]) assert.ok(studio.includes(required), 'Creative Studio is missing Vault Pass manager feature: ' + required);

for (const required of [
  'create table if not exists public.vault_pass_seasons',
  'create table if not exists public.vault_pass_rewards',
  'create table if not exists public.vault_pass_missions',
  'create table if not exists public.vault_pass_players',
  'create table if not exists public.vault_pass_claims',
  'alter table public.vault_pass_seasons enable row level security',
  'alter table public.vault_pass_rewards enable row level security',
  'alter table public.vault_pass_missions enable row level security',
  'alter table public.vault_pass_players enable row level security',
  'alter table public.vault_pass_claims enable row level security',
  'create or replace function public.vault_pass_state()',
  'create or replace function public.claim_vault_pass_reward(p_reward_id text)',
  'create or replace function public.unlock_vault_pass_premium(p_season_id text)',
  'unique (user_id, reward_id)',
  'on conflict(user_id,reward_id) do nothing',
  "grant execute on function public.vault_pass_state() to authenticated",
  'revoke all on function public.vault_pass_state() from public, anon',
  "values(v_user,-s.premium_price_credits,'purchase','vault_pass_premium:' || s.id,null)",
  "pp.kind = 'daily'",
  "pp.status = 'won'"
]) assert.ok(migration.includes(required), 'Vault Pass migration is missing safeguard: ' + required);

assert.ok(migration.toLowerCase().includes('this migration does not make puzzle outcomes tamper-proof'),
  'Migration must document the existing client-editable progress limitation');
assert.ok(!/stripe|paypal|checkout\.com/i.test(migration), 'Vault Pass must not introduce real-money payment integration');
const dollarPairs = (migration.match(/\$\$/g) || []).length;
assert.equal(dollarPairs % 2, 0, 'Vault Pass SQL dollar quote delimiters must be paired');
console.log('PASS: Vault Pass game scripts and Creative Studio script parse; player UI, Studio manager, RLS, RPC and duplicate-claim safeguards are present.');
console.log('NOTE: Static checks only. They do not execute PostgreSQL or browser workflows.');
