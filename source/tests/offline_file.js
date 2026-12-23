const { chromium } = require('playwright');
global.window = global; require('/home/claude/rabbitlab/src/sim.js'); require('/home/claude/rabbitlab/src/exercises.js'); require('/home/claude/rabbitlab/src/quiz_parcours.js');
const QX = global.RL.EXERCISES;
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ offline: true, viewport: { width: 1366, height: 768 } });
  const p = await ctx.newPage(); const errs = []; const reqs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('request', r => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) reqs.push(r.url()); });
  await p.goto('file:///tmp/off/TP_RabbitLab.html'); await p.fill('#w-name', 'Test Offline'); await p.click('#w-go'); await p.waitForTimeout(800);
  console.log('gate:', await p.locator('#rl-gate').count());
  for (const ex of QX) { await p.evaluate(id => { location.hash = '#/edit/' + id; }, ex.id); await p.waitForTimeout(250);
    for (const q of ex.questions) for (const k of [].concat(q.answer)) await p.click(`.qcard[data-q="${q.id}"] input[value="${k}"]`);
    await p.click('#eb-test'); await p.waitForTimeout(250); }
  await p.evaluate(() => { location.hash = '#/'; }); await p.waitForTimeout(600);
  console.log('header:', (await p.locator('header').first().innerText()).replace(/\n/g,' '));
  await p.screenshot({ path: '/tmp/off-home.png' });
  await p.reload(); await p.waitForTimeout(800); console.log('after reload:', (await p.locator('header').first().innerText()).replace(/\n/g,' '));
  console.log('net requests:', reqs, 'errors:', errs); await b.close();
})();
