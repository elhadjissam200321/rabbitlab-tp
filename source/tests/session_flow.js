// Séance commune : attente -> démarrage par l'enseignant -> fin -> classement dévoilé.
const { chromium } = require('playwright');
global.window = global; require('../src/sim.js'); require('../src/exercises.js'); require('../src/quiz_parcours.js');
const QX = global.RL.EXERCISES;
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errs = [];
  const st = await b.newPage({ viewport: { width: 390, height: 844 } }); st.on('pageerror', e => errs.push('student: ' + e.message));
  await st.goto('http://127.0.0.1:8787/?track=1'); await st.fill('#w-name', 'Amina El Idrissi'); await st.click('#w-go'); await st.waitForTimeout(1500);
  console.log('gate waiting:', await st.locator('#rl-gate .gate-box h2').innerText().catch(() => 'NONE'));
  await st.screenshot({ path: '/tmp/gate-wait.png' });
  const pr = await b.newPage({ viewport: { width: 1440, height: 900 } }); pr.on('pageerror', e => errs.push('prof: ' + e.message));
  pr.on('dialog', d => d.accept());
  await pr.goto('http://127.0.0.1:8787/prof'); await pr.waitForTimeout(400); await pr.fill('#k', 'test-key-123'); await pr.keyboard.press('Enter'); await pr.waitForTimeout(2500);
  await pr.screenshot({ path: '/tmp/prof-wait.png', clip: { x: 0, y: 0, width: 1440, height: 560 } });
  await pr.selectOption('#s-min', '15'); await pr.click('#s-start'); await pr.waitForTimeout(1500);
  console.log('prof chrono:', await pr.locator('#chrono').innerText());
  await st.waitForTimeout(6000);
  console.log('gate after start:', await st.locator('#rl-gate').count(), '| header timer:', await st.locator('#st-time').innerText());
  for (const ex of QX.slice(0, 2)) { await st.evaluate(id => { location.hash = '#/edit/' + id; }, ex.id); await st.waitForTimeout(300); for (const q of ex.questions) for (const k of [].concat(q.answer)) await st.click(`.qcard[data-q="${q.id}"] input[value="${k}"]`); await st.click('#eb-test'); await st.waitForTimeout(300); }
  await st.waitForTimeout(2000);
  await pr.waitForTimeout(11000); await pr.screenshot({ path: '/tmp/prof-run.png', clip: { x: 0, y: 0, width: 1440, height: 560 } });
  console.log('veil shown:', await pr.locator('.veil').count());
  await pr.click('#s-stop'); await pr.waitForTimeout(2500);
  await pr.screenshot({ path: '/tmp/prof-end.png', clip: { x: 0, y: 0, width: 1440, height: 760 } });
  console.log('podium visible:', await pr.locator('#podium .col[data-sid]').count());
  await st.waitForTimeout(6000);
  console.log('student end:', (await st.locator('#rl-gate .gate-box').innerText().catch(() => 'NONE')).replace(/\n/g, ' | '));
  await st.screenshot({ path: '/tmp/gate-end.png' });
  console.log('errors', errs);
  await b.close();
})();
