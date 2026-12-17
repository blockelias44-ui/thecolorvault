import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const entrypoints = ['index.html', 'index (2) (1).html'];
const required = [
  'Stage 10.8 — Cinematic game presentation',
  'class="vault-hero"',
  'class="vault-scene"',
  'pass-rewards-rail',
  "preview(rewardItem, false)",
  'pass-credit-emblem',
  'vault_pass_state',
  'claim_vault_pass_reward',
  'unlock_vault_pass_premium',
  'VaultStudio.init',
  'vault-studio.js',
  '@media(prefers-reduced-motion:reduce)'
];

for (const file of entrypoints) {
  const html = readFileSync(file, 'utf8');
  assert.ok(html.includes('</style>'), file + ': style block closes');
  for (const token of required) assert.ok(html.includes(token), file + ': missing ' + token);
  assert.equal((html.match(/Stage 10.8 — Cinematic game presentation/g) || []).length, 1, file + ': visual layer appears once');
  assert.ok(html.includes('id="navPass"'), file + ': Vault Pass navigation remains');
  assert.ok(html.includes('id="vault"'), file + ': puzzle board remains');
  assert.ok(html.includes('id="submit"'), file + ': submit control remains');

  const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attrs]) => !/\bsrc\s*=/.test(attrs))
    .map(([, , code]) => code)
    .filter(code => code.trim());
  inlineScripts.forEach((code, index) => new vm.Script(code, { filename: file + ':inline-' + index }));
}

const studio = readFileSync('vault-studio.js', 'utf8');
new vm.Script(studio, { filename: 'vault-studio.js' });
console.log('Stage 10.8 checks passed: both entry points, existing game controls, Vault Pass RPC hooks, and JavaScript syntax.');
