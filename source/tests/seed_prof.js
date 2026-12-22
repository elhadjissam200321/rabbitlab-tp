// Remplit le serveur local avec des étudiants fictifs puis capture /prof.
const { chromium } = require('playwright');
const ids = ['p01','p02','p03','p04','p05','p06','b1','b2','b3'];
const names = ['Amina El Idrissi','Youssef Bennani','Sara Alaoui','Omar Tazi','Nada Cherkaoui','Hamza Berrada','Salma Fassi','Mehdi Lahlou', 'Issam Elhadj-rmq26'];
(async () => {
  const now = Date.now();
  for (let i = 0; i < names.length; i++) {
    const done = i === 8 ? 9 : Math.max(0, 9 - i - (i % 3)), parts = {};
    ids.forEach((id, k) => { parts[id] = k < done ? { s: 'done', a: 1 + (k % 2), f: (i + k) % 3 === 0 ? 1 : 0, h: k === 2 && i % 2 ? 1 : 0, d: now - (9 - k) * 60000 - i * 30000 } : k === done ? { s: 'progress', a: i % 4, f: i % 4 } : { s: 'todo' }; });
    const body = { sid: 'seed-student-' + i, name: names[i], started: now - 25 * 60000, now, current: ids[Math.min(done, 8)], page: '#/edit/' + ids[Math.min(done, 8)], visible: i !== 6, mandatoryDone: Math.min(done, 6), mandatoryTotal: 6, errors: i, score: 0, help: i === 3 || i === 5 ? { t: now - (i * 40000), part: ids[done] } : null, parts,
      activity: [{ t: now - i * 20000, type: 'validée', part: ids[Math.max(0, done - 1)], detail: '5/5 tests réussis' }] };
    await fetch('http://127.0.0.1:8787/api/track', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  }
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); const er = []; p.on('pageerror', e => er.push(e.message));
  await p.goto('http://127.0.0.1:8787/prof'); await p.waitForTimeout(500);
  await p.screenshot({ path: '/tmp/prof-login.png' });
  await p.fill('#k', 'test-key-123'); await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
  await p.screenshot({ path: '/tmp/prof-full.png', fullPage: true });
  await p.waitForTimeout(1500); await p.screenshot({ path: '/tmp/prof-full.png', fullPage: true }); await p.click('#det summary'); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/prof-det.png', fullPage: true }); await p.click('tr[data-sid]'); await p.waitForTimeout(600); await p.screenshot({ path: '/tmp/prof-drawer.png' });
  const m = await b.newPage({ viewport: { width: 390, height: 844 } }); await m.goto('http://127.0.0.1:8787/prof'); await m.waitForTimeout(300); await m.fill('#k', 'test-key-123'); await m.keyboard.press('Enter'); await m.waitForTimeout(1500); await m.screenshot({ path: '/tmp/prof-mobile.png', fullPage: true });
  console.log('errors', er); await b.close();
})();
