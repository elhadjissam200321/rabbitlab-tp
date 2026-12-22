const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errs = [];
  const mk = async (name, parts, help) => {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(name + ': ' + e.message));
    await p.goto('http://127.0.0.1:8787/?track=1'); await p.fill('#w-name', name); await p.click('#w-go');
    await p.evaluate((ids) => { const S = window.RabbitLab.state(); for (const id of ids) { S.ex[id].status = 'done'; S.ex[id].doneAt = Date.now(); } }, parts);
    await p.evaluate(() => window.RabbitLab.state().ex.p01.status && 0); if (help) await p.click('[data-help]'); await p.evaluate(() => { const S = window.RabbitLab.state(); S.activity.push({t:Date.now(),type:'x'}); }); await p.click('[data-help]'); await p.click('[data-help]'); await p.waitForTimeout(1500);
    await p.evaluate(() => { location.hash = '#/about'; }); await p.waitForTimeout(100); await p.evaluate(() => { location.hash = '#/'; });
    await p.waitForTimeout(2500); return p;
  };
  const a = await mk('Amina El Idrissi', ['p01', 'p02', 'p03'], false);
  const y = await mk('Youssef Bennani', ['p01'], true);
  const i = await mk('Issam Elhadj', ['p01', 'p02'], false);
  await a.evaluate(() => { location.hash = '#/about'; }); await a.waitForTimeout(100); await a.evaluate(() => { location.hash = '#/'; }); await a.waitForTimeout(1500);
  await i.screenshot({ path: '/tmp/rank-issam.png' });
  console.log('issam rank:', (await i.locator('#rank-body').innerText()).replace(/\n/g, ' | '));
  const prof = await (await b.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  await prof.goto('http://127.0.0.1:8787/prof'); await prof.waitForTimeout(800); await prof.fill('input[type=password], input', 'test-key-123'); await prof.keyboard.press('Enter'); await prof.waitForTimeout(1500);
  console.log('prof help:', await prof.locator('.helpbox').innerText().catch(() => 'NONE'));
  await prof.screenshot({ path: '/tmp/prof-help.png', clip: { x: 0, y: 0, width: 1366, height: 420 } });
  await y.click('[data-help]'); await y.waitForTimeout(1600); await prof.waitForTimeout(11000);
  console.log('after cancel:', await prof.locator('.helpbox').count());
  console.log('errors', errs);
  await b.close();
})();
