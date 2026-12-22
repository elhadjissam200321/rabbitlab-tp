// End-to-end check in headless Chrome, offline, through the real UI.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const FILE = 'file://' + path.resolve(__dirname, '../dist/RabbitLab-TP.html');
const SHOT = process.env.SHOTS || '/tmp/shots';
fs.mkdirSync(SHOT, { recursive: true });
const sol06 = (c) => c.replace('// TODO 2: confirm the message', 'channel.basicAck(deliveryTag, false);').replace('// TODO 3: refuse the message without putting it back in the queue', 'channel.basicReject(deliveryTag, false);').replace('"payment.queue", true,', '"payment.queue", false,');
const sol11 = (c) => c.replace('"order.create");', '"order.created");').replace('channel.basicConsume("inventory.queue", true,', 'channel.basicConsume("inventory.queue", false,').split('"orders.exchange", "order.created", null,').join('"orders.exchange", "order.created", MessageProperties.PERSISTENT_TEXT_PLAIN,').split('"orders.exchange", "order.cancelled", null,').join('"orders.exchange", "order.cancelled", MessageProperties.PERSISTENT_TEXT_PLAIN,');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 920 }, acceptDownloads: true, offline: true });
  const blocked = [];
  await ctx.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : (blocked.push(r.request().url()), r.abort()));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const nav = async (id) => { await page.evaluate(i => { location.hash = '#/edit/' + i; }, id); await page.waitForTimeout(250); };
  await page.goto(FILE);
  await page.screenshot({ path: SHOT + '/00-welcome.png' });
  await page.fill('#w-name', 'Issam Elhadj');
  await page.click('#w-go');
  await page.screenshot({ path: SHOT + '/00b-track.png' });
  await nav('p01');
  const log = (...a) => console.log(...a);
  const verdict = async () => (await page.locator('#tout').textContent()).replace(/\s+/g, ' ').trim();
  const test = async () => { await page.click('#eb-test'); await page.waitForTimeout(150); return verdict(); };
  const fill = async (id, v) => { const el = page.locator(`[data-b="${id}"]`).first(); if (await el.evaluate(e => e.tagName) === 'SELECT') await el.selectOption(v); else await el.fill(v); };
  const run = async (id) => { await page.click(id ? `[data-run="${id}"]` : '#edbar [data-run]'); await page.waitForTimeout(300); };
  const expectOK = async (name) => { const v = await test(); if (!/Tous les tests sont réussis/i.test(v)) { log('FAIL', name, v); process.exitCode = 1; } else log('OK  ', name); };

  // question parts: answers come from the exercise definitions
  require('../src/sim.js'); require('../src/exercises.js');
  const QX = Object.fromEntries(globalThis.RL.EXERCISES.map(e => [e.id, e]));
  const answerQuiz = async (id, wrongFirst) => {
    for (const q of QX[id].questions) {
      const ks = Array.isArray(q.answer) ? q.answer : [q.answer];
      for (const k of ks) await page.click(`.qcard[data-q="${q.id}"] input[value="${k}"]`);
    }
    if (wrongFirst) { const q = QX[id].questions[0]; await page.click(`.qcard[data-q="${q.id}"] input[value="${(q.answer + 1) % q.options.length}"]`); log(id + ' one wrong:', (await test()).slice(0, 60)); await page.click(`.qcard[data-q="${q.id}"] input[value="${q.answer}"]`); }
  };

  // ---- 01 (niveau 1, questions)
  await page.screenshot({ path: SHOT + '/01-start.png' });
  log('p01 initial:', (await test()).slice(0, 60));
  await answerQuiz('p01', true);
  await page.screenshot({ path: SHOT + '/02-p01-quiz.png' });
  await expectOK('p01');
  await page.screenshot({ path: SHOT + '/03-p01-ok.png' });
  log('p02 locked before p01? (checked by order)');

  // ---- 02, 03 (questions)
  await nav('p02'); await answerQuiz('p02'); await expectOK('p02');
  await nav('p03'); await answerQuiz('p03'); await page.screenshot({ path: SHOT + '/04-p03-quiz.png' }); await expectOK('p03');

  // ---- 04 (choices in code)
  await nav('p04');
  for (const [k, v] of Object.entries({ gb: 'getBody', cs: 'ISO_8859_1', bc: 'basicConsume', q: 'payment.queue' })) await fill(k, v);
  log('p04 latin1:', (await test()).slice(0, 60));
  await fill('cs', 'UTF_8');
  await run('producer'); await run('producer'); await run('consumer'); await page.waitForTimeout(2500);
  await page.screenshot({ path: SHOT + '/05-p04.png' });
  await expectOK('p04');

  // ---- 05 builder
  await nav('p05');
  const setF = async (f, v) => { const el = page.locator(`[data-f="${f}"]`); const tag = await el.evaluate(e => e.tagName + (e.type || '')); if (tag.startsWith('SELECT')) await el.selectOption(v); else if (tag === 'INPUTcheckbox') await el.setChecked(v); else { await el.fill(v); await el.dispatchEvent('change'); } };
  await page.click('[data-add="ex"]'); await setF('ex.0.name', 'orders.exchange'); await setF('ex.0.type', 'direct');
  await page.click('[data-add="q"]'); await setF('q.1.name', 'inventory.queue');
  await page.click('[data-add="q"]'); await setF('q.2.name', 'notification.queue');
  const binds = [['payment.queue', 'order.created'], ['inventory.queue', 'order.created'], ['inventory.queue', 'order.cancelled'], ['notification.queue', 'order.*']];
  for (let i = 0; i < binds.length; i++) { await page.click('[data-add="b"]'); await setF(`b.${i}.ex`, 'orders.exchange'); await setF(`b.${i}.q`, binds[i][0]); await setF(`b.${i}.key`, binds[i][1]); }
  await setF('target', 'orders.exchange');
  await setF('cons.PaymentConsumer', 'payment.queue'); await setF('cons.InventoryConsumer', 'inventory.queue'); await setF('cons.NotificationConsumer', 'notification.queue');
  await page.screenshot({ path: SHOT + '/06-p05-draft.png' });
  log('p05 direct:', (await test()).slice(0, 60));
  await setF('ex.0.type', 'topic');
  await run(); await page.waitForTimeout(1200);
  await page.screenshot({ path: SHOT + '/07-p05-anim.png' });
  await page.click('#rp-skip'); await page.waitForTimeout(300);
  await page.screenshot({ path: SHOT + '/08-p05-run.png' });
  await expectOK('p05');

  // ---- 05+ (questions)
  await nav('p05b'); await answerQuiz('p05b'); await expectOK('p05b');

  // ---- 06 editor
  await nav('p06');
  log('p06 initial:', (await test()).slice(0, 60));
  const code06 = await page.inputValue('#ta');
  await page.fill('#ta', sol06(code06).replace('channel.basicReject(deliveryTag, false);', 'channel.basicRejct(deliveryTag, false);'));
  await run(); await page.screenshot({ path: SHOT + '/09-p06-error.png' });
  log('p06 err highlighted:', await page.locator('.el.err').count());
  await page.fill('#ta', sol06(code06)); await run(); await page.waitForTimeout(1500);
  await page.screenshot({ path: SHOT + '/10-p06-run.png' });
  await expectOK('p06');

  // ---- 07 .. 10
  await nav('p07'); await fill('exd', 'true'); await fill('qd', 'true'); await fill('pr', 'MessageProperties.PERSISTENT_TEXT_PLAIN'); await run(); await run('restart'); await expectOK('p07');
  await nav('p08'); await fill('qm', 'basicQos'); await fill('n', '1'); await run(); await page.waitForTimeout(1800); await page.screenshot({ path: SHOT + '/13-p08.png' }); await expectOK('p08');
  await nav('p09');
  for (const id of ['c1', 'c2', 'c3', 'c4']) await page.click(`[data-blk="${id}"] [data-in]`);
  await page.screenshot({ path: SHOT + '/14-p09.png' }); await expectOK('p09');
  await nav('p10');
  for (const [k, v] of Object.entries({ a1: 'x-dead-letter-exchange', a2: 'x-dead-letter-routing-key', a3: 'payment.retry', a4: 'x-message-ttl', a5: '5000', a6: '', a7: 'payment.queue', a8: '3' })) await fill(k, v);
  await run(); await page.click('#rp-skip'); await page.waitForTimeout(300); await page.screenshot({ path: SHOT + '/15-p10.png' }); await expectOK('p10');

  // ---- 11 (boss)
  await nav('p11');
  await run(); await page.click('#rp-skip'); await page.waitForTimeout(300);
  await page.screenshot({ path: SHOT + '/11-p11-bug.png' });
  const code11 = await page.inputValue('#ta');
  await page.fill('#ta', sol11(code11)); await run('maint'); await page.click('#rp-skip'); await page.waitForTimeout(300);
  await expectOK('p11');
  await page.click('#ptabs [data-p="broker"]'); await page.click('[data-b="messages"]'); await page.screenshot({ path: SHOT + '/12-p11-ok.png' });
  log('score:', await page.evaluate(() => { const S = window.RabbitLab.state(); return JSON.stringify(Object.fromEntries(Object.entries(S.ex).map(([k, v]) => [k, [v.status, v.attempts, v.fails, v.hints]]))); }));

  // ---- deliverables
  await page.click('#eb-submit'); await page.waitForTimeout(300); await page.screenshot({ path: SHOT + '/15b-expage.png', fullPage: true });
  await page.evaluate(() => { location.hash = '#/'; }); await page.waitForTimeout(300); await page.screenshot({ path: SHOT + '/15c-overview.png', fullPage: true });
  await page.evaluate(() => { location.hash = '#/practice'; }); await page.waitForTimeout(300); await page.screenshot({ path: SHOT + '/15d-practice.png' });
  await page.evaluate(() => { location.hash = '#/about'; }); await page.waitForTimeout(300); await page.screenshot({ path: SHOT + '/15e-about.png' });
  await page.evaluate(() => { location.hash = '#/'; }); await page.waitForTimeout(300); await page.click('a.rl-node[data-deliv]'); await page.waitForTimeout(200);
  await page.screenshot({ path: SHOT + '/16-deliverables.png' });
  const [dz] = await Promise.all([page.waitForEvent('download'), page.click('#d-zip')]); await dz.saveAs('/tmp/gen/ui.zip');
  const [dr] = await Promise.all([page.waitForEvent('download'), page.click('#d-report')]); await dr.saveAs('/tmp/gen/report.html');
  await page.click('.flist li[data-arch]'); await page.screenshot({ path: SHOT + '/17-arch.png' });
  // persistence
  await page.reload(); await page.waitForTimeout(300);
  log('after reload, mandatory:', await page.locator('.rl-stat').first().innerText() + ' ' + await page.locator('.rl-node.locked').count() + ' locked nodes', '| welcome shown:', await page.locator('#w-name').count());
  const rp = await browser.newPage(); await rp.goto('file:///tmp/gen/report.html'); await rp.screenshot({ path: SHOT + '/18-report.png', fullPage: false }); await rp.close();
  log('blocked requests:', blocked.length, blocked.slice(0, 3));
  log('page errors:', errors.length ? errors : 'none');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
