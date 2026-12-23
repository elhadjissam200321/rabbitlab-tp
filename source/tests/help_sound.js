const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const pr = await b.newPage({ viewport: { width: 1440, height: 900 } }); pr.on('pageerror', e => errs.push('prof: ' + e.message)); pr.on('dialog', d => d.accept());
  await pr.goto('http://127.0.0.1:8787/prof'); await pr.fill('#k', 'test-key-123'); await pr.keyboard.press('Enter'); await pr.waitForTimeout(2000);
  await pr.evaluate(() => { window.__n = 0; const o = window.chime; window.chime = () => { window.__n++; o(); }; });
  console.log('button:', await pr.locator('#b-snd').innerText());
  const st = await b.newPage({ viewport: { width: 390, height: 844 } }); st.on('pageerror', e => errs.push('st: ' + e.message));
  await st.goto('http://127.0.0.1:8787/?track=1'); await st.fill('#w-name', 'Yassine Test'); await st.click('#w-go'); await st.waitForTimeout(6000);
  console.log('chimes before help:', await pr.evaluate(() => window.__n));
  await pr.fill('#s-dur', '10:00'); await pr.click('#s-start'); await pr.waitForTimeout(1500); console.log('chrono', await pr.locator('#chrono').innerText().catch(e=>'none'), await pr.locator('#s-dur-e').innerText().catch(()=>'')); await st.waitForTimeout(6000);
  await st.waitForTimeout(4000); console.log('gate:', await st.locator('#rl-gate').count()); await st.locator('[data-help]:visible').first().click();
  await pr.waitForTimeout(8000);
  console.log('chimes after help:', await pr.evaluate(() => window.__n), '| helpbar:', await pr.locator('.helpbar').count());
  await pr.waitForTimeout(6000); console.log('no repeat:', await pr.evaluate(() => window.__n));
  await pr.click('#b-snd'); console.log('toggle:', await pr.locator('#b-snd').innerText());
  console.log('errors', errs); await b.close();
})();
