// Parcours complet d'un étudiant (téléphone et PC) en séance chronométrée : erreurs, indices, débordements.
const { chromium } = require('playwright');
global.window = global; require('../src/sim.js'); require('../src/exercises.js'); require('../src/quiz_parcours.js');
const QX = global.RL.EXERCISES;
(async () => {
  await fetch('http://127.0.0.1:8787/api/session', { method: 'POST', headers: { 'x-prof-key': 'test-key-123', 'content-type': 'application/json' }, body: JSON.stringify({ action: 'start', seconds: 1800 }) });
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  for (const [w, h, tag] of [[390, 844, 'phone'], [1366, 768, 'pc']]) {
    const p = await b.newPage({ viewport: { width: w, height: h } }); const errs = [], issues = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
    const over = async (where) => { const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (o > 2) issues.push(`${where}: débordement horizontal ${o}px`); };
    await p.goto('http://127.0.0.1:8787/?track=1'); await over('accueil (nom)');
    await p.fill('#w-name', 'QA ' + tag + '-rmq26'); await p.click('#w-go'); await p.waitForTimeout(6000);
    if (await p.locator('#rl-gate').count()) issues.push('écran d’attente encore visible alors que la séance tourne');
    await over('accueil');
    let i = 0;
    for (const ex of QX) {
      await p.evaluate(id => { location.hash = '#/ex/' + id; }, ex.id); await p.waitForTimeout(250); await over('page cours ' + ex.id);
      await p.evaluate(id => { location.hash = '#/edit/' + id; }, ex.id); await p.waitForTimeout(350); await over('questions ' + ex.id);
      if (ex.id === 'b3' && await p.evaluate(() => location.hash) !== '#/edit/b3') issues.push('b3 refusée alors que 8 parties sont faites');
      if (i % 3 === 0) { await p.click('#eb-hint'); await p.waitForTimeout(150); }
      if (i % 2 === 0) { await p.click('#eb-test'); await p.waitForTimeout(150); }
      for (const q of ex.questions) for (const k of [].concat(q.answer)) await p.click(`.qcard[data-q="${q.id}"] input[value="${k}"]`);
      await p.click('#eb-test'); await p.waitForTimeout(250);
      const v = await p.locator('.quiz-verdict').innerText().catch(() => '');
      if (!/Bravo/.test(v)) issues.push(ex.id + ' non validée : ' + v.slice(0, 60));
      i++;
    }
    await p.evaluate(() => { location.hash = '#/'; }); await p.waitForTimeout(500); await over('accueil fin');
    await p.click('[data-profile]'); await p.waitForTimeout(300); await over('profil');
    await p.screenshot({ path: `/tmp/qa-${tag}-profile.png` });
    const st = await p.evaluate(() => { const S = window.RabbitLab.state(); return { done: Object.values(S.ex).filter(x => x.status === 'done').length, score: document.querySelector('.rl-user') && document.querySelector('.rl-user').innerText.replace(/\n/g, ' ') }; });
    await p.evaluate(() => { location.hash = '#/about'; }); await p.waitForTimeout(300); await over('à propos');
    console.log(tag, JSON.stringify(st), '| problèmes:', issues.length ? issues : 'aucun', '| erreurs:', errs.length ? errs : 'aucune');
  }
  await b.close();
})();
