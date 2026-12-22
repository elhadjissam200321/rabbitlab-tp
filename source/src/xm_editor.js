/* ---------------- Exercism-style editor chrome (markup from exercism.org, AGPL-3.0) */
const svgURI = (inner, vb, extra) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb || '0 0 24 24'}" fill="none" stroke="#130B43" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"${extra || ''}>${inner}</svg>`);
const IC = {
  back: svgURI('<path d="M23.25 12H.75M11.25 1.5.75 12l10.5 10.5"/>'),
  overview: svgURI('<rect x="1" y="1" width="9" height="12" rx="1.5"/><rect x="14" y="1" width="9" height="6" rx="1.5"/><rect x="1" y="17" width="9" height="6" rx="1.5"/><rect x="14" y="11" width="9" height="12" rx="1.5"/>'),
  exercises: svgURI('<path d="M5 7v10M19 7v10M2 9v6M22 9v6M5 12h14"/>'),
  info: svgURI('<circle cx="12" cy="12" r="11"/><path d="M12 17v-6M12 7.5v.5"/>'),
  practice: svgURI('<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="5"/><path d="m12 12 9-9M18 3h3v3"/>', null, ' stroke="#fff"'),
  students: svgURI('<circle cx="8" cy="7" r="4"/><path d="M1 22a7 7 0 0 1 14 0M16 3a4 4 0 0 1 0 8M19 15a6 6 0 0 1 4 7"/>'),
  chevR: svgURI('<path d="m6 1.5 10.5 10.5L6 22.5"/>'),
  chevD: svgURI('<path d="M1.5 6 12 16.5 22.5 6"/>'),
  arrowR: svgURI('<path d="M.75 12h22.5M12.75 22.5 23.25 12 12.75 1.5"/>', null, ' stroke="#2E57E8"'),
  check: svgURI('<circle cx="12" cy="12" r="11" fill="#59D2AE" stroke="none"/><path d="m16.5 8-5.6 8-2.9-3.4" stroke="#130B43"/>'),
  passed: svgURI('<circle cx="12" cy="12" r="11" stroke="#43B593"/><path d="m16.5 8-5.6 8-2.9-3.4" stroke="#43B593"/>'),
  failed: svgURI('<circle cx="12" cy="12" r="11" stroke="#EB5757"/><path d="m8 8 8 8M16 8l-8 8" stroke="#EB5757"/>'),
  instructions: svgURI('<rect x="3" y="2" width="18" height="21" rx="2"/><path d="M7 7h10M7 11h10M7 15h6"/>'),
  tests: svgURI('<path d="M8 2v6L3 20a2 2 0 0 0 2 3h14a2 2 0 0 0 2-3L16 8V2M6 2h12M6.5 14h11"/>'),
  results: svgURI('<rect x="2" y="2" width="20" height="20" rx="2"/><path d="m6 12 4 4 8-8"/>'),
  broker: svgURI('<path d="M2 7h15M13 3l4 4-4 4M22 17H7M11 13l-4 4 4 4"/>'),
  help: svgURI('<circle cx="12" cy="12" r="11"/><path d="M9 9a3 3 0 1 1 4 2.8c-.6.3-1 .9-1 1.6V15M12 18.5v.5"/>'),
  run: svgURI('<circle cx="12" cy="12" r="11"/><path d="M9.5 8v8l6.5-4z"/>'),
  enter: svgURI('<path d="M21 4v8a3 3 0 0 1-3 3H4M8 11l-4 4 4 4"/>'),
  play: svgURI('<path d="M7 4v16l13-8z"/>'),
  reset: svgURI('<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/>'),
  restore: svgURI('<path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  more: svgURI('<circle cx="4" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="20" cy="12" r="1.5"/>'),
  balloons: svgURI('<ellipse cx="22" cy="20" rx="12" ry="14" fill="#FF6B6B" stroke="#130B43"/><ellipse cx="40" cy="22" rx="11" ry="13" fill="#59D2AE" stroke="#130B43"/><ellipse cx="31" cy="30" rx="10" ry="12" fill="#FAE54E" stroke="#130B43"/><path d="M22 34c0 8 4 12 9 18M40 35c0 7-4 11-9 17M31 42v10"/>', '0 0 62 62'),
  search: svgURI('<circle cx="10" cy="10" r="8.5"/><path d="m16.5 16.5 6.5 6.5"/>'),
  lock: svgURI('<rect x="4" y="10" width="16" height="12" rx="2"/><path d="M7.5 10V7a4.5 4.5 0 0 1 9 0v3"/>'),
  download: svgURI('<path d="M12 2v14M6 10l6 6 6-6M3 21h18"/>')
};
const img = (src, cls, alt) => `<img alt="${esc(alt || '')}" class="c-icon${cls ? ' ' + cls : ''}" src="${src}">`;
const exIconURI = (ex) => { const L = LESSONS[ex.id] || {}; return svgURI(`<circle cx="24" cy="24" r="24" fill="${L.color || '#eef0f6'}" stroke="none"/><g stroke="#3d2f9e" stroke-width="2.4" transform="translate(4.8 4.8) scale(.8)">${ICON_PATHS[L.icon] || ''}</g>`, '0 0 48 48'); };
const TRACK_URI = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M32 3 57 17.5v29L32 61 7 46.5v-29z" fill="#fff" stroke="#e5532d" stroke-width="3"/><path d="M21 44V20h7v9h8v-9h7v24h-7v-8h-8v8z" fill="#ff6600"/></svg>');
const WORDMARK_URI = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 32"><path d="M15 2 28 9.5v15L15 32 2 24.5v-15z" fill="#fff" stroke="#130B43" stroke-width="2.4"/><path d="M10 23V11h3.5v4.5h3V11H20v12h-3.5v-4h-3v4z" fill="#ff6600"/><text x="36" y="23" font-family="Poppins,sans-serif" font-weight="700" font-size="19" fill="#130B43">RabbitLab</text></svg>');
const FACE_URI = TRACK_URI;
const trophyURI = (t, on) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">${trophySVG(t, on).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</svg>`);
const avatarURI = (ini) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8B7EE8"/><stop offset="1" stop-color="#604FCD"/></linearGradient></defs><rect width="40" height="40" fill="url(#g)"/><text x="20" y="25" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="600" font-size="14" fill="#fff">${esc(ini)}</text></svg>`);
const ED_CLASS = { completed: '--completed', in_progress: '--started', available: '--available', locked: '--locked' };
const TAG_CLASS = { completed: '--completed', in_progress: '--in-progress', available: '--available', locked: '--locked' };

function renderTabs() {
  const ex = cur(); const t = $('#tabs'); if (!t) return;
  t.innerHTML = `<button class="c-tab selected" role="tab" aria-selected="true" tabindex="0">${esc(ex.file === 'Projet complet' ? 'src/main/java/tp/orders/OrderSystem.java' : 'src/main/java/tp/orders/' + ex.file)}</button>`;
}
function renderEdbar() {
  const ex = cur(), st = stOf(ex), bar = $('#edbar'); if (!bar) return;
  const passed = st.results && st.results.every(x => x.ok);
  const runs = ex.runs.map(r => `<button type="button" class="btn-enhanced btn-s rl-run" data-run="${r.id}" title="Exécuter dans le broker simulé">${img(IC.play)}<span>${esc(r.label)}</span></button>`).join('');
  bar.innerHTML = `<button type="button" class="btn-enhanced btn-s !ms-0 me-auto ask-chatgpt-btn" id="eb-hint">${img(IC.help, '', '')}<span>Bloqué ? Obtenir de l'aide</span></button>
    ${runs}
    <div class="run-tests-btn"><button type="button" class="btn-enhanced btn-s" id="eb-test" aria-keyshortcuts="Control+Enter">${img(IC.run)}<span>Lancer les tests</span><span class="c-shortcut-keys kb-shortcut" aria-hidden="true"><span class="--modifier">Ctrl</span>${img(IC.enter)}</span></button></div>
    <div class="submit-btn"><button type="button" class="btn-primary btn-s" id="eb-submit"${passed ? '' : ' disabled'}><span>Soumettre</span></button></div>`;
  for (const b of $$('[data-run]', bar)) b.onclick = () => doRun(b.dataset.run);
  $('#eb-test').onclick = doTests;
  $('#eb-submit').onclick = () => { if (!(st.results && st.results.every(x => x.ok))) return; st.submitted = Date.now(); save(); toast(`Partie ${ex.num} soumise.`); go('#/ex/' + ex.id); };
  $('#eb-hint').onclick = () => { showHint(); setPanel('instr'); setTimeout(() => { const h = $('#hintbox'); if (h) h.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 30); };
}
function setPanel(k) {
  view.panel = k;
  for (const t of $$('#ptabs .c-tab')) { const on = t.dataset.p === k; t.classList.toggle('selected', on); t.setAttribute('aria-selected', on); }
  for (const p of $$('#pview .--tab-panel')) p.style.display = p.id === 'p-' + k ? '' : 'none';
}
function renderPanel() {
  const ex = cur(), st = stOf(ex), L = LESSONS[ex.id] || {};
  if (!$('#ptabs')) return;
  const r = st.results;
  $('#ptabs').innerHTML = [['instr', 'Instructions', IC.instructions], ['tests', 'Tests', IC.tests], ['results', 'Résultats', IC.results], ['broker', 'Broker', IC.broker]]
    .map(([k, l, i]) => `<button class="c-tab" role="tab" data-p="${k}" aria-selected="false">${img(i)}<span data-text="${l}">${l}</span>${k === 'results' && r ? `<span class="count">${r.filter(x => x.ok).length}/${r.length}</span>` : k === 'broker' && live[ex.id] ? `<span class="count">${live[ex.id].b.events.length}</span>` : ''}</button>`).join('');
  for (const t of $$('#ptabs .c-tab')) t.onclick = () => setPanel(t.dataset.p);
  $('#p-instr').innerHTML = `<section class="instructions-pane"><div class="c-textual-content --base">
    <h2>Introduction</h2>${(L.lesson || []).map(p => `<p>${esc(p)}</p>`).join('')}
    <p class="rl rl-rappel"><strong>Rappel :</strong> ${esc(RAPPEL[ex.id] || '')}</p>
    <div class="instructions"><h2>Instructions</h2><div class="content">
      <p>${esc(ex.brief)}</p>${ex.scenarioText ? `<p>${esc(ex.scenarioText)}</p>` : ''}
      ${ex.logs ? `<h3>Journal de production</h3><pre class="rl"><code>${ex.logs.map(l => esc(l)).join('\n')}</code></pre>` : ''}
      <h3>Tâches</h3><ol>${ex.goals.map(g => `<li>${esc(g)}</li>`).join('')}</ol>
      <h3>Aide-mémoire : API Java RabbitMQ</h3>${API.map(([t, c]) => `<h4>${t}</h4><pre class="rl"><code>${c.split('\n').map(hl).join('\n')}</code></pre>`).join('')}
      <h3 id="hintbox-h">Bloqué ?</h3><div id="hintbox"></div>
    </div></div></div></section>`;
  const testLines = [`// verifier("Partie ${ex.num}") : votre code est relancé dans un broker simulé neuf`, '']
    .concat(...ex.goals.map((g, i) => [`@Test // ${i + 1}`, `void tache${i + 1}() {`, `    // ${g}`, '}', '']));
  $('#p-tests').innerHTML = `<div class="tests c-code-pane"><pre><code class="rl"><ul>${testLines.map((l, i) => `<li><div class="idx">${i + 1}</div><div class="loc">${hl(l) || ' '}</div></li>`).join('')}</ul></code></pre></div>`;
  $('#p-results').innerHTML = `<section class="results"><div id="tout"></div></section>`;
  $('#p-broker').innerHTML = `<div class="rl rl-broker"><div class="obox">
      <div class="ohead"><span class="otitle">Topologie</span><span id="topo-tag" class="chip"></span><span class="spacer"></span>
        <span class="kernel" id="kernel" title="Le broker et Java sont simulés dans le navigateur : aucun réseau."><span class="kdot"></span><span id="kstate">Broker simulé · prêt</span></span>
        <div class="replay"><button class="btn small" id="rp-play" title="Rejouer l'animation">▶</button><span class="clock" id="rp-clock">t = 0,0 s</span>
        <input type="range" class="scrub" id="rp-scrub" min="0" max="0" value="0" aria-label="Position dans l'exécution">
        <select id="rp-speed" aria-label="Vitesse"><option value="0.5">×0,5</option><option value="1">×1</option><option value="2">×2</option><option value="4">×4</option></select>
        <button class="btn small" id="rp-skip" title="Aller à la fin">⏭</button></div></div>
      <div id="topo"></div>
      <div class="ofoot"><div class="legend"><span><i style="background:var(--orange)"></i>Ready</span><span><i style="border:1.5px solid var(--yellow)"></i>Unacked</span><span><i style="background:#9db6e3"></i>publication</span><span><i style="background:#e0965f"></i>dead-letter</span></div><div class="conns" id="conns"></div></div>
    </div><div class="obox logs-box"><div class="ltabs" id="btabs"></div><div id="out"></div></div></div>`;
  $('#rp-speed').value = String(replayState.speed);
  $('#rp-play').onclick = () => { if (replayState.s) replay(replayState.s, replayState.from, true); };
  $('#rp-skip').onclick = () => { replayState.skip = true; };
  $('#rp-speed').onchange = (e) => { replayState.speed = +e.target.value; };
  $('#rp-scrub').oninput = (e) => { replayState.token++; replayState.playing = false; showAt(+e.target.value); };
  renderHints(); renderBottom(); renderTests(); renderTopo();
  setPanel(view.panel || 'instr');
  renderEdbar();
}
function renderHints() {
  const ex = cur(), st = stOf(ex), box = $('#hintbox'); if (!box) return;
  box.innerHTML = ex.hints.map((h, i) => i < st.hints
    ? `<details class="c-details rl-hint" open><summary><strong>Indice ${i + 1}</strong></summary><p>${esc(h)}</p></details>`
    : i === st.hints ? `<p><button type="button" class="btn-secondary btn-s" id="hint-more">Afficher l'indice ${i + 1}</button></p>` : '').join('');
  if ($('#hint-more')) $('#hint-more').onclick = showHint;
}
function renderTests() {
  const ex = cur(), st = stOf(ex), box = $('#tout'); if (!box) return;
  const r = st.results;
  if (!r) { box.innerHTML = `<div class="c-test-run"><div class="rl rl-empty">${img(IC.run)}<p>Cliquez sur <strong>Lancer les tests</strong> (Ctrl+Entrée). Votre code est relancé dans un broker simulé neuf, puis son comportement est vérifié.</p></div></div>`; return; }
  const ok = r.filter(x => x.ok), ko = r.filter(x => !x.ok && !x.skip), sk = r.filter(x => !x.ok && x.skip), all = r.every(x => x.ok);
  const item = (t) => { const i = r.indexOf(t) + 1, cls = t.ok ? 'pass' : t.skip ? 'error' : 'fail';
    return `<details class="c-details c-test-summary ${cls}"${!t.ok && t === (ko[0] || sk[0]) ? ' open' : ''}><summary class="--summary"><div class="--summary-inner"><div class="--status"><div class="--dot"></div><span>${t.ok ? 'Réussi' : t.skip ? 'Non exécuté' : 'Échec'}</span></div><div class="--summary-details"><div class="--summary-idx">Test ${i}</div><div class="--summary-name">${esc(t.name)}</div></div>${img(IC.chevR, '--closed-icon')}${img(IC.chevD, '--open-icon')}</div></summary>
      <div class="--explanation"><div class="--info"><h3>${t.ok ? 'Résultat' : 'Ce qui a été observé'}</h3><pre>${esc(t.msg || 'Comportement conforme.')}</pre></div></div></details>`; };
  const group = (list, label, icon, open) => list.length ? `<details class="tests-group c-details"${open ? ' open' : ''}><summary class="tests-group-summary"><div class="--summary-inner">${img(icon, 'indicator')}${label}${img(IC.chevR, '--closed-icon')}${img(IC.chevD, '--open-icon')}</div></summary>${list.map(item).join('')}</details>` : '';
  box.innerHTML = `<div class="c-test-run">
    <div class="progress ${all ? 'passed' : 'failed'}"><div class="bar" style="width:${Math.round(100 * ok.length / r.length)}%"></div></div>
    <div class="summary-status ${all ? 'passed' : 'failed'}" role="status"><span class="--dot"></span>${all ? 'Tous les tests sont réussis' : `${ko.length + sk.length} test${ko.length + sk.length > 1 ? 's' : ''} en échec`}</div>
    ${all ? `<div class="success-box"><img alt="" class="c-icon" src="${IC.balloons}"><div class="content"><h3>Bravo ! Vous avez résolu l'exercice.</h3><p>Vous pouvez encore améliorer votre code ou, si c'est terminé, soumettre la partie pour l'intégrer au projet et passer à la suite.</p><div class="submit-btn"><button type="button" class="btn-primary btn-s" id="v-submit"><span>Soumettre</span></button></div></div></div>`
      : `<p class="rl rl-attempt">${ok.length}/${r.length} tests réussis · tentative n° ${st.attempts}. Lisez le premier échec, exécutez votre code pour observer le broker, corrigez, puis relancez les tests.</p>`}
    <div class="tests-grouped-by-status">
      ${group(ko, `${ko.length} test${ko.length > 1 ? 's' : ''} en échec`, IC.failed, true)}
      ${group(sk, `${sk.length} test${sk.length > 1 ? 's' : ''} non exécuté${sk.length > 1 ? 's' : ''}`, IC.failed, !ko.length)}
      ${group(ok, `${ok.length} test${ok.length > 1 ? 's' : ''} réussi${ok.length > 1 ? 's' : ''}`, IC.passed, all)}
    </div></div>`;
  if ($('#v-submit')) $('#v-submit').onclick = () => $('#eb-submit').click();
}
function renderVerdict() { renderTests(); }
