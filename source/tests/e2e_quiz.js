// Parcours 6 QCM + 3 bonus, dans Chrome, hors ligne.
const { chromium } = require('playwright');
const path = require('path');
global.window = global; require('../src/sim.js'); require('../src/exercises.js'); require('../src/quiz_parcours.js');
const QX = global.RL.EXERCISES;
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../dist/RabbitLab-TP.html'));
  await p.fill('#w-name', 'Issam Elhadj'); await p.click('#w-go');
  // verrou : b1 avant p01
  await p.evaluate(() => { location.hash = '#/edit/b1'; }); await p.waitForTimeout(300);
  console.log('lock redirect ->', await p.evaluate(() => location.hash));
  for (const ex of QX) {
    await p.evaluate(id => { location.hash = '#/edit/' + id; }, ex.id); await p.waitForTimeout(250);
    if (ex.id === 'p01') { await p.click('#eb-test'); await p.waitForTimeout(150); console.log('p01 vide:', (await p.locator('.quiz-verdict').innerText()).trim()); }
    for (const q of ex.questions) for (const k of [].concat(q.answer)) await p.click(`.qcard[data-q="${q.id}"] input[value="${k}"]`);
    await p.click('#eb-test'); await p.waitForTimeout(200);
    const v = (await p.locator('.quiz-verdict').innerText()).trim();
    console.log(/Bravo/.test(v) ? 'OK  ' : 'FAIL', ex.id, v.split('\n')[0]);
    if (ex.id === 'p06') await p.screenshot({ path: '/tmp/q-p06.png' });
  }
  await p.evaluate(() => { location.hash = '#/'; }); await p.waitForTimeout(400);
  await p.screenshot({ path: '/tmp/q-home-done.png' });
  console.log('score', await p.evaluate(() => document.querySelector('.rl-user').innerText.replace(/\n/g, ' ')));
  console.log('errors', errs);
  await b.close();
})();
