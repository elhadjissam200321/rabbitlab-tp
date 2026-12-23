// Toutes les actions de l'enseignant : chrono saisi au clavier, temps en plus, pause, fin, réouverture,
// renommage, points ±, hors concours, aide traitée, suppression d'un doublon.
const { chromium } = require('playwright');
global.window = global; require('../src/sim.js'); require('../src/exercises.js'); require('../src/quiz_parcours.js');
const QX = global.RL.EXERCISES;
const wait = (p, ms) => p.waitForTimeout(ms);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errs = [], log = (...a) => console.log(...a);
  const student = async (name) => { const p = await b.newPage({ viewport: { width: 1280, height: 800 } }); p.on('pageerror', e => errs.push(name + ': ' + e.message)); await p.goto('http://127.0.0.1:8787/?track=1'); await p.fill('#w-name', name); await p.click('#w-go'); await wait(p, 1500); return p; };
  const solve = async (p, ex, wrong) => { await p.evaluate(id => { location.hash = '#/edit/' + id; }, ex.id); await wait(p, 400); for (const q of ex.questions) { const k = wrong && q === ex.questions[0] ? (q.answer + 1) % q.options.length : q.answer; await p.click(`.qcard[data-q="${q.id}"] input[value="${k}"]`); } await p.click('#eb-test'); await wait(p, 300); };
  const s1 = await student('amina el idrisi'), s2 = await student('Youssef Bennani'), dup = await student('Youssef Bennani');
  const pr = await b.newPage({ viewport: { width: 1440, height: 900 } }); pr.on('pageerror', e => errs.push('prof: ' + e.message)); pr.on('dialog', d => d.accept());
  await pr.goto('http://127.0.0.1:8787/prof'); await wait(pr, 400); await pr.fill('#k', 'test-key-123'); await pr.keyboard.press('Enter'); await wait(pr, 2500);
  // 1. durée invalide puis valide
  await pr.fill('#s-dur', 'abc'); await pr.click('#s-start'); log('1 invalid duration msg:', await pr.locator('#s-dur-e').innerText());
  await pr.fill('#s-dur', '2:00'); await pr.click('#s-start'); await wait(pr, 1500); log('1 chrono after start 2:00:', await pr.locator('#chrono').innerText());
  await wait(s1, 6000); log('1 student gate gone:', (await s1.locator('#rl-gate').count()) === 0, '| timer', await s1.locator('#st-time').innerText().catch(() => '?'));
  // 2. ajouter 5 (min) et retirer 1:00
  await pr.fill('#s-add', '5'); await pr.click('#s-addb'); await wait(pr, 1200); log('2 after +5:', await pr.locator('#chrono').innerText());
  await pr.fill('#s-add', '1:00'); await pr.click('#s-subb'); await wait(pr, 1200); log('2 after -1:00:', await pr.locator('#chrono').innerText());
  // 3. réponses
  await solve(s1, QX[0], true); await solve(s1, QX[0]); await solve(s2, QX[1]); await wait(s1, 1500);
  // 4. pause / reprise
  await pr.click('#s-pause'); await wait(pr, 1200); log('4 paused chrono:', await pr.locator('#chrono').innerText()); await wait(s1, 6000);
  log('4 student paused gate:', await s1.locator('#rl-gate h2').innerText().catch(() => 'NONE'));
  await s1.evaluate(() => window.RabbitLab.test()); log('4 test blocked while paused');
  await pr.click('#s-pause'); await wait(s1, 6500); log('4 resumed, gate:', await s1.locator('#rl-gate').count());
  // 5. aide -> traitée
  await s2.click('[data-help]'); await wait(s2, 1500); await pr.evaluate(() => refresh()); await wait(pr, 800);
  log('5 help listed:', await pr.locator('.helpbar').count()); await pr.click('[data-done]'); await wait(pr, 1000);
  await s2.evaluate(() => window.RabbitLab.state().ex.p02.hints); await s2.evaluate(() => { const S = window.RabbitLab.state(); S.activity.push({ t: Date.now(), type: 'x' }); }); await s2.click('#eb-hint').catch(() => {}); await wait(s2, 2500);
  log('5 student help cleared:', await s2.evaluate(() => window.RabbitLab.state().help === null), '| prof helpbar:', await pr.locator('.helpbar').count());
  // 6. renommer, points, hors concours
  await pr.evaluate(() => refresh()); await wait(pr, 800);
  const sid1 = await s1.evaluate(() => window.RabbitLab.state().sid);
  await pr.evaluate(sid => openDrawer(sid), sid1); await wait(pr, 400);
  await pr.fill('#m-name', 'Amina El Idrissi'); await pr.click('#m-ren'); await wait(pr, 800); log('6 rename msg:', await pr.locator('#m-msg').innerText());
  await pr.fill('#m-adj', '+20'); await pr.click('#m-adjb'); await wait(pr, 800); log('6 adjust msg:', await pr.locator('#m-msg').innerText());
  await pr.screenshot({ path: '/tmp/drawer-manage.png' });
  await s1.evaluate(() => { const S = window.RabbitLab.state(); S.activity.push({ t: Date.now(), type: 'x' }); }); await s1.click('[data-help]'); await s1.click('[data-help]'); await wait(s1, 2500);
  log('6 student name now:', await s1.evaluate(() => window.RabbitLab.state().name));
  await pr.click('#m-exc'); await wait(pr, 800);
  log('6 excluded -> ranked names:', await pr.evaluate(() => ranked().map(nm).join(', ')));
  await pr.click('#m-exc'); await wait(pr, 800);
  log('6 included -> ranked:', await pr.evaluate(() => ranked().map(s => nm(s) + ' ' + score(s)).join(', ')));
  // 7. supprimer le doublon
  const sidDup = await dup.evaluate(() => window.RabbitLab.state().sid);
  await pr.evaluate(sid => openDrawer(sid), sidDup); await wait(pr, 300); await pr.click('#m-del'); await wait(pr, 1000);
  await dup.evaluate(() => { const S = window.RabbitLab.state(); S.activity.push({ t: Date.now(), type: 'x' }); }); await dup.click('[data-help]'); await wait(dup, 2000); await pr.evaluate(() => refresh()); await wait(pr, 800);
  log('7 students after delete (dup synced again):', await pr.evaluate(() => data.map(nm).join(', ')));
  // 8. terminer, réponses refusées, rouvrir
  await pr.click('#s-stop'); await wait(pr, 1500); log('8 ended, podium:', await pr.locator('#podium .col[data-sid]').count());
  await wait(s2, 6000); log('8 student2 end gate:', await s2.locator('#rl-gate h2').innerText().catch(() => 'NONE'));
  await s2.evaluate(() => { const S = window.RabbitLab.state(); S.ex.p03.status = 'done'; S.ex.p03.doneAt = Date.now(); }); await s2.evaluate(() => window.RabbitLab.state()); 
  await wait(s2, 11000); await s2.evaluate(() => { location.hash = '#/about'; }); await wait(s2, 2500); await pr.evaluate(() => refresh()); await wait(pr, 800);
  log('8 score s2 frozen (should stay 100):', await pr.evaluate(() => { const s = data.find(x => nm(x) === 'Youssef Bennani'); return s && score(s); }));
  await pr.fill('#s-add', '3:00'); await pr.click('#s-addb'); await wait(pr, 1500); log('8 reopened chrono:', await pr.locator('#chrono').innerText());
  await wait(s2, 6000); log('8 student2 gate after reopen:', await s2.locator('#rl-gate').count());
  await pr.screenshot({ path: '/tmp/prof-session2.png', clip: { x: 0, y: 0, width: 1440, height: 260 } });
  log('errors', errs);
  await b.close();
})();
