import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const files = ['index.html', 'index (2) (1).html'];
const required = [
  'Stage 10.7 — The Vault visual identity',
  '--vault-display:var(--font-serif)',
  '#dShop .feat.vault-featured',
  '.pass-hero:before',
  '.vcs-panel{background:transparent',
  '@media(prefers-reduced-motion:reduce)'
];
const contents = files.map(file => readFileSync(file, 'utf8'));
for (let i = 0; i < contents.length; i++) {
  const html = contents[i];
  assert.ok(html.includes('</style>'), files[i] + ': style block closes');
  for (const token of required) assert.ok(html.includes(token), files[i] + ': missing ' + token);
  assert.equal((html.match(/Stage 10.7 — The Vault visual identity/g) || []).length, 1, files[i] + ': identity layer appears once');
}
assert.ok(contents[0].includes('id="navPass"') && contents[1].includes('id="navPass"'), 'Vault Pass navigation remains in both entry points');
console.log('Stage 10.7 visual identity checks passed for both HTML entry points.');
