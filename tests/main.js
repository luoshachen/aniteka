import { SIM } from './kit.js';
import { logic } from './logic.js';
import { viewer, tasteCheck } from './viewer.js';
import { monkey } from './monkey.js';
import { live } from './live.js';

const P = new URLSearchParams(location.search), out = document.getElementById('out');
let passed = 0; const failed = [];
const post = d => fetch('/report', { method: 'POST', body: JSON.stringify(d) }).catch(() => {});
export const say = async line => { out.textContent += line + '\n'; await post({ line }); };
const only = P.get('only');
async function run(name, f) {
  if (only && !name.includes(only)) return;
  const t = performance.now();
  SIM.errors.length = 0;
  try {
    const note = await f();
    if (SIM.errors.length) throw new Error(SIM.errors.slice(0, 3).join('\n      '));
    passed++; await say(`  верно   ${name}${note ? '. ' + note : ''} (${((performance.now() - t) / 1000).toFixed(1)} с)`);
  } catch (e) { failed.push(name); await say(`  ОШИБКА  ${name}\n      ${e.message}${e.stack && !/не дождались|получили/.test(e.message) ? '\n' + e.stack.split('\n').slice(1, 5).join('\n') : ''}`); }
}
if (P.get('live')) await live(run, say);
else {
  await say('Логика и обмен'); await logic(run);
  for (let s = Number(P.get('first') || 1), n = Number(P.get('seeds') || 1); n--; s++) {
    await say(`Набор случайностей ${s}`); await viewer(run, s); await monkey(run, s);
  }
  await tasteCheck(run);
}
await post({ passed, failed });
