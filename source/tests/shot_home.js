const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errs=[];
  for (const [w,h,tag] of [[1440,860,'pc'],[1280,720,'laptop'],[390,844,'phone']]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    p.on('pageerror', e => errs.push(tag+': '+e.message));
    await p.goto('file:///home/claude/rabbitlab/dist/RabbitLab-TP.html');
    await p.evaluate(() => { const S = window.RabbitLab.state(); S.name='Issam Elhadj'; S.started=Date.now()-600000; for (const id of ['p01','p02','p03']) { S.ex[id].status='done'; S.ex[id].doneAt=Date.now(); } });
    await p.evaluate(() => { location.hash = '#/about'; }); await p.waitForTimeout(150);
    await p.evaluate(() => { location.hash = '#/'; }); await p.waitForTimeout(400);
    for (const o of await p.$$('.overlay')) await o.evaluate(n=>n.remove());
    await p.screenshot({ path: `/tmp/home-${tag}.png`, fullPage: tag==='phone' });
    console.log(tag, 'scroll', await p.evaluate(() => document.documentElement.scrollHeight - innerHeight));
    if (tag==='pc') { await p.evaluate(() => { location.hash = '#/edit/p04'; }); await p.waitForTimeout(300); await p.evaluate(() => { location.hash = '#/edit/p01'; }); await p.waitForTimeout(300); await p.click('#eb-test'); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/quiz-pc.png' }); await p.click('[data-help]'); await p.waitForTimeout(200); await p.screenshot({ path: '/tmp/quiz-help.png', clip:{x:0,y:0,width:1440,height:120} }); }
  }
  console.log('errors', errs);
  await b.close();
})();
