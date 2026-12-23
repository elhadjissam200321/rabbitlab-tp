const { chromium } = require('playwright');
global.window = global; require('../src/sim.js'); require('../src/exercises.js'); require('../src/quiz_parcours.js');
const QX = global.RL.EXERCISES;
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }); const errs = [];
  const pr = await b.newPage({ viewport: { width: 1440, height: 900 } }); pr.on('pageerror', e => errs.push(e.message)); pr.on('dialog', d => d.accept());
  await pr.goto('http://127.0.0.1:8787/prof'); await pr.fill('#k', 'test-key-123'); await pr.keyboard.press('Enter'); await pr.waitForTimeout(1500);
  await pr.fill('#s-dur', '10:00'); await pr.click('#s-start'); await pr.waitForTimeout(800);
  for (const n of ['Issam ElHadj -test', 'Amina Student']) {
    const st = await b.newPage(); st.on('pageerror', e => errs.push(e.message));
    await st.goto('http://127.0.0.1:8787/?track=1'); await st.fill('#w-name', n); await st.click('#w-go'); await st.waitForTimeout(6000);
    const ex = QX[0]; await st.evaluate(id => { location.hash = '#/edit/' + id; }, ex.id); await st.waitForTimeout(300);
    for (const q of ex.questions) for (const k of [].concat(q.answer)) await st.click(`.qcard[data-q="${q.id}"] input[value="${k}"]`);
    await st.click('#eb-test'); await st.waitForTimeout(2500);
    await st.evaluate(() => { location.hash = '#/'; }); await st.waitForTimeout(500); await st.locator('[data-profile]').first().click(); await st.waitForTimeout(300);
    console.log(n, '→ profil:', (await st.locator('.pf-name').innerText()), '|', await st.locator('.pf-sub').innerText());
  }
  await pr.waitForTimeout(6500);
  const t = await pr.evaluate(() => document.body.innerText);
  console.log('dash shows "-test":', t.includes('-test'), '| équipe tag:', /équipe/.test(t));
  await pr.click('#s-stop'); await pr.waitForTimeout(2500);
  console.log('podium:', (await pr.locator('#podium').innerText()).replace(/\n/g, ' '));
  console.log('errors', errs); await b.close();
})();
