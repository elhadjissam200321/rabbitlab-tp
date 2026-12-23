/* RabbitLab — user interface (IDE layout, workspaces, animated topology, deliverables). */
(function () {
'use strict';
const RL = window.RL, EX = RL.EXERCISES;
const $ = (sel, el) => (el || document).querySelector(sel);
const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = (label) => { const m = /#\d+/.exec(label || ''); return m ? m[0] : (label || ''); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const fmtT = (ms) => (ms / 1000).toFixed(1).replace('.', ',') + ' s';
const MANDATORY = EX.filter(e => e.mandatory).map(e => e.id);
const LEVELS = { 1: 'Découverte', 2: 'Compréhension', 3: 'Pratique', 4: 'Expert' };
const LEVEL_FMT = { 1: 'questions', 2: 'questions et choix', 3: 'code à compléter', 4: 'code complet' };
const pointsOf = (ex) => ex.points ? ex.points : ex.id === 'p11' ? 300 : ({ 1: 50, 2: 100, 3: 150, 4: 200 })[ex.level] || 100;
function partScore(ex) { const st = stOf(ex); if (st.status !== 'done') return 0; return Math.round(pointsOf(ex) * Math.max(0.3, 1 - 0.1 * (st.fails || 0) - 0.15 * (st.hints || 0))); }
function totalScore() { return EX.reduce((a, e) => a + partScore(e), 0); }
const MAX_SCORE = EX.reduce((a, e) => a + pointsOf(e), 0);
const levelTag = (ex) => `Niveau ${ex.level} · ${LEVELS[ex.level]}`;
const STORE = 'rabbitlab-tp-v3';

/* ================================================================ state */
function initState(ex) {
  const st = { status: 'todo', answers: {}, attempts: 0, hints: 0, results: null, controls: {}, runs: 0, failed: false };
  if (ex.blanks) for (const [k, b] of Object.entries(ex.blanks)) st.answers[k] = b.init !== undefined ? b.init : '';
  if (ex.kind === 'order') { st.order = (ex.initialOrder || []).slice(); st.pool = (ex.initialPool || []).slice(); }
  if (ex.kind === 'editor') st.code = ex.initialCode;
  if (ex.kind === 'builder') st.model = ex.initialModel();
  if (ex.controls) for (const c of ex.controls) st.controls[c.id] = c.value;
  return st;
}
let S = null;
function load() {
  try { const raw = localStorage.getItem(STORE); if (raw) S = JSON.parse(raw); } catch (e) { S = null; }
  if (!S || S.v !== 1) S = { v: 1, name: '', started: 0, current: 'p01', ex: {}, openFiles: [] };
  for (const ex of EX) if (!S.ex[ex.id]) S.ex[ex.id] = initState(ex);
}
let saveT = 0;
function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { /* storage unavailable: progress kept in memory */ } }, 250); }
const cur = () => EX.find(e => e.id === S.current) || EX[0];
const stOf = (ex) => S.ex[ex.id];
const live = {};                // exercise id -> manual Session (broker the student plays with)
let view = { tab: 'ex', file: null, bottom: 'console', errLine: null, hintOpen: false };
const doneSet = () => new Set(EX.filter(e => stOf(e).status === 'done').map(e => e.id));
function projectData() {
  const p = {};
  for (const ex of EX) { const st = stOf(ex); if (st.status === 'done' && st.snapshot) Object.assign(p, st.snapshot); }
  return p;
}
const projectFiles = () => RL.projectFiles(projectData(), doneSet());
function touch(ex) { const st = stOf(ex); if (st.status === 'todo') { st.status = 'progress'; renderParts(); const f = $('#p-instr .flow'); if (f) f.outerHTML = flowHTML(ex, st); } save(); }

/* ================================================================ syntax highlighting */
const KW = new Set(['import', 'new', 'try', 'catch', 'finally', 'if', 'else', 'return', 'throw', 'throws', 'true', 'false', 'null', 'int', 'long', 'byte', 'boolean', 'void', 'public', 'private', 'static', 'final', 'class', 'package', 'var', 'this']);
function hl(line) {
  // Private-use characters (U+E000..) stand for blanks and pass through untouched.
  if (/^\s*(\/\*|\*)/.test(line)) return `<span class="cm">${esc(line)}</span>`;
  let out = '', i = 0;
  const re = /(\/\/.*$)|("(?:[^"\\]|\\.)*"?)|(\b\d+L?\b)|([A-Za-z_]\w*)/g; let m;
  while ((m = re.exec(line))) {
    out += esc(line.slice(i, m.index)); i = re.lastIndex;
    if (m[1]) out += `<span class="cm">${esc(m[1])}</span>`;
    else if (m[2]) out += `<span class="s">${esc(m[2])}</span>`;
    else if (m[3]) out += `<span class="nu">${m[3]}</span>`;
    else {
      const w = m[4], next = line.slice(re.lastIndex).match(/^\s*\(/);
      if (KW.has(w)) out += `<span class="k">${w}</span>`;
      else if (next) out += `<span class="m">${w}</span>`;
      else if (/^[A-Z]/.test(w)) out += `<span class="t">${w}</span>`;
      else out += w;
    }
  }
  return out + esc(line.slice(i));
}
function blankHTML(ex, id) {
  const b = ex.blanks[id];
  if (b.sel) return `<select class="blank" data-b="${id}" aria-label="${esc(b.ph)}"><option value="">${esc(b.ph)} ▾</option>${b.sel.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}</select>`;
  return `<input class="blank" data-b="${id}" spellcheck="false" autocomplete="off" placeholder="${esc(b.ph)}" aria-label="${esc(b.ph)}" style="width:calc(${b.w || 10}ch + 10px)">`;
}
function lineHTML(ex, raw) {
  const ids = []; const txt = raw.replace(/\[\[(\w+)\]\]/g, (m, id) => { ids.push(id); return String.fromCharCode(0xE000 + ids.length - 1); });
  return hl(txt).replace(/[\uE000-\uE0FF]/g, ch => blankHTML(ex, ids[ch.charCodeAt(0) - 0xE000]));
}
function bindBlanks(root, ex) {
  const st = stOf(ex);
  for (const el of $$('.blank', root)) {
    const id = el.dataset.b; el.value = st.answers[id] || '';
    const size = () => { el.classList.toggle('filled', !!el.value); if (el.tagName === 'SELECT') el.style.width = `calc(${(el.value || ex.blanks[id].ph + ' ▾').length}ch + 26px)`; };
    size();
    const on = () => { st.answers[id] = el.value; size(); clearErr(); touch(ex); };
    el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', on);
  }
}

/* ================================================================ layout skeleton */
const LOGO = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><rect x="1" y="1" width="18" height="18" rx="4" fill="#ff6a13"/><path d="M5 15V5h3v4h4V5h3v10h-3v-3H8v3z" fill="#fff"/></svg>';
function primaryRun() { if (view.tab !== 'ex') { view.tab = 'ex'; renderCenter(); } const ex = cur(); const p = (ex.runs || []).find(r => r.primary) || ex.runs[0]; if (p) doRun(p.id); }
function setKernel(busy) { const k = $('#kernel'); if (!k) return; k.classList.toggle('busy', !!busy); $('#kstate').textContent = busy ? 'Broker simulé · exécution…' : 'Broker simulé · prêt'; }
function resetBroker() { delete live[cur().id]; replayState.s = null; outBuf = []; evBuf = []; errBuf = []; renderPanel(); toast('Broker simulé redémarré à vide pour cette partie.'); }
function restoreCode() {
  const ex = cur(), st = stOf(ex);
  if (!confirm('Remettre le code de départ de cette partie ? Vos modifications seront perdues.')) return;
  const fresh = initState(ex); Object.assign(st, { answers: fresh.answers, order: fresh.order, pool: fresh.pool, code: fresh.code, model: fresh.model, controls: fresh.controls, restartTested: false, published: false });
  view.errLine = null; view.tab = 'ex'; save(); renderCenter();
}
function showHint() { const st = stOf(cur()); if (st.hints < Math.min(3, (cur().hints || []).length)) { st.hints++; track('indice', cur().id, 'Indice ' + st.hints); } view.hintOpen = true; save(); renderHints(); }
function dragGutter(el, onMove, axis) {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('drag');
    let last = axis === 'x' ? e.clientX : e.clientY;
    const mv = (ev) => { const p = axis === 'x' ? ev.clientX : ev.clientY; onMove(p - last); last = p; };
    const up = () => { el.classList.remove('drag'); el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up);
  });
}
function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }

/* ================================================================ left panel */
const FILES = [
  { path: 'pom.xml', depth: 0 },
  { dir: 'src/main/java/tp/orders', depth: 0 },
  { path: 'src/main/java/tp/orders/RabbitConfig.java', name: 'RabbitConfig.java', depth: 1 },
  { path: 'src/main/java/tp/orders/Producer.java', name: 'Producer.java', depth: 1 },
  { path: 'src/main/java/tp/orders/Consumer.java', name: 'Consumer.java', depth: 1 },
  { path: 'docker-compose.yml', depth: 0 },
  { path: 'README.md', depth: 0 }
];
function renderLeft() {
  const left = $('#left');
  left.innerHTML = `
  <div class="sect"><h3><span>Projet</span><span title="Fichiers générés à partir des parties validées">orders-rabbitmq</span></h3>
    <ul class="tree">${FILES.map(f => f.dir
      ? `<li style="padding-left:${12 + f.depth * 14}px"><span class="ic">▾</span>${esc(f.dir)}</li>`
      : `<li class="file${view.tab === 'file' && view.file === f.path ? ' active' : ''}" data-f="${esc(f.path)}" style="padding-left:${12 + f.depth * 14}px"><span class="ic">${f.path.endsWith('.java') ? '◆' : '·'}</span>${esc(f.name || f.path)}</li>`).join('')}</ul></div>
  <div class="sect" style="flex:1"><h3><span>Exercices</span></h3><ul class="parts" id="parts"></ul></div>
  <div class="progress-box"><small>Parcours obligatoire</small><div class="bar"><i id="pbar"></i></div><small id="ptext"></small></div>`;
  for (const li of $$('li.file', left)) li.onclick = () => openFile(li.dataset.f);
  renderParts();
}
function renderParts() {
  const ul = $('#parts'); if (!ul) return;
  const item = (ex) => `<li class="part${S.current === ex.id && view.tab === 'ex' ? ' active' : ''}" data-id="${ex.id}" title="${esc(ex.title)}"><span class="st ${stOf(ex).status}"></span><span class="num">${ex.num}</span><span>${esc(ex.title)}</span><span class="min">${ex.minutes} min</span></li>`;
  const mand = EX.filter(e => e.mandatory), opt = EX.filter(e => !e.mandatory);
  ul.innerHTML = `<li class="grp"><span>Obligatoire</span><span>${mand.reduce((a, e) => a + e.minutes, 0)} min</span></li>${mand.map(item).join('')}<li class="grp"><span>Extensions</span><span>facultatif</span></li>${opt.map(item).join('')}`;
  for (const li of $$('li.part', ul)) li.onclick = () => selectEx(li.dataset.id);
  const n = MANDATORY.filter(id => S.ex[id].status === 'done').length;
  $('#pbar').style.width = (100 * n / MANDATORY.length) + '%';
  $('#ptext').textContent = `${n} / ${MANDATORY.length} parties validées` + (n === MANDATORY.length ? ' — livrables prêts' : '');
  const dots = $('#dots'); if (dots) dots.innerHTML = EX.map(e => `<button class="dot2 ${stOf(e).status}${e.id === S.current ? ' cur' : ''}${e.mandatory ? '' : ' opt'}" data-go="${e.id}" title="Partie ${e.num} · ${esc(e.title)}" aria-label="Partie ${e.num}"></button>`).join('') + `<span class="dtext">${n}/${MANDATORY.length}</span>`;
  if (dots) for (const d of $$('[data-go]', dots)) d.onclick = () => selectEx(d.dataset.go);
}

/* ================================================================ center: tabs */
function selectEx(id) { go('#/ex/' + id); }
function openFile(path) { $('#app').classList.remove('nav-open'); if (!S.openFiles.includes(path)) S.openFiles.push(path); view.tab = 'file'; view.file = path; save(); renderCenter(); }
function renderCenter() {
  if (!$('#view')) return;
  renderTabs(); renderCrumb();
  const v = $('#view'); v.scrollTop = 0;
  if (view.tab === 'file') {
    const f = projectFiles().find(x => x.path === view.file);
    const d = doneSet();
    v.innerHTML = `<div class="preview-head"><code>${esc(view.file)}</code><span class="chip">lecture seule</span><span class="chip" title="Généré à partir des parties validées">${d.size}/${EX.length} parties intégrées</span><span class="spacer"></span><button class="btn small" id="dl1">Télécharger</button></div>
      <div class="preview"><div class="code">${(f ? f.text : '').replace(/\n$/, '').split('\n').map((l, i) => `<div class="row"><span class="n">${i + 1}</span><span class="c">${/\.(java)$/.test(view.file) ? hl(l) : esc(l)}</span></div>`).join('')}</div></div>`;
    $('#dl1').onclick = () => download(view.file.split('/').pop(), f.text, 'text/plain');
    renderEdbar();
    return;
  }
  renderExercise();
}

/* ================================================================ exercise view */
const FLOW = [['read', 'LIRE'], ['arrange', 'ORDONNER'], ['complete', 'COMPLÉTER'], ['config', 'CONFIGURER'], ['run', 'EXÉCUTER'], ['observe', 'OBSERVER'], ['debug', 'CORRIGER'], ['validate', 'VALIDER']];
function flowHTML(ex, st) {
  if (ex.kind === 'quiz') { const k = st.status === 'done' ? null : st.failed ? 'debug' : 'complete'; return `<div class="flow" aria-label="Démarche">${[['read', 'LIRE'], ['complete', 'RÉPONDRE'], ['debug', 'CORRIGER'], ['validate', 'VALIDER']].map(([kk, l]) => `<span class="${kk === k ? 'cur' : st.status === 'done' || kk === 'read' ? 'ok' : 'on'}">${l}</span>`).join('')}</div>`; }
  const applies = { read: true, arrange: ex.kind === 'order', complete: ex.kind !== 'builder', config: ex.kind === 'builder' || !!ex.controls || ['p02', 'p07'].includes(ex.id), run: true, observe: true, debug: true, validate: true };
  const done = { read: true, arrange: st.status !== 'todo', complete: st.status !== 'todo', config: st.status !== 'todo', run: st.runs > 0, observe: st.runs > 0, debug: st.status === 'done', validate: st.status === 'done' };
  let current = st.status === 'done' ? null : st.failed ? 'debug' : st.runs > 0 ? 'validate' : st.status === 'todo' ? FLOW.find(([k]) => k !== 'read' && applies[k])[0] : 'run';
  return `<div class="flow" aria-label="Démarche">${FLOW.map(([k, l]) => `<span class="${!applies[k] ? 'na' : k === current ? 'cur' : done[k] ? 'ok' : 'on'}">${l}</span>`).join('')}</div>`;
}
const RAPPEL = {
  p01: "Le client Java parle AMQP au broker à travers une Connection (une connexion TCP). Le travail se fait dans un Channel : une connexion logique légère ouverte à l'intérieur de la Connection.",
  p02: "Une queue garde les messages jusqu'à leur consommation. durable : elle survit au redémarrage du broker. exclusive : réservée à la connexion qui l'a créée. autoDelete : supprimée quand son dernier consumer se désabonne.",
  p03: "Le Producer publie toujours sur un exchange, jamais directement dans une queue. L'exchange par défaut (nom \"\") route vers la queue dont le nom est égal à la routing key. Le corps d'un message est un tableau d'octets.",
  p04: "Le consumer s'abonne à une queue et le broker lui pousse les messages. Ceux publiés avant l'abonnement attendent dans la queue, à l'état Ready.",
  p05: "Un binding relie un exchange à une queue avec une binding key. Pour un exchange topic, les clés sont des mots séparés par des points : * remplace exactement un mot, # zéro ou plusieurs mots.",
  p05b: "direct : clé identique. fanout : toutes les queues liées, la clé est ignorée. topic : motifs avec * et #. headers : comparaison des en-têtes, x-match = all (tous) ou any (au moins un).",
  p06: "Avec autoAck=false, un message livré reste Unacked jusqu'au basicAck. basicNack ou basicReject avec requeue=false le retire de la file. Si le consumer meurt avant l'ACK, le broker relivre le message (redelivered=true).",
  p07: "Pour survivre à un redémarrage du broker, il faut trois choses : un exchange durable, une queue durable et un message persistant (deliveryMode 2).",
  p08: "Plusieurs consumers sur une même queue se partagent les messages à tour de rôle. basicQos(n) limite à n les messages non acquittés par consumer : le plus rapide en reçoit davantage.",
  p09: "Avec les publisher confirms, le broker confirme au Producer qu'il a pris le message en charge. Ce n'est pas l'ACK d'un consumer : il ne dit rien du traitement.",
  p10: "Un message rejeté (requeue=false) ou expiré (TTL) part vers l'exchange indiqué par x-dead-letter-exchange. Une queue d'attente avec TTL qui renvoie vers la queue d'origine donne un retry différé ; l'en-tête x-death compte les tentatives.",
  p11: "Méthode : lire les logs, observer le broker (routage, messages Unacked, channels fermés), corriger une cause à la fois, puis relancer."
};
const API = [
  ['Connexion', 'ConnectionFactory factory = new ConnectionFactory();\nfactory.setHost("localhost");\nConnection connection = factory.newConnection();\nChannel channel = connection.createChannel();'],
  ['Topologie', 'channel.exchangeDeclare(nom, BuiltinExchangeType.TOPIC, durable);\nchannel.queueDeclare(nom, durable, exclusive, autoDelete, arguments);\nchannel.queueBind(queue, exchange, bindingKey);'],
  ['Publier', 'channel.basicPublish(exchange, routingKey, props, body);\n"texte".getBytes(StandardCharsets.UTF_8)\nMessageProperties.PERSISTENT_TEXT_PLAIN'],
  ['Consommer', 'channel.basicQos(prefetchCount);\nchannel.basicConsume(queue, autoAck, deliverCallback, consumerTag -> { });\nnew String(delivery.getBody(), StandardCharsets.UTF_8)\ndelivery.getEnvelope().getDeliveryTag()'],
  ['Acquitter', 'channel.basicAck(deliveryTag, multiple);\nchannel.basicNack(deliveryTag, multiple, requeue);\nchannel.basicReject(deliveryTag, requeue);'],
  ['Confirms', 'channel.confirmSelect();\nchannel.waitForConfirmsOrDie(timeoutMs);']
];
function renderExercise() {
  const ex = cur(), st = stOf(ex), v = $('#view');
  let ws = '';
  if (ex.kind === 'quiz') ws = quizHTML(ex, st);
  else if (ex.kind === 'order') ws = orderHTML(ex, st);
  else if (ex.kind === 'blanks') ws = blanksHTML(ex, st);
  else if (ex.kind === 'editor') ws = editorHTML(ex, st);
  else ws = builderHTML(ex, st);
  const ctl = ex.controls ? `<div class="ctls"><h4>Configuration du scénario</h4>${ex.controls.map(c => c.type === 'select'
    ? `<label class="ctl">${esc(c.label)} <select data-ctl="${c.id}">${c.options.map(([v2, l]) => `<option value="${v2}">${esc(l)}</option>`).join('')}</select></label>`
    : `<label class="ctl">${esc(c.label)} <input type="number" data-ctl="${c.id}" min="${c.min}" max="${c.max}" step="100"></label>`).join('')}</div>` : '';
  v.innerHTML = `<div class="edwrap"><div class="ws">${ws}</div>${ex.note ? `<div class="note">${esc(ex.note)}</div>` : ''}${ctl}</div>`;
  bindWorkspace(ex, st);
  for (const el of $$('[data-ctl]', v)) {
    el.value = st.controls[el.dataset.ctl];
    el.addEventListener('change', () => { let x = el.value; if (el.type === 'number') x = String(Math.max(+el.min, Math.min(+el.max, +x || +el.min))); el.value = x; st.controls[el.dataset.ctl] = x; touch(ex); });
  }
  renderEdbar();
}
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
const RMQ_PATH = 'M23.035 9.601h-7.677a.956.956 0 01-.962-.962V.962a.956.956 0 00-.962-.956H10.56a.956.956 0 00-.962.956V8.64a.956.956 0 01-.962.962H5.762a.956.956 0 01-.961-.962V.962A.956.956 0 003.839 0H.959a.956.956 0 00-.956.962v22.076A.956.956 0 00.965 24h22.07a.956.956 0 00.962-.962V10.58a.956.956 0 00-.962-.98zm-3.86 8.152a1.437 1.437 0 01-1.437 1.443h-1.924a1.437 1.437 0 01-1.436-1.443v-1.917a1.437 1.437 0 011.436-1.443h1.924a1.437 1.437 0 011.437 1.443z';
const LOGO_URI = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#FF6600" d="${RMQ_PATH}"/></svg>`);
const trophyURI = (t, on) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">${trophySVG(t, on).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</svg>`);
const avatarURI = (ini) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8B7EE8"/><stop offset="1" stop-color="#604FCD"/></linearGradient></defs><rect width="40" height="40" fill="url(#g)"/><text x="20" y="25" text-anchor="middle" font-family="Poppins,sans-serif" font-weight="600" font-size="14" fill="#fff">${esc(ini)}</text></svg>`);
const ED_CLASS = { completed: '--completed', in_progress: '--started', available: '--available', locked: '--locked' };
const TAG_CLASS = { completed: '--completed', in_progress: '--in-progress', available: '--available', locked: '--locked' };

function renderTabs() {
  const ex = cur(); const t = $('#tabs'); if (!t) return;
  t.innerHTML = `<button class="c-tab selected" role="tab" aria-selected="true" tabindex="0">${esc(ex.kind === 'quiz' ? `Questions · Partie ${ex.num}` : ex.file === 'Projet complet' ? 'src/main/java/tp/orders/OrderSystem.java' : 'src/main/java/tp/orders/' + ex.file)}</button>`;
}
function renderEdbar() {
  const ex = cur(), st = stOf(ex), bar = $('#edbar'); if (!bar) return;
  const passed = st.results && st.results.every(x => x.ok);
  const runs = ex.runs.map(r => `<button type="button" class="btn-enhanced btn-s rl-run" data-run="${r.id}" title="Exécuter dans le broker simulé">${img(IC.play)}<span>${esc(r.label)}</span></button>`).join('');
  bar.innerHTML = `<button type="button" class="btn-enhanced btn-s !ms-0 me-auto ask-chatgpt-btn" id="eb-hint">${img(IC.help, '', '')}<span>${ex.kind === 'quiz' ? 'Indice' : 'Bloqué ? Obtenir un indice'}</span></button>
    ${runs}
    <div class="run-tests-btn"><button type="button" class="btn-enhanced btn-s" id="eb-test" aria-keyshortcuts="Control+Enter">${img(IC.run)}<span>${ex.kind === 'quiz' ? 'Valider mes réponses' : 'Lancer les tests'}</span><span class="c-shortcut-keys kb-shortcut" aria-hidden="true"><span class="--modifier">Ctrl</span>${img(IC.enter)}</span></button></div>
    <div class="submit-btn"><button type="button" class="btn-primary btn-s" id="eb-submit"${passed ? '' : ' disabled'}><span>Soumettre</span></button></div>`;
  for (const b of $$('[data-run]', bar)) b.onclick = () => doRun(b.dataset.run);
  $('#eb-test').onclick = doTests;
  $('#eb-submit').onclick = () => { if (!(st.results && st.results.every(x => x.ok))) return; st.submitted = Date.now(); track('soumise', ex.id, 'Partie soumise'); save(); toast(`Partie ${ex.num} soumise.`); go('#/ex/' + ex.id); };
  $('#eb-hint').onclick = () => { showHint(); if (ex.kind === 'quiz') { const h = $('#view #hintbox'); if (h) h.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; } setPanel('instr'); setTimeout(() => { const h = $('#hintbox'); if (h) h.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 30); };
}
function revealPanel() { if (innerWidth <= 900) { const t = $('#ptabs'); if (t) t.scrollIntoView({ block: 'start', behavior: 'smooth' }); } }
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
  const n = (ex.hints || []).length, used = Math.min(st.hints || 0, n);
  const bulb = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const lock = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
  box.innerHTML = `<div class="rl-hints"><div class="rl-hints-head"><span>${used}/${n} indice${n > 1 ? 's' : ''} utilisé${used > 1 ? 's' : ''}</span><span class="cost">−15 % des points par indice</span></div>`
    + ex.hints.map((h, i) => i < used
      ? `<div class="rl-hcard open"><span class="ic">${bulb}</span><div><b>Indice ${i + 1}</b><p>${esc(h)}</p></div></div>`
      : i === used ? `<button type="button" class="rl-hcard next" id="hint-more"><span class="ic">${bulb}</span><div><b>Afficher l’indice ${i + 1}</b><p>Coûte 15 % des points de cette partie.</p></div><span class="go">Voir</span></button>`
      : `<div class="rl-hcard locked"><span class="ic">${lock}</span><div><b>Indice ${i + 1}</b><p>Disponible après l’indice ${i}.</p></div></div>`).join('') + '</div>';
  if ($('#hint-more')) $('#hint-more').onclick = showHint;
}
function renderTests() {
  const ex = cur(), st = stOf(ex), box = $('#tout'); if (!box) return;
  const r = st.results;
  if (!r) { box.innerHTML = `<div class="c-test-run"><div class="rl rl-empty">${img(IC.run)}<p>${ex.kind === 'quiz' ? 'Répondez aux questions puis cliquez sur <strong>Lancer les tests</strong> (Ctrl+Entrée).' : 'Cliquez sur <strong>Lancer les tests</strong> (Ctrl+Entrée). Votre code est relancé dans un broker simulé neuf, puis son comportement est vérifié.'}</p></div></div>`; return; }
  const ok = r.filter(x => x.ok), ko = r.filter(x => !x.ok && !x.skip), sk = r.filter(x => !x.ok && x.skip), all = r.every(x => x.ok);
  const item = (t) => { const i = r.indexOf(t) + 1, cls = t.ok ? 'pass' : t.skip ? 'error' : 'fail';
    return `<details class="c-details c-test-summary ${cls}"${!t.ok && t === (ko[0] || sk[0]) ? ' open' : ''}><summary class="--summary"><div class="--summary-inner"><div class="--status"><div class="--dot"></div><span>${t.ok ? 'Réussi' : t.skip ? 'Non exécuté' : 'Échec'}</span></div><div class="--summary-details"><div class="--summary-idx">Test ${i}</div><div class="--summary-name">${esc(t.name)}</div></div>${img(IC.chevR, '--closed-icon')}${img(IC.chevD, '--open-icon')}</div></summary>
      <div class="--explanation"><div class="--info"><h3>${t.ok ? 'Résultat' : 'Ce qui a été observé'}</h3><pre>${esc(t.msg || 'Comportement conforme.')}</pre></div></div></details>`; };
  const group = (list, label, icon, open) => list.length ? `<details class="tests-group c-details"${open ? ' open' : ''}><summary class="tests-group-summary"><div class="--summary-inner">${img(icon, 'indicator')}${label}${img(IC.chevR, '--closed-icon')}${img(IC.chevD, '--open-icon')}</div></summary>${list.map(item).join('')}</details>` : '';
  box.innerHTML = `<div class="c-test-run">
    <div class="progress ${all ? 'passed' : 'failed'}"><div class="bar" style="width:${Math.round(100 * ok.length / r.length)}%"></div></div>
    <div class="summary-status ${all ? 'passed' : 'failed'}" role="status"><span class="--dot"></span>${all ? 'Tous les tests sont réussis' : `${ko.length + sk.length} test${ko.length + sk.length > 1 ? 's' : ''} en échec`}</div>
    ${all ? `<div class="success-box"><img alt="" class="c-icon" src="${IC.balloons}"><div class="content"><h3>Bravo ! Vous avez résolu l'exercice.</h3><p>Vous pouvez encore améliorer votre code ou, si c'est terminé, soumettre la partie pour l'intégrer au projet et passer à la suite.</p><div class="submit-btn"><button type="button" class="btn-primary btn-s" id="v-submit"><span>Soumettre</span></button></div></div></div>`
      : `<p class="rl rl-attempt">${ok.length}/${r.length} tests réussis · tentative n° ${st.attempts}. ${ex.kind === 'quiz' ? 'Les questions en rouge sont à revoir : relisez la piste, changez votre réponse, puis relancez les tests.' : 'Lisez le premier échec, exécutez votre code pour observer le broker, corrigez, puis relancez les tests.'}</p>`}
    <div class="tests-grouped-by-status">
      ${group(ko, `${ko.length} test${ko.length > 1 ? 's' : ''} en échec`, IC.failed, true)}
      ${group(sk, `${sk.length} test${sk.length > 1 ? 's' : ''} non exécuté${sk.length > 1 ? 's' : ''}`, IC.failed, !ko.length)}
      ${group(ok, `${ok.length} test${ok.length > 1 ? 's' : ''} réussi${ok.length > 1 ? 's' : ''}`, IC.passed, all)}
    </div></div>`;
  if ($('#v-submit')) $('#v-submit').onclick = () => $('#eb-submit').click();
}
function renderVerdict() { renderTests(); }


/* ---------------- blanks */
function quizHTML(ex, st) {
  const res = st.results || [];
  return `<div class="quiz"><div class="quiz-head"><b>Partie ${ex.num} · ${esc(ex.title)}</b> · ${ex.questions.length} questions · ${pointsOf(ex)} points</div><p class="quiz-brief">${esc(ex.brief)}</p>${quizVerdict(ex, st)}${ex.questions.map((q, i) => {
    const r = res[i], a = st.answers[q.id];
    const cls = r ? (r.ok ? 'ok' : 'ko') : '';
    const opts = q.options.map((o, k) => { const on = q.type === 'multi' ? Array.isArray(a) && a.includes(k) : a !== undefined && a !== '' && Number(a) === k;
      return `<label class="qopt${on ? ' on' : ''}"><input type="${q.type === 'multi' ? 'checkbox' : 'radio'}" name="${esc(q.id)}" value="${k}"${on ? ' checked' : ''}${st.status === 'done' ? ' disabled' : ''}><span>${esc(o)}</span></label>`; }).join('');
    return `<div class="qcard ${cls}" data-q="${esc(q.id)}"><div class="qnum">${i + 1}</div><div class="qbody"><p class="qp">${esc(q.prompt)}${q.type === 'multi' ? ' <em>(plusieurs réponses)</em>' : ''}</p>
      ${q.code ? `<pre class="qcode"><code>${q.code.split('\n').map(hl).join('\n')}</code></pre>` : ''}<div class="qopts">${opts}</div>
      ${r ? `<p class="qfb">${r.ok ? '✓ ' + esc(q.why) : '✗ ' + esc(r.msg)}</p>` : ''}</div></div>`;
  }).join('')}<p class="quiz-foot">Répondez à toutes les questions puis cliquez sur « Valider mes réponses ». Chaque validation ratée et chaque indice retirent des points.</p><h3 class="quiz-hint-h">Besoin d’un indice ?</h3><div id="hintbox"></div></div>`;
}
function quizVerdict(ex, st) {
  const r = st.results; if (!r) return '';
  const ok = r.filter(x => x.ok).length, all = ok === r.length;
  const idx = EX.indexOf(ex), nx = EX[idx + 1];
  return all ? `<div class="quiz-verdict ok"><b>Bravo ! ${ok}/${r.length} bonnes réponses.</b>${nx ? `<a class="rl-btn" href="#/edit/${nx.id}">Partie suivante : ${esc(nx.title)} →</a>` : ''}</div>`
    : `<div class="quiz-verdict ko"><b>${ok}/${r.length} bonnes réponses.</b> Corrigez les questions en rouge, puis validez à nouveau.</div>`;
}
function bindQuiz(ex, st) {
  for (const inp of $$('.qcard input', $('#view'))) inp.addEventListener('change', () => {
    const q = ex.questions.find(x => x.id === inp.name); if (!q) return;
    if (q.type === 'multi') st.answers[q.id] = $$(`.qcard[data-q="${q.id}"] input:checked`, $('#view')).map(x => +x.value);
    else st.answers[q.id] = +inp.value;
    for (const l of $$(`.qcard[data-q="${q.id}"] .qopt`, $('#view'))) l.classList.toggle('on', l.querySelector('input').checked);
    touch(ex);
  });
}
function blanksHTML(ex, st) {
  const rows = []; let n = 0, ctxRun = [];
  const flush = () => {
    if (!ctxRun.length) return;
    const first = n - ctxRun.length + 1;
    const label = ctxRun.length >= 3 ? `▸ ${ctxRun.length} lignes de code fourni` : null;
    if (label) rows.push(`<div class="fold" data-fold>${label}</div><div class="folded" hidden>${ctxRun.map((l, i) => row(first + i, hl(l), 'ctx')).join('')}</div>`);
    else rows.push(ctxRun.map((l, i) => row(first + i, hl(l), 'ctx')).join(''));
    ctxRun = [];
  };
  ex.template.forEach((raw) => {
    n++;
    if (raw.startsWith('~')) { ctxRun.push(raw.slice(1)); return; }
    flush(); rows.push(row(n, lineHTML(ex, raw), raw.trim() === '' ? 'blank-line' : '', n));
  });
  flush();
  return `<h4>${esc(ex.file)}</h4><div class="code" id="codebox">${rows.join('')}</div>`;
}
const row = (n, html, cls, ln) => `<div class="row ${cls || ''}" data-ln="${ln || n}"><span class="n">${n}</span><span class="c">${html}</span></div>`;

/* ---------------- ordering */
function orderHTML(ex, st) {
  let n = 0; const rows = [];
  const pre = ex.prefix || [];
  const ctxCount = pre.filter(l => l.startsWith('~')).length;
  if (ctxCount >= 3) rows.push(`<div class="fold" data-fold>▸ ${ctxCount} lignes de code fourni</div><div class="folded" hidden>`);
  pre.forEach((raw, i) => { n++; const ctx = raw.startsWith('~'); rows.push(row(n, lineHTML(ex, ctx ? raw.slice(1) : raw), ctx ? 'ctx' : '', 'p' + i)); if (ctxCount >= 3 && i === ctxCount - 1) rows.push('</div>'); });
  rows.push(`<div class="zone" data-zone="order">${st.order.length ? st.order.map(id => { n++; return blockHTML(ex, id, n, 'order'); }).join('') : '<div class="empty">Glissez ici les instructions, dans l\'ordre d\'exécution.</div>'}</div>`);
  (ex.suffix || []).forEach((raw, i) => { n++; rows.push(row(n, lineHTML(ex, raw.replace(/^~/, '')), raw.startsWith('~') ? 'ctx' : '', 's' + i)); });
  let pool = '';
  if (ex.pool) pool = `<h4 style="margin-top:12px">Instructions disponibles</h4><div class="code zone pool-zone" data-zone="pool">${st.pool.length ? st.pool.map(id => blockHTML(ex, id, '', 'pool')).join('') : '<div class="empty">Toutes les instructions sont placées.</div>'}</div>`;
  return `<h4>${esc(ex.file)} <span style="text-transform:none;letter-spacing:0;font-weight:400;color:var(--dim)">— glissez avec ⋮⋮ ou utilisez ↑ ↓</span></h4><div class="code" id="codebox">${rows.join('')}</div>${pool}`;
}
function blockHTML(ex, id, n, zone) {
  const b = ex.blocks.find(x => x.id === id);
  const tools = zone === 'order'
    ? `<button data-mv="-1" title="Monter" aria-label="Monter">↑</button><button data-mv="1" title="Descendre" aria-label="Descendre">↓</button>${ex.pool ? '<button data-out title="Retirer du code">retirer</button>' : ''}`
    : '<button data-in title="Ajouter à la fin du code">insérer</button>';
  return `<div class="row blk" data-blk="${id}" data-zone="${zone}" data-ln="b-${id}"><span class="n">${n}</span><span class="handle" draggable="true" title="Glisser">⋮⋮</span><span class="c">${lineHTML(ex, b.code)}</span><span class="tools">${tools}</span></div>`;
}
function bindOrder(ex, st) {
  const v = $('#view');
  const rerender = () => { clearErr(); touch(ex); const y = $('#view').scrollTop; renderExercise(); $('#view').scrollTop = y; };
  for (const blk of $$('.blk', v)) {
    const id = blk.dataset.blk;
    for (const b of $$('[data-mv]', blk)) b.onclick = () => { const i = st.order.indexOf(id), j = i + +b.dataset.mv; if (j < 0 || j >= st.order.length) return; st.order.splice(i, 1); st.order.splice(j, 0, id); rerender(); };
    const out = $('[data-out]', blk); if (out) out.onclick = () => { st.order = st.order.filter(x => x !== id); st.pool.push(id); rerender(); };
    const inn = $('[data-in]', blk); if (inn) inn.onclick = () => { st.pool = st.pool.filter(x => x !== id); st.order.push(id); rerender(); };
    const h = $('.handle', blk);
    h.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setDragImage(blk, 20, 11); } catch (_) { } setTimeout(() => blk.classList.add('dragging'), 0); });
    h.addEventListener('dragend', () => { blk.classList.remove('dragging'); $$('.drop-mark').forEach(m => m.remove()); $$('.zone.over').forEach(z => z.classList.remove('over')); });
  }
  for (const zone of $$('.zone', v)) {
    const idxAt = (y) => { const rows = $$('.blk:not(.dragging)', zone); let i = 0; for (const r of rows) { const bb = r.getBoundingClientRect(); if (y > bb.top + bb.height / 2) i++; } return i; };
    zone.addEventListener('dragover', (e) => {
      e.preventDefault(); e.dataTransfer.dropEffect = 'move'; zone.classList.add('over');
      $$('.drop-mark').forEach(m => m.remove());
      const rows = $$('.blk:not(.dragging)', zone), i = idxAt(e.clientY), mark = document.createElement('div'); mark.className = 'drop-mark';
      if (rows[i]) zone.insertBefore(mark, rows[i]); else zone.appendChild(mark);
    });
    zone.addEventListener('dragleave', (e) => { if (!zone.contains(e.relatedTarget)) { zone.classList.remove('over'); $$('.drop-mark', zone).forEach(m => m.remove()); } });
    zone.addEventListener('drop', (e) => {
      e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (!ex.blocks.some(b => b.id === id)) return;
      const target = zone.dataset.zone; const visible = $$('.blk:not(.dragging)', zone).map(r => r.dataset.blk); const i = idxAt(e.clientY);
      const before = visible[i];
      st.order = st.order.filter(x => x !== id); st.pool = st.pool.filter(x => x !== id);
      const arr = target === 'order' ? st.order : st.pool;
      const at = before ? arr.indexOf(before) : arr.length; arr.splice(at < 0 ? arr.length : at, 0, id);
      rerender();
    });
  }
}

/* ---------------- editor */
function editorHTML(ex, st) {
  const pre = ex.prelude || [];
  return `<h4>${esc(ex.file)} <span style="text-transform:none;letter-spacing:0;font-weight:400;color:var(--dim)">— éditeur avec analyseur Java contrôlé</span></h4>
    <div class="code" style="border-bottom-left-radius:0;border-bottom-right-radius:0;border-bottom:0;padding-bottom:2px"><div class="fold" data-fold>▸ ${esc(ex.context || pre.length + ' lignes de contexte')}</div><div class="folded" hidden>${pre.map((l, i) => row(i + 1, hl(l), 'ctx')).join('')}</div></div>
    <div class="editor" id="editor" style="border-top-left-radius:0;border-top-right-radius:0"><div class="gut" id="gut"></div><div class="area" id="area"><pre id="hl" aria-hidden="true"></pre><textarea id="ta" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Code Java"></textarea></div></div>
    <div class="note">L'éditeur n'exécute pas une vraie JVM : il analyse un sous-ensemble de Java (déclarations, lambdas, try/catch, if/else, appels de l'API RabbitMQ du TP) et signale ce qu'il ne sait pas simuler. Bouton « ? » en haut de l'éditeur pour le détail.</div>`;
}
function bindEditor(ex, st) {
  const ta = $('#ta'), pre = $('#hl'), gut = $('#gut'), area = $('#area');
  const off = (ex.prelude || []).length;
  const paint = () => {
    const lines = ta.value.split('\n'); const el = view.errLine != null ? view.errLine - off : -1;
    pre.innerHTML = lines.map((l, i) => `<span class="el${i + 1 === el ? ' err' : ''}">${hl(l) || ' '}</span>`).join('\n') + '\n';
    gut.innerHTML = lines.map((_, i) => `<div class="${i + 1 === el ? 'err' : ''}">${off + i + 1}</div>`).join('');
    ta.style.height = 'auto'; ta.style.height = Math.max(ta.scrollHeight, lines.length * 20 + 16) + 'px';
    ta.style.width = 'auto'; ta.style.width = Math.max(area.clientWidth, ta.scrollWidth) + 'px';
  };
  ta.value = st.code; paint();
  ta.addEventListener('input', () => { st.code = ta.value; view.errLine = null; paint(); touch(ex); });
  area.addEventListener('scroll', () => { gut.scrollTop = area.scrollTop; });
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); const s = ta.selectionStart; ta.setRangeText('    ', s, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); }
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault(); const s = ta.selectionStart; const lineStart = ta.value.lastIndexOf('\n', s - 1) + 1;
      const indent = /^\s*/.exec(ta.value.slice(lineStart, s))[0] + (/[{(]\s*$/.test(ta.value.slice(lineStart, s)) ? '    ' : '');
      ta.setRangeText('\n' + indent, s, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input'));
    }
  });
  editorPaint = paint;
}
let editorPaint = null;

/* ---------------- builder */
function builderHTML(ex, st) {
  const m = st.model;
  const exOpts = (sel) => `<option value="">— exchange —</option>${m.exchanges.map(x => `<option${x.name === sel ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}`;
  const qOpts = (sel, none) => `<option value="">${none || '— file —'}</option>${m.queues.map(q => `<option${q.name === sel ? ' selected' : ''}>${esc(q.name)}</option>`).join('')}`;
  const code = RL.builderLines(m);
  return `<div class="builder">
    <div class="bcard"><h4>Exchanges <button class="btn small" data-add="ex">+ Exchange</button></h4>
      ${m.exchanges.length ? m.exchanges.map((x, i) => `<div class="brow"><input type="text" class="grow" data-f="ex.${i}.name" value="${esc(x.name)}" placeholder="nom" spellcheck="false" aria-label="Nom de l'exchange">
        <select data-f="ex.${i}.type" aria-label="Type">${['direct', 'fanout', 'topic', 'headers'].map(t => `<option${t === x.type ? ' selected' : ''}>${t}</option>`).join('')}</select>
        <label><input type="checkbox" data-f="ex.${i}.durable"${x.durable ? ' checked' : ''}> durable</label><button class="del" data-del="ex.${i}" title="Supprimer" aria-label="Supprimer">×</button></div>`).join('') : '<div class="bempty">Aucun exchange déclaré.</div>'}</div>
    <div class="bcard"><h4>Files <button class="btn small" data-add="q">+ File</button></h4>
      ${m.queues.length ? m.queues.map((q, i) => `<div class="brow"><input type="text" class="grow" data-f="q.${i}.name" value="${esc(q.name)}" placeholder="nom" spellcheck="false" aria-label="Nom de la file">
        <label><input type="checkbox" data-f="q.${i}.durable"${q.durable ? ' checked' : ''}> durable</label><button class="del" data-del="q.${i}" title="Supprimer" aria-label="Supprimer">×</button></div>`).join('') : '<div class="bempty">Aucune file.</div>'}</div>
    <div class="bcard wide"><h4>Bindings <button class="btn small" data-add="b">+ Binding</button></h4>
      ${m.bindings.length ? m.bindings.map((b, i) => `<div class="brow"><select class="grow" data-f="b.${i}.ex" aria-label="Exchange">${exOpts(b.ex)}</select><span class="arrow">→</span><select class="grow" data-f="b.${i}.q" aria-label="File">${qOpts(b.q)}</select>
        <input type="text" class="grow" data-f="b.${i}.key" value="${esc(b.key)}" placeholder="binding key" spellcheck="false" aria-label="Binding key"><button class="del" data-del="b.${i}" title="Supprimer" aria-label="Supprimer">×</button></div>`).join('') : '<div class="bempty">Aucun binding.</div>'}</div>
    <div class="bcard wide"><h4>Branchements</h4>
      <div class="brow"><span class="grow">OrderProducer publie sur</span><select class="grow" data-f="target" aria-label="Exchange du Producer">${exOpts(m.target)}</select></div>
      ${Object.keys(m.consumers).map(c => `<div class="brow"><span class="grow">${c} consomme</span><select class="grow" data-f="cons.${c}" aria-label="File de ${c}">${qOpts(m.consumers[c], '— non branché —')}</select></div>`).join('')}</div>
  </div>
  <h4 style="margin-top:12px">RabbitConfig.java — code généré par votre architecture</h4>
  <div class="code">${row(1, '<span class="cm">// connexion et channel : Partie 01</span>', 'ctx')}${code.length ? code.map((l, i) => row(i + 2, hl(l))).join('') : row(2, '<span class="cm">// rien à déclarer pour l\'instant</span>', 'ctx')}</div>`;
}
function bindBuilder(ex, st) {
  const v = $('#view'), m = st.model;
  const rerender = (keepFocus) => { touch(ex); clearErr(); const y = v.scrollTop; renderExercise(); v.scrollTop = y; renderTopo(); if (keepFocus) { const el = $(`[data-f="${keepFocus}"]`); if (el) { el.focus(); const n = el.value.length; try { el.setSelectionRange(n, n); } catch (_) { } } } };
  for (const b of $$('[data-add]', v)) b.onclick = () => {
    const k = b.dataset.add;
    if (k === 'ex') m.exchanges.push({ name: '', type: 'direct', durable: true });
    if (k === 'q') m.queues.push({ name: '', durable: true });
    if (k === 'b') m.bindings.push({ ex: (m.exchanges[0] || {}).name || '', q: '', key: '' });
    rerender();
  };
  for (const b of $$('[data-del]', v)) b.onclick = () => {
    const [k, i] = b.dataset.del.split('.');
    if (k === 'ex') { const name = m.exchanges[+i].name; m.exchanges.splice(+i, 1); m.bindings = m.bindings.filter(x => x.ex !== name); if (m.target === name) m.target = ''; }
    if (k === 'q') { const name = m.queues[+i].name; m.queues.splice(+i, 1); m.bindings = m.bindings.filter(x => x.q !== name); for (const c in m.consumers) if (m.consumers[c] === name) m.consumers[c] = ''; }
    if (k === 'b') m.bindings.splice(+i, 1);
    rerender();
  };
  for (const el of $$('[data-f]', v)) {
    const f = el.dataset.f;
    const apply = () => {
      const val = el.type === 'checkbox' ? el.checked : el.value.trim();
      const p = f.split('.');
      if (p[0] === 'target') m.target = val;
      else if (p[0] === 'cons') m.consumers[p[1]] = val;
      else {
        const arr = p[0] === 'ex' ? m.exchanges : p[0] === 'q' ? m.queues : m.bindings, obj = arr[+p[1]];
        if (p[2] === 'name' && obj.name !== val) { // keep references consistent when renaming
          const old = obj.name;
          if (p[0] === 'ex') { m.bindings.forEach(b => { if (b.ex === old) b.ex = val; }); if (m.target === old) m.target = val; }
          if (p[0] === 'q') { m.bindings.forEach(b => { if (b.q === old) b.q = val; }); for (const c in m.consumers) if (m.consumers[c] === old) m.consumers[c] = val; }
        }
        obj[p[2]] = val;
      }
    };
    if (el.tagName === 'INPUT' && el.type === 'text') { el.addEventListener('input', () => { apply(); touch(ex); renderTopo(); }); el.addEventListener('change', () => setTimeout(() => { if (document.body.contains(el)) rerender(); }, 0)); }
    else el.addEventListener('change', () => { apply(); rerender(); });
  }
}

function bindWorkspace(ex, st) {
  const v = $('#view');
  for (const f of $$('[data-fold]', v)) f.onclick = () => { const box = f.nextElementSibling; box.hidden = !box.hidden; f.textContent = (box.hidden ? '▸' : '▾') + f.textContent.slice(1); };
  if (ex.kind === 'quiz') { bindQuiz(ex, st); renderHints(); }
  else if (ex.kind === 'order') { bindBlanks(v, ex); bindOrder(ex, st); }
  else if (ex.kind === 'blanks') bindBlanks(v, ex);
  else if (ex.kind === 'editor') bindEditor(ex, st);
  else bindBuilder(ex, st);
  markErr();
}
function lineKeyFor(ex, line) {
  const p = RL.buildProgram(ex, stOf(ex));
  if (!p.map) return null;
  const e = p.map[line - 1]; if (!e) return null;
  if (e.kind === 'tpl') return String(e.i + 1);
  if (e.kind === 'prefix') return 'p' + e.i;
  if (e.kind === 'block') return 'b-' + e.id;
  if (e.kind === 'suffix') return 's' + e.i;
  return null;
}
function markErr() {
  const ex = cur();
  $$('.row.err').forEach(r => r.classList.remove('err'));
  if (view.errLine == null) { if (editorPaint && ex.kind === 'editor') editorPaint(); return; }
  if (ex.kind === 'editor') { if (editorPaint) editorPaint(); return; }
  const key = lineKeyFor(ex, view.errLine);
  const r = key && $(`.row[data-ln="${key}"]`);
  if (r) { r.classList.add('err'); const fold = r.closest('.folded'); if (fold && fold.hidden) fold.previousElementSibling.click(); }
}
function clearErr() { if (view.errLine != null) { view.errLine = null; markErr(); } }

/* ================================================================ run & test */
let outBuf = [];              // console lines for the current exercise session
let evBuf = [];               // message events
let errBuf = [];              // errors
function clearOut() { outBuf = []; evBuf = []; errBuf = []; renderBottom(); }
const MSG_TYPES = new Set(['publish', 'route', 'deliver', 'ack', 'nack', 'reject', 'requeue', 'deadletter', 'expire', 'discard', 'lost', 'unroutable', 'confirm', 'purge']);
function ingest(s, from, label) {
  outBuf.push({ cls: 'run', text: `— ${label} —` });
  for (const e of s.b.events.slice(from)) {
    const tm = fmtT(e.t);
    if (e.type === 'print') outBuf.push({ cls: e.kind === 'err' ? 'err' : e.kind === 'info' ? 'info' : '', src: e.source, text: e.text, tm });
    else if (e.type === 'error') { outBuf.push({ cls: 'err', text: e.text, tm }); errBuf.push(e); }
    else if (e.type === 'ch.close' && e.error) { outBuf.push({ cls: 'err', text: `[broker] channel ${e.ch} de ${e.label} fermé : ${e.reason}`, tm }); errBuf.push(Object.assign({ raw: true }, e)); }
    else if (e.type === 'consumer.exception') { outBuf.push({ cls: 'err', src: e.consumer, text: e.error, tm }); errBuf.push(Object.assign({ raw: true, text: e.error }, e)); }
    else if (e.type === 'conn.open') outBuf.push({ cls: 'sys', text: `[broker] connexion acceptée : ${e.label} → ${e.host || 'localhost'}:5672`, tm });
    else if (e.type === 'conn.close' && e.reason) outBuf.push({ cls: 'sys', text: `[broker] connexion fermée (${e.label}) : ${e.reason}`, tm });
    else if (e.type === 'consumer.start') outBuf.push({ cls: 'sys', text: `[broker] ${e.label} abonné à ${e.queue} (autoAck=${e.autoAck}${e.prefetch ? ', prefetch=' + e.prefetch : ''})`, tm });
    else if (e.type === 'consumer.crash') outBuf.push({ cls: 'info', text: `[banc de test] arrêt brutal de ${e.label}`, tm });
    else if (e.type === 'restart.begin') outBuf.push({ cls: 'info', text: '[broker] redémarrage…', tm });
    else if (e.type === 'restart.end') outBuf.push({ cls: 'info', text: '[broker] redémarré', tm });
    else if (e.type === 'q.delete') outBuf.push({ cls: 'sys', text: `[broker] file ${e.name} supprimée : ${e.reason}${e.lost ? ` (${e.lost} message(s) perdus)` : ''}`, tm });
    else if (e.type === 'ex.delete') outBuf.push({ cls: 'sys', text: `[broker] exchange ${e.name} supprimé : ${e.reason}`, tm });
    else if (e.type === 'consumer.skipped') outBuf.push({ cls: 'sys', text: `[banc de test] ${e.label} non démarré (services arrêtés)`, tm });
    if (MSG_TYPES.has(e.type)) evBuf.push(e);
  }
}
async function doRun(runId) {
  const ex = cur(), st = stOf(ex);
  const before = live[ex.id], i0 = before ? before.b.events.length : 0;
  const ctx = ctxFor(ex);
  let res;
  try { res = ex.run(ctx, runId) || {}; }
  catch (e) { console.error(e); toast('Erreur interne du simulateur : ' + e.message); return; }
  const s = live[ex.id]; if (!s) return;
  const from = s === before ? i0 : 0;
  if (s !== before) { outBuf = []; evBuf = []; errBuf = []; }
  const run = ex.runs.find(r => r.id === runId);
  ingest(s, from, run ? run.label : 'Exécution');
  st.runs++; S.execN = (S.execN || 0) + 1; st.inN = S.execN; touch(ex);
  view.errLine = null;
  const err = res.r && !res.r.ok ? res.r.error : null;
  if (err && err.line && runId !== 'producer') view.errLine = err.line;
  markErr();
  track('exécution', ex.id, (run ? run.label : 'Exécution') + (err ? ' : erreur ligne ' + (err.line || '?') + ' (' + String(err.message || err.msg || err).split('\n')[0].slice(0, 120) + ')' : ''));
  view.bottom = err || (errBuf.length && s.b.events.slice(from).some(e => (e.type === 'ch.close' && e.error) || e.type === 'error')) ? 'errors' : 'console';
  if (view.tab !== 'ex') { view.tab = 'ex'; renderCenter(); }
  renderPanel(); setPanel('broker'); revealPanel();
  replay(s, from, true);
}
function ctxFor(ex) {
  const st = stOf(ex);
  return { state: st, program: () => RL.buildProgram(ex, st), session: () => (live[ex.id] = live[ex.id] || RL.newSession(ex.id === 'p10' ? { retryQueue: 'payment.queue' } : undefined)), adopt: (s) => { live[ex.id] = s; } };
}
function doTests() {
  if (sesBlocked()) { toast(sesState() === 'ended' ? 'Le temps est écoulé : les réponses sont fermées.' : 'Attendez le démarrage de l’atelier.'); updateGate(); return; }
  const ex = cur(), st = stOf(ex);
  let results;
  try { results = ex.tests(ctxFor(ex)); }
  catch (e) { console.error(e); toast('Erreur interne du simulateur : ' + e.message); return; }
  st.attempts++; st.results = results;
  if (!(results.length && results.every(r => r.ok))) st.fails = (st.fails || 0) + 1;
  const ok = results.length && results.every(r => r.ok);
  st.failed = !ok;
  if (ok) { st.status = 'done'; st.snapshot = ex.project(st); st.doneAt = Date.now(); }
  else st.status = 'progress';
  track(ok ? 'validée' : 'tests', ex.id, `${results.filter(r => r.ok).length}/${results.length} tests réussis` + (ok ? '' : ' ; 1er échec : ' + ((results.find(r => !r.ok) || {}).name || '')));
  save();
  save(); renderParts(); renderCrumb();
  renderPanel(); setPanel('results');
  if (ex.kind === 'quiz') { renderCenter(); const v = $('#view'); if (v) v.scrollTop = 0; window.scrollTo(0, 0); } else revealPanel();
  if (ok && MANDATORY.every(id => S.ex[id].status === 'done') && ex.mandatory) toast('Les 6 parties sont terminées ! Les questions bonus sont débloquées.');
}

/* ================================================================ bottom panel */
const EVT_FR = { publish: 'publication', route: 'routage', deliver: 'livraison', ack: 'ACK', nack: 'NACK', reject: 'rejet', requeue: 'remise en file', deadletter: 'dead-letter', expire: 'TTL expiré', discard: 'supprimé', lost: 'perdu', unroutable: 'non routable', confirm: 'confirm', purge: 'purge' };
function evDetail(e) {
  const lbl = `<b style="color:var(--text);font-weight:500">${esc(e.label || '')}</b>`;
  switch (e.type) {
    case 'publish': return `${esc(e.from || '')} → exchange « ${esc(e.exchange || '(défaut)')} », clé « ${esc(e.key)} » ${e.persistent ? '· persistant' : '· non persistant'} · ${lbl}`;
    case 'route': return `« ${esc(e.exchange || '(défaut)')} » → ${esc(e.queue)} · ${lbl}`;
    case 'deliver': return `${esc(e.queue)} → ${esc(e.consumer)} · tag ${e.tag}${e.redelivered ? ' · <span style="color:var(--violet)">redelivered</span>' : ''}${e.autoAck ? ' · autoAck' : ''} · ${lbl}`;
    case 'ack': return `${esc(e.consumer)} · tag ${e.tag} · ${lbl}`;
    case 'nack': case 'reject': return `${esc(e.consumer)} · tag ${e.tag} · requeue=${e.requeue} · ${lbl}`;
    case 'requeue': return `retour dans ${esc(e.queue)} (${esc(e.reason)}) · ${lbl}`;
    case 'deadletter': return `${esc(e.queue)} → exchange « ${esc(e.to || '(défaut)')} », clé « ${esc(e.key)} » (${esc(e.reason)}) · ${lbl}`;
    case 'expire': return `${esc(e.queue)} · ${lbl}`;
    case 'discard': case 'lost': return `${esc(e.queue)} : ${esc(e.reason)} · ${lbl}`;
    case 'unroutable': return `exchange « ${esc(e.exchange || '(défaut)')} », clé « ${esc(e.key)} » : aucune file liée, message abandonné · ${lbl}`;
    case 'confirm': return `${e.ack ? 'ack' : '<span style="color:var(--red)">nack</span>'} du broker pour la publication n°${e.seq} · ${lbl}`;
    case 'purge': return `${esc(e.queue)} : ${e.count} message(s)`;
  }
  return '';
}
function renderBottom() {
  if (!$('#btabs')) return;
  if (view.bottom === 'tests') view.bottom = 'console';
  const tabs = [['console', 'Console', ''], ['errors', 'Erreurs', errBuf.length ? `<span class="count">${errBuf.length}</span>` : ''], ['messages', 'Messages', evBuf.length ? `<span class="count ok" style="background:#e8ebef;color:var(--muted)">${evBuf.length}</span>` : '']];
  $('#btabs').innerHTML = tabs.map(([k, l, c]) => `<div class="tab${view.bottom === k ? ' active' : ''}" data-b="${k}">${l} ${c}</div>`).join('') + '<div class="tools2"><span class="lbl">exécution simulée · temps simulé</span><button class="btn small ghost" id="b-clear" title="Effacer la console">effacer</button></div>';
  for (const t of $$('.tab', $('#btabs'))) t.onclick = () => { view.bottom = t.dataset.b; renderBottom(); };
  $('#b-clear').onclick = () => { outBuf = []; evBuf = []; errBuf = []; renderBottom(); };
  const out = $('#out');
  if (view.bottom === 'console') {
    out.innerHTML = outBuf.length ? outBuf.map(l => `<div class="cl ${l.cls || ''}">${l.tm ? `<span class="tm">${l.tm.padStart(7)} </span>` : ''}${l.src ? `<span class="src">[${esc(l.src)}]</span> ` : ''}${esc(l.text)}</div>`).join('') : '<div class="empty-out">La sortie des programmes (System.out) et les événements du broker s\'affichent ici après une exécution.</div>';
    out.scrollTop = out.scrollHeight;
  } else if (view.bottom === 'errors') {
    out.innerHTML = errBuf.length ? errBuf.map((e, i) => {
      const raw = e.text || e.reason || e.msg || '';
      const fr = RL.explain(e.kind ? e : { kind: 'runtime', msg: raw });
      return `<div class="errline"><div class="raw">${esc(raw)}</div><div class="fr">${esc(fr)}${e.line && e.kind && cur().kind !== 'builder' ? ` <a data-line="${e.line}">aller à la ligne ${e.line}</a>` : ''}</div></div>`;
    }).join('') : '<div class="empty-out">Aucune erreur pour l\'instant. Les erreurs de compilation, les exceptions Java et les fermetures de channel par le broker apparaissent ici, avec une explication.</div>';
    for (const a of $$('a[data-line]', out)) a.onclick = () => { view.errLine = +a.dataset.line; if (view.tab !== 'ex') { view.tab = 'ex'; renderCenter(); } markErr(); const el = $('.row.err') || $('.el.err'); if (el) el.scrollIntoView({ block: 'center' }); };
  } else if (view.bottom === 'messages') {
    out.innerHTML = evBuf.length ? `<table class="ev">${evBuf.map(e => `<tr><td class="tm">${fmtT(e.t)}</td><td><span class="evt ${e.type}">${EVT_FR[e.type] || e.type}</span></td><td class="d">${evDetail(e)}</td></tr>`).join('')}</table>` : '<div class="empty-out">Le parcours de chaque message (publication, routage, livraison, ACK, rejet, dead-letter…) s\'affiche ici.</div>';
  }
}

/* ================================================================ topology */
const COL = { p: { x: 4, w: 90 }, e: { x: 104, w: 110 }, q: { x: 318, w: 140 }, c: { x: 474, w: 118 } };
const VBW = 596;
function modelFromSession(s) {
  const b = s.b, ev = b.events;
  const exchanges = [], seenEx = new Set(), queues = [], seenQ = new Set(), consumers = [], seenC = new Set(), producers = [], seenP = new Set();
  const addEx = (name, type) => { if (seenEx.has(name)) return; seenEx.add(name); exchanges.push({ name, type: type || (b.exchanges.get(name) || {}).type || 'direct' }); };
  const addQ = (name) => { if (seenQ.has(name)) return; seenQ.add(name); const q = b.queues.get(name); queues.push({ name, durable: q ? q.durable : true }); };
  const binds = new Map(), defQ = new Set(), pubs = new Set(), dlx = [];
  for (const e of ev) {
    if (e.type === 'ex.declare') addEx(e.name, e.xtype);
    else if (e.type === 'q.declare') { addQ(e.name); const a = e.args || {}; const q = queues.find(x => x.name === e.name); if (a['x-message-ttl'] !== undefined) q.ttl = a['x-message-ttl']; if (a['x-dead-letter-exchange'] !== undefined) { q.dlx = { ex: a['x-dead-letter-exchange'], key: a['x-dead-letter-routing-key'] }; dlx.push({ q: e.name, ex: a['x-dead-letter-exchange'], key: a['x-dead-letter-routing-key'] }); } }
    else if (e.type === 'bind') { const k = e.ex + '|' + e.q; const arr = binds.get(k) || []; const key = e.args && Object.keys(e.args).length && !e.key ? 'headers' : e.key; if (!arr.includes(key)) arr.push(key); binds.set(k, arr); }
    else if (e.type === 'route') { if (e.exchange === '') { addEx('', 'direct'); defQ.add(e.queue); } addQ(e.queue); }
    else if (e.type === 'publish') { const f = e.from || '?'; if (!seenP.has(f)) { seenP.add(f); producers.push(f); } pubs.add(f + '|' + e.exchange); if (e.exchange === '') addEx('', 'direct'); }
    else if (e.type === 'consumer.start') { if (!seenC.has(e.tag)) { seenC.add(e.tag); consumers.push({ tag: e.tag, label: e.label, queue: e.queue }); } }
  }
  for (const d of dlx) if (d.ex !== undefined) addEx(d.ex, d.ex === '' ? 'direct' : undefined);
  for (const [k] of binds) { const [x, q] = k.split('|'); addEx(x); addQ(q); }
  // consumers that are only producers (DLQ publish from the consumer program) stay as producers
  const bindings = [...binds].map(([k, keys]) => { const [ex, q] = k.split('|'); return { ex, q, keys }; });
  for (const q of defQ) if (!bindings.some(x => x.ex === '' && x.q === q)) bindings.push({ ex: '', q, keys: [q], def: true });
  return { exchanges, queues, consumers, producers, bindings, pubs: [...pubs].map(k => { const i = k.lastIndexOf('|'); return { p: k.slice(0, i), ex: k.slice(i + 1) }; }), dlx };
}
function modelFromBuilder(m) {
  const exchanges = m.exchanges.filter(x => x.name).map(x => ({ name: x.name, type: x.type }));
  const queues = m.queues.filter(q => q.name).map(q => ({ name: q.name, durable: q.durable }));
  const binds = new Map();
  for (const b of m.bindings) if (b.ex && b.q) { const k = b.ex + '|' + b.q; const a = binds.get(k) || []; a.push(b.key || '""'); binds.set(k, a); }
  return {
    exchanges, queues, producers: m.target ? ['OrderProducer'] : [], pubs: m.target ? [{ p: 'OrderProducer', ex: m.target }] : [],
    bindings: [...binds].map(([k, keys]) => { const [ex, q] = k.split('|'); return { ex, q, keys }; }),
    consumers: Object.entries(m.consumers).filter(([, q]) => q).map(([label, queue]) => ({ tag: label, label, queue })), dlx: []
  };
}
function layout(M) {
  const pos = {}; const H = { p: 34, e: 42, q: 54, c: 46 }, gap = 12, top = 26;
  const place = (key, items, idf) => { let y = top; for (const it of items) { const h = H[key] + (key === 'q' && (it.dlx || it.ttl !== undefined) ? 13 : 0); pos[key + ':' + idf(it)] = { x: COL[key].x, y, w: COL[key].w, h }; y += h + gap; } return y; };
  // order queues by first exchange they are bound to, consumers by queue order
  const qOrder = M.queues.slice();
  const ys = [place('p', M.producers, p => p), place('e', M.exchanges, x => x.name), place('q', qOrder, q => q.name)];
  const cs = M.consumers.slice().sort((a, b) => qOrder.findIndex(q => q.name === a.queue) - qOrder.findIndex(q => q.name === b.queue));
  ys.push(place('c', cs, c => c.tag));
  // vertically center short columns
  const maxY = Math.max(...ys, top + 60);
  for (const [k, y] of [['p', ys[0]], ['e', ys[1]], ['c', ys[3]]]) { const shift = Math.max(0, (maxY - y) / 2); for (const id in pos) if (id.startsWith(k + ':')) pos[id].y += shift; }
  return { pos, height: maxY + 6 };
}
const bez = (a, b) => { const dx = Math.max(30, (b.x - a.x) / 2); return [a, { x: a.x + dx, y: a.y }, { x: b.x - dx, y: b.y }, b]; };
const pathD = (c) => `M${c[0].x},${c[0].y} C${c[1].x},${c[1].y} ${c[2].x},${c[2].y} ${c[3].x},${c[3].y}`;
const ptAt = (c, t) => { const u = 1 - t; return { x: u * u * u * c[0].x + 3 * u * u * t * c[1].x + 3 * u * t * t * c[2].x + t * t * t * c[3].x, y: u * u * u * c[0].y + 3 * u * u * t * c[1].y + 3 * u * t * t * c[2].y + t * t * t * c[3].y }; };
const R = (p) => ({ x: p.x + p.w, y: p.y + p.h / 2 }), L = (p) => ({ x: p.x, y: p.y + p.h / 2 });
const trunc = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
function topoSVG(M, opts) {
  opts = opts || {};
  const { pos, height } = layout(M);
  const edges = [], nodes = [], labels = [];
  const id = (s) => String(s).replace(/[^\w.-]/g, '_');
  for (const pb of M.pubs) { const a = pos['p:' + pb.p], b = pos['e:' + pb.ex]; if (a && b) edges.push(`<path class="te pub" d="${pathD(bez(R(a), L(b)))}"/>`); }
  for (const bd of M.bindings) {
    const a = pos['e:' + bd.ex], b = pos['q:' + bd.q]; if (!a || !b) continue;
    const c = bez(R(a), L(b)); edges.push(`<path class="te${bd.def ? ' def' : ''}" d="${pathD(c)}"/>`);
    if (!bd.def) {
      const keys = bd.keys.length > 3 ? bd.keys.slice(0, 2).concat(['+' + (bd.keys.length - 2)]) : bd.keys;
      keys.forEach((k, j) => { const t = trunc(k === '' ? '""' : k, 16), w = t.length * 6.1 + 6, x = b.x - 5, y = b.y + b.h / 2 - 5 - (keys.length - 1 - j) * 13;
        labels.push(`<g><title>${esc(bd.keys.join(', '))}</title><rect class="klbg" x="${x - w}" y="${y - 9}" width="${w}" height="12" rx="2"/><text class="kl" x="${x - 3}" y="${y}" text-anchor="end">${esc(t)}</text></g>`); });
    }
  }
  for (const c of M.consumers) { const a = pos['q:' + c.queue], b = pos['c:' + c.tag]; if (a && b) edges.push(`<path class="te cons" data-ce="${id(c.tag)}" d="${pathD(bez(R(a), L(b)))}"/>`); }
  for (const p of M.producers) { const r = pos['p:' + p]; nodes.push(`<g class="tn p" data-n="p:${esc(p)}"><rect class="box" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="5"/><text x="${r.x + 8}" y="${r.y + 21}" style="font-size:11px">${esc(trunc(p, 13))}</text></g>`); }
  for (const x of M.exchanges) {
    const r = pos['e:' + x.name];
    nodes.push(`<g class="tn ex" data-n="e:${esc(x.name)}"><rect class="box" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="5"/><text class="mono" x="${r.x + 8}" y="${r.y + 17}" style="font-size:11px">${esc(trunc(x.name === '' ? '(défaut)' : x.name, 16))}</text><text class="sub" x="${r.x + 9}" y="${r.y + 32}">${esc(x.type || '')}${x.name === '' ? ' · nom ""' : ''}</text></g>`);
  }
  for (const q of M.queues) {
    const r = pos['q:' + q.name];
    const ann = [q.ttl !== undefined ? 'TTL ' + (q.ttl / 1000).toString().replace('.', ',') + ' s' : '', q.dlx ? 'DLX → ' + (q.dlx.ex === '' ? '(défaut)' : q.dlx.ex) : ''].filter(Boolean).join(' · ');
    const annT = q.dlx ? `dead-letter vers l'exchange « ${q.dlx.ex || '(défaut)'} »${q.dlx.key ? ', clé ' + q.dlx.key : ''}` : '';
    nodes.push(`<g class="tn q" data-n="q:${esc(q.name)}"><rect class="box" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="5"/><text class="mono" x="${r.x + 9}" y="${r.y + 16}">${esc(trunc(q.name, 19))}</text>${ann ? `<text class="kl dlx" x="${r.x + 9}" y="${r.y + r.h - 6}"><title>${esc(annT)}</title>${esc(trunc(ann, 24))}</text>` : ''}
      ${opts.static ? `<text class="sub" x="${r.x + 9}" y="${r.y + 32}">${q.durable ? 'durable' : 'non durable'}</text>` : `<text class="sub" data-qt x="${r.x + 9}" y="${r.y + 31}">Ready 0 · Unacked 0</text><g data-qb transform="translate(${r.x + 9},${r.y + 38})"></g>`}</g>`);
  }
  for (const c of M.consumers) {
    const r = pos['c:' + c.tag];
    nodes.push(`<g class="tn c" data-n="c:${id(c.tag)}"><rect class="box" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="5"/><text x="${r.x + 9}" y="${r.y + 18}">${esc(trunc(c.label, 17))}</text>${opts.static ? '' : `<text class="sub" data-ct x="${r.x + 9}" y="${r.y + 34}">en attente</text>`}</g>`);
  }
  const head = `<text class="colh" x="${COL.p.x}" y="14">Producteurs</text><text class="colh" x="${COL.e.x}" y="14">Exchanges</text><text class="colh" x="${COL.q.x}" y="14">Files</text><text class="colh" x="${COL.c.x}" y="14">Consumers</text>`;
  const h = height;
  return { svg: `<svg viewBox="0 0 ${VBW} ${h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Topologie">${opts.style || ''}${head}<g>${edges.join('')}</g><g>${labels.join('')}</g><g>${nodes.join('')}</g><g id="pk"></g></svg>`, pos };
}

const replayState = { s: null, from: 0, token: 0, speed: 1, skip: false, playing: false, M: null, pos: null, idx: 0 };
function renderTopo() {
  const ex = cur(), box = $('#topo'), s = live[ex.id];
  replayState.token++;
  setKernel(false);
  if (!box) { replayState.s = s || null; return; }
  if (!s) {
    replayState.s = null;
    if (ex.kind === 'builder') {
      const M = modelFromBuilder(stOf(ex).model);
      $('#topo-tag').textContent = 'brouillon non déployé';
      box.innerHTML = (M.exchanges.length || M.queues.length) ? topoSVG(M, { static: true }).svg : '<div class="topo-empty">Ajoutez des exchanges, des files et des bindings : l\'architecture se dessine ici.</div>';
    } else { $('#topo-tag').textContent = 'vide'; box.innerHTML = '<div class="topo-empty">Exécutez votre code : les exchanges, files, bindings et consumers créés dans le broker simulé apparaissent ici, et chaque message est animé.</div>'; }
    $('#conns').innerHTML = ''; $('#rp-scrub').max = 0; $('#rp-clock').textContent = 't = 0,0 s';
    return;
  }
  replayState.s = s;
  const M = modelFromSession(s);
  if (!M.exchanges.length && !M.queues.length && !M.consumers.length) box.innerHTML = '<div class="topo-empty">Aucun objet déclaré dans le broker pour l\'instant.</div>';
  else { const t = topoSVG(M); box.innerHTML = t.svg; replayState.pos = t.pos; }
  replayState.M = M;
  $('#topo-tag').textContent = `${s.b.events.length} événement${s.b.events.length > 1 ? 's' : ''}`;
  $('#rp-scrub').max = Math.max(0, s.b.events.length - 1);
  showAt(s.b.events.length - 1);
}
function stateAt(s, idx) {
  // existence of exchanges / connections up to idx
  const ex = new Set(['']), conns = new Map();
  for (let i = 0; i <= idx && i < s.b.events.length; i++) {
    const e = s.b.events[i];
    if (e.type === 'ex.declare') ex.add(e.name); else if (e.type === 'ex.delete') ex.delete(e.name);
    else if (e.type === 'conn.open') conns.set(e.conn, { label: e.label, open: true, chs: new Map() });
    else if (e.type === 'conn.close') { const c = conns.get(e.conn); if (c) { c.open = false; c.why = e.reason; for (const ch of c.chs.values()) ch.open = false; } }
    else if (e.type === 'ch.open') { const c = conns.get(e.conn); if (c) c.chs.set(e.ch, { open: true }); }
    else if (e.type === 'ch.close') { const c = conns.get(e.conn); if (c) { const ch = c.chs.get(e.ch) || {}; ch.open = false; ch.err = e.error ? e.reason : null; c.chs.set(e.ch, ch); } }
  }
  return { ex, conns };
}
function showAt(idx) {
  const s = replayState.s; if (!s) return;
  replayState.idx = idx;
  const e = s.b.events[idx]; const snap = e ? e.snap : s.b.snap();
  const svg = $('#topo svg');
  if (!$('#rp-scrub')) return;
  $('#rp-scrub').value = idx; $('#rp-clock').textContent = 't = ' + fmtT(e ? e.t : 0);
  const st = stateAt(s, idx);
  if (svg) {
    for (const g of $$('g.tn.q', svg)) {
      const name = g.dataset.n.slice(2), v = snap.q[name];
      g.classList.toggle('ghost', !v);
      const [ready, unacked] = v || [0, 0];
      $('[data-qt]', g).textContent = `Ready ${ready} · Unacked ${unacked}`;
      const sq = []; const tot = Math.min(16, ready + unacked);
      for (let i = 0; i < tot; i++) sq.push(`<rect class="msq ${i < Math.min(ready, 16) ? 'ready' : 'unacked'}" x="${i * 8.5}" y="0" width="6.5" height="6.5" rx="1"/>`);
      if (ready + unacked > 16) sq.push(`<text class="sub" x="${16 * 8.5 + 2}" y="7">+${ready + unacked - 16}</text>`);
      $('[data-qb]', g).innerHTML = sq.join('');
    }
    for (const g of $$('g.tn.ex', svg)) g.classList.toggle('ghost', !st.ex.has(g.dataset.n.slice(2)));
    for (const g of $$('g.tn.c', svg)) {
      const tag = g.dataset.n.slice(2), c = replayState.M.consumers.find(x => String(x.tag).replace(/[^\w.-]/g, '_') === tag);
      const v = c ? snap.c[c.tag] : null;
      g.classList.toggle('ghost', !v);
      const alive = v && v[0], busy = v && v[1];
      g.classList.toggle('dead', !!v && !alive); g.classList.toggle('busy', !!busy);
      const ce = $(`[data-ce="${tag}"]`, svg); if (ce) { ce.classList.toggle('dead', !!v && !alive); ce.style.opacity = v ? '' : .2; }
      $('[data-ct]', g).textContent = !v ? 'pas démarré' : !alive ? 'arrêté' : `${busy ? 'occupé' : 'attente'} · U ${v[3]} · ✓ ${v[2]}`;
      const tt = $('title', g) || g.insertBefore(document.createElementNS('http://www.w3.org/2000/svg', 'title'), g.firstChild); tt.textContent = !v ? 'Consumer pas encore démarré' : !alive ? 'Consumer arrêté' : `${busy ? 'En cours de traitement' : 'En attente de message'} · ${v[3]} message(s) non acquitté(s) · ${v[2]} message(s) acquitté(s)`;
    }
  }
  const cs = [...st.conns.values()];
  $('#conns').innerHTML = cs.length ? `<h4>Connexions et channels</h4>${cs.map(c => `<div class="conn"><span><span class="dot ${c.open ? 'on' : 'off'}"></span><span class="${c.open ? '' : 'closed'}">${esc(c.label)}</span></span>${[...c.chs].map(([n, ch]) => `<span><span class="dot ${ch.open ? 'on' : ch.err ? 'bad' : 'off'}"></span><span class="${ch.open ? '' : 'closed'}">ch ${n}</span></span>${ch.err ? `<span class="why" title="${esc(ch.err)}">${esc(trunc((/reply-text=([^,]+)/.exec(ch.err) || ['', ch.err])[1], 60))}</span>` : ''}`).join('')}</div>`).join('')}` : '';
}
const ANIM = { publish: 1, route: 1, deliver: 1, deadletter: 1, unroutable: 1, ack: 0.6, nack: 0.6, reject: 0.6, requeue: 0.6, lost: 0.7, discard: 0.7, expire: 0.6, 'consumer.crash': 0.8, 'restart.begin': 0.8 };
async function replay(s, from, scrollTo) {
  const token = ++replayState.token; replayState.skip = false; replayState.playing = true; replayState.from = from;
  renderTopoKeep(s);
  const ev = s.b.events; if (!ev.length) return;
  setKernel(true);
  showAt(Math.max(0, from - 1));
  let lastT = from > 0 ? ev[from - 1].t : 0;
  for (let i = from; i < ev.length; i++) {
    if (token !== replayState.token) return;
    if (replayState.skip) break;
    const e = ev[i];
    const gap = Math.min(700, Math.max(0, e.t - lastT) / 6); lastT = e.t;
    if (gap > 30) await sleep(gap / replayState.speed);
    if (token !== replayState.token) return;
    const w = ANIM[e.type];
    if (w) await animate(e, 520 * w / replayState.speed, token);
    if (token !== replayState.token) return;
    showAt(i);
  }
  if (token === replayState.token) { setKernel(false); showAt(ev.length - 1); $('#pk') && ($('#pk').innerHTML = ''); replayState.playing = false; }
}
function renderTopoKeep(s) { if (replayState.s !== s || !$('#topo svg') || modelKey(modelFromSession(s)) !== modelKey(replayState.M)) { const t = replayState.token; renderTopo(); replayState.token = t; } }
const modelKey = (M) => M ? JSON.stringify([M.exchanges, M.queues.map(q => q.name), M.consumers.map(c => c.tag), M.producers, M.bindings, M.pubs, M.dlx]) : '';
function animate(e, dur, token) {
  const svg = $('#topo svg'), pos = replayState.pos, pk = $('#pk'); if (!svg || !pos || !pk) return sleep(dur);
  const tagId = (label) => { const c = replayState.M.consumers.find(x => x.label === label && x.queue === e.queue) || replayState.M.consumers.find(x => x.label === label); return c ? 'c:' + c.tag : null; };
  let a = null, b = null, color = '#f26b1d', curve = null, flash = null, ok = false;
  switch (e.type) {
    case 'publish': a = pos['p:' + (e.from || '?')]; b = pos['e:' + e.exchange]; color = '#2563c9'; if (a && b) curve = bez(R(a), L(b)); break;
    case 'route': a = pos['e:' + e.exchange]; b = pos['q:' + e.queue]; if (a && b) curve = bez(R(a), L(b)); break;
    case 'deliver': { a = pos['q:' + e.queue]; const k = tagId(e.consumer); b = k && pos[k]; if (e.redelivered) color = '#7c4dce'; if (a && b) curve = bez(R(a), L(b)); break; }
    case 'deadletter': a = pos['q:' + e.queue]; b = pos['e:' + e.to]; color = '#b4530d'; if (a && b) { const s0 = { x: a.x + 20, y: a.y + a.h }, e0 = { x: b.x + b.w - 16, y: b.y + b.h }, yy = Math.max(s0.y, e0.y) + 16; curve = [s0, { x: s0.x, y: yy }, { x: e0.x, y: yy }, e0]; } break;
    case 'unroutable': flash = 'e:' + e.exchange; break;
    case 'ack': flash = tagId(e.consumer); ok = true; break;
    case 'nack': case 'reject': flash = tagId(e.consumer); break;
    case 'requeue': case 'lost': case 'discard': case 'expire': flash = 'q:' + e.queue; ok = e.type === 'requeue'; break;
    case 'consumer.crash': { const c = replayState.M.consumers.find(x => x.label === e.label); flash = c ? 'c:' + c.tag : null; break; }
    default: break;
  }
  if (flash) {
    const g = $$('g.tn', svg).find(n => n.dataset.n === flash || n.dataset.n === flash.replace(/[^\w.:-]/g, '_'));
    if (g) { const cls = ok ? 'flashok' : 'flash'; g.classList.add(cls); setTimeout(() => g.classList.remove(cls), dur); }
    if (e.type === 'unroutable' && g) { const r = pos[flash]; pk.insertAdjacentHTML('beforeend', `<g class="pkt"><text x="${r.x + r.w + 6}" y="${r.y + 14}" style="fill:#d1343b">✗ ${esc(short(e.label))}</text></g>`); setTimeout(() => { if (pk.lastChild) pk.lastChild.remove(); }, dur); }
    return sleep(dur);
  }
  if (!curve) return sleep(dur * 0.3);
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.setAttribute('class', 'pkt');
  g.innerHTML = `<circle r="5.5" fill="${color}"/><text x="8" y="-6">${esc(short(e.label))}</text>`;
  pk.appendChild(g);
  return new Promise((res) => {
    const t0 = performance.now();
    const step = (now) => {
      if (token !== replayState.token || replayState.skip) { g.remove(); return res(); }
      const k = Math.min(1, (now - t0) / dur), ease = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const p = ptAt(curve, ease); g.setAttribute('transform', `translate(${p.x},${p.y})`);
      if (k < 1) requestAnimationFrame(step); else { g.remove(); res(); }
    };
    requestAnimationFrame(step);
  });
}

/* ================================================================ deliverables */
function download(name, data, type) {
  const blob = data instanceof Uint8Array ? new Blob([data], { type }) : new Blob([data], { type: type + ';charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function archModel() {
  const p = projectData(), d = doneSet();
  let M;
  if (d.has('p05') && p.topology) M = modelFromBuilder(p.topology);
  else M = modelFromBuilder({ exchanges: [], queues: d.has('p02') && p.queue ? [{ name: p.queue.name, durable: p.queue.durable }] : [], bindings: [], consumers: d.has('p04') ? { PaymentConsumer: (p.queue && p.queue.name) || 'payment.queue' } : {}, target: '' });
  if (!d.has('p05') && d.has('p03')) { M.producers = ['OrderProducer']; M.exchanges.unshift({ name: '', type: 'direct' }); M.pubs = [{ p: 'OrderProducer', ex: '' }]; if (M.queues[0]) M.bindings.push({ ex: '', q: M.queues[0].name, keys: [M.queues[0].name], def: true }); }
  if (d.has('p10') && p.retry) {
    M.exchanges.push({ name: 'orders.retry', type: 'direct' });
    if (!M.exchanges.some(x => x.name === '')) M.exchanges.push({ name: '', type: 'direct' });
    M.queues.push({ name: 'payment.retry.queue', durable: true }, { name: 'payment.dlq', durable: true });
    M.bindings.push({ ex: 'orders.retry', q: 'payment.retry.queue', keys: ['payment.retry'] }, { ex: '', q: 'payment.dlq', keys: ['payment.dlq'], def: true });
    const pq = M.queues.find(q => q.name === 'payment.queue'); if (pq) pq.dlx = { ex: 'orders.retry', key: 'payment.retry' };
    const rq = M.queues.find(q => q.name === 'payment.retry.queue'); rq.ttl = p.retry.ttl; rq.dlx = { ex: '', key: 'payment.queue' };
  }
  return M;
}
const SVG_STYLE = `<style>.tn rect.box{fill:#fff;stroke:#c9cfd8}.tn.ex rect.box{fill:#fff5ee;stroke:#f2b48a}.tn.q rect.box{fill:#f1f6ff;stroke:#a8c1e8}.tn.c rect.box{fill:#f0faf4;stroke:#9fd2b4}.tn.p rect.box{fill:#f5f6f9;stroke:#b9c0cc}.tn text{fill:#1d2430;font:12px system-ui,sans-serif}.tn text.sub{fill:#5b6676;font-size:10.5px}.tn text.mono{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11.5px}.te{fill:none;stroke:#b3bbc7;stroke-width:1.3}.te.def{stroke-dasharray:3 3}.te.cons{stroke:#9fcfb3}.te.pub{stroke:#9db6e3}.kl{font:10.5px ui-monospace,Menlo,Consolas,monospace;fill:#a24b12}.kl.dlx{fill:#b4530d}.klbg{fill:#fff}.colh{font:600 10px system-ui,sans-serif;fill:#8e98a6;letter-spacing:.6px;text-transform:uppercase}</style>`;
function archSVG() { const M = archModel(); if (!M.queues.length && !M.exchanges.length) return ''; return topoSVG(M, { static: true, style: SVG_STYLE }).svg.replace('<svg ', '<svg width="' + VBW + '" '); }
function reportHTML() {
  return RL.report({ name: S.name, started: S.started || Date.now(), now: Date.now(), svg: archSVG(), files: projectFiles(), parts: EX.map(ex => ({ ex, st: stOf(ex), code: RL.buildProgram(ex, stOf(ex)).src })) });
}
function openDeliverables() {
  const files = projectFiles(), d = doneSet();
  const nM = MANDATORY.filter(id => d.has(id)).length;
  let sel = 0;
  const ov = document.createElement('div'); ov.className = 'overlay';
  ov.innerHTML = `<div class="modal" role="dialog" aria-label="Livrables"><header><h2>Livrables du TP</h2><span class="spacer"></span><button class="btn ghost" data-close>Fermer</button></header>
    <div class="body">
      <div class="summary"><div><b>${nM}/${MANDATORY.length}</b>parties obligatoires</div><div><b>${[...d].filter(id => !MANDATORY.includes(id)).length}</b>extensions validées</div><div><b>${esc(fmtDur(Date.now() - (S.started || Date.now())))}</b>durée</div><div><b>${EX.reduce((a, e) => a + (stOf(e).attempts || 0), 0)}</b>lancements de tests</div></div>
      ${nM < MANDATORY.length ? `<div class="note warn">Le projet est généré à partir des parties validées. Les parties non validées sont remplacées par des TODO qui compilent (le programme lève alors UnsupportedOperationException).</div>` : '<div class="note">Projet Maven prêt à être testé sur un vrai RabbitMQ (voir README.md). Le code a été produit par vos réponses validées dans le simulateur.</div>'}
      <div class="deliv"><ul class="flist">${files.map((f, i) => `<li data-i="${i}"${i === 0 ? ' class="active"' : ''}><span>${esc(f.path.split('/').pop())}</span><span class="dl" data-dl="${i}" title="Télécharger">⬇</span></li>`).join('')}<li data-arch><span>architecture.svg</span><span class="dl" data-dlarch title="Télécharger">⬇</span></li></ul><div id="dprev"></div></div>
    </div>
    <footer><button class="btn" id="d-report">Télécharger le rapport (.html)</button><button class="btn primary" id="d-zip">Télécharger le projet (.zip)</button></footer></div>`;
  document.body.appendChild(ov);
  const prev = () => {
    const box = $('#dprev', ov);
    if (sel === 'arch') { const s = archSVG(); box.innerHTML = s ? `<div style="background:#fbfcfd;border:1px solid var(--line);border-radius:8px;padding:8px">${s.replace(' width="' + VBW + '"', ' style="width:100%;height:auto"')}</div>` : '<div class="note">Validez les parties 02 à 05 pour obtenir l\'architecture.</div>'; return; }
    const f = files[sel]; box.innerHTML = `<pre>${f.path.endsWith('.java') ? f.text.split('\n').map(hl).join('\n') : esc(f.text)}</pre>`;
  };
  prev();
  for (const li of $$('.flist li', ov)) li.onclick = (e) => {
    if (e.target.dataset.dl !== undefined) { const f = files[+e.target.dataset.dl]; download(f.path.split('/').pop(), f.text, 'text/plain'); return; }
    if (e.target.dataset.dlarch !== undefined) { const s = archSVG(); if (s) download('architecture.svg', '<?xml version="1.0" encoding="UTF-8"?>\n' + s, 'image/svg+xml'); return; }
    $$('.flist li', ov).forEach(x => x.classList.remove('active')); li.classList.add('active'); sel = li.dataset.arch !== undefined ? 'arch' : +li.dataset.i; prev();
  };
  const close = () => ov.remove();
  $('[data-close]', ov).onclick = close; ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  const tag = (S.name || 'etudiant').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'etudiant';
  $('#d-zip', ov).onclick = () => { const a = archSVG(); const fl = files.map(f => ({ path: 'orders-rabbitmq/' + f.path, text: f.text })); if (a) fl.push({ path: 'orders-rabbitmq/docs/architecture.svg', text: a }); fl.push({ path: 'orders-rabbitmq/docs/rapport-tp.html', text: reportHTML() }); download(`TP_RabbitMQ_${tag}.zip`, RL.zip(fl), 'application/zip'); track('livrable', null, 'Projet ZIP téléchargé'); };
  $('#d-report', ov).onclick = () => { download(`Rapport_TP_RabbitMQ_${tag}.html`, reportHTML(), 'text/html'); track('livrable', null, 'Rapport téléchargé'); };
}
const fmtDur = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}`; };
function openProfile() {
  const done = EX.filter(e => stOf(e).status === 'done');
  const el = S.started ? Math.max(0, Date.now() - S.started) : 0;
  const mm = Math.floor(el / 60000), ss = Math.floor(el / 1000) % 60;
  const ov = document.createElement('div'); ov.className = 'overlay';
  const rankLine = () => {
    if (isStaffName()) return 'Compte équipe : hors concours';
    if (!ONLINE) return 'Classement disponible en ligne';
    const me = rankData && rankData.me && !rankData.me.staff ? rankData.me : null;
    return me ? `<b>${me.rank}<sup>${me.rank === 1 ? 'er' : 'e'}</sup></b> sur ${rankData.total}` : 'Pas encore classé';
  };
  ov.innerHTML = `<div class="modal narrow rl-profile" role="dialog" aria-label="Mon profil"><header><h2>Mon profil</h2><span class="spacer"></span><button class="btn ghost" data-close>Fermer</button></header><div class="body">
    <div class="pf-head"><span class="pf-av" style="background-image:url(&quot;${avatarURI((dispName() || '?').split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase())}&quot;)"></span>
      <div><div class="pf-name">${esc(dispName() || 'Étudiant')}</div><div class="pf-sub">${isStaffName() ? 'Équipe · hors concours' : 'Participant'}</div></div></div>
    <div class="pf-grid"><div><span>Score</span><b>${totalScore()}</b><small>/ ${MAX_SCORE} pts</small></div><div><span>Classement</span><b class="pf-hidden">Dévoilé à la fin</b></div>
      <div><span>Parties réussies</span><b>${done.length}</b><small>/ ${EX.length}</small></div><div><span>Temps</span><b>${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}</b></div></div>
    <ul class="pf-parts">${EX.map(e => { const st = stOf(e); return `<li class="${st.status === 'done' ? 'ok' : ''}"><span>${e.bonus ? 'B' + e.num.slice(1) : e.num}</span>${esc(e.title.replace('Bonus · ', 'Bonus : '))}<em>${st.status === 'done' ? partScore(e) + ' pts' : isLocked(e) ? 'verrouillée' : st.status === 'in_progress' ? 'en cours' : '—'}</em></li>`; }).join('')}</ul>
    <details class="pf-edit"><summary>Changer de nom</summary><p class="pf-note">Votre progression est conservée. Le nom apparaît dans le classement.</p>
      <div class="pf-row"><input id="pf-name" value="${esc(S.name || '')}" maxlength="60" aria-describedby="pf-err"><button class="btn" id="pf-save">Enregistrer</button></div><div id="pf-err" class="pf-err" aria-live="polite"></div></details>
  </div></div>`;
  document.body.appendChild(ov);
  const close = () => ov.remove();
  $('[data-close]', ov).onclick = close; ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  document.addEventListener('keydown', function esc1(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc1); } });
  const inp = $('#pf-name', ov), err = $('#pf-err', ov);
  inp.oninput = () => { err.textContent = ''; };
  $('#pf-save', ov).onclick = () => {
    const v = inp.value.trim().replace(/\s+/g, ' ');
    if (v.replace(STAFF_RE, '').trim().length < 3) { err.textContent = 'Entrez au moins 3 caractères.'; inp.focus(); return; }
    const old = S.name; S.name = v; save(); track('nom', null, `Nom modifié : ${old} → ${v}`); scheduleSync(100);
    close(); toast('Nom enregistré.'); route();
  };
}
function openAbout() {
  const ov = document.createElement('div'); ov.className = 'overlay';
  ov.innerHTML = `<div class="modal narrow"><header><h2>Le simulateur</h2><span class="spacer"></span><button class="btn ghost" data-close>Fermer</button></header><div class="body">
    <p><b>Rien n'est envoyé à un vrai broker.</b> RabbitLab fonctionne entièrement dans ce fichier, sans réseau.</p>
    <ul><li><b>Broker simulé :</b> moteur déterministe à temps simulé. Il reproduit le routage (default, direct, fanout, topic, headers), les états Ready/Unacked, ACK/NACK/reject, requeue et redelivered, prefetch, déconnexions, durabilité et persistance au redémarrage, publisher confirms, TTL et dead-lettering, ainsi que les erreurs de channel (404, 405, 406…).</li>
    <li><b>Java contrôlé :</b> un analyseur lit un sous-ensemble de Java : déclarations, appels de méthodes, lambdas, try/catch/finally, if/else, opérateurs, et l'API du client Java RabbitMQ utilisée dans le TP. Les erreurs imitent javac et les exceptions du client.</li>
    <li><b>Non pris en charge :</b> boucles, définitions de classes, tableaux, classes anonymes et une grande partie de la bibliothèque standard. Le simulateur l'indique au lieu de faire semblant de compiler.</li>
    <li><b>Tests :</b> chaque test relance votre code dans un broker neuf et vérifie ce qui s'est réellement passé, et non le texte du code.</li>
    <li><b>Livrables :</b> le projet Maven généré utilise le vrai client <code>com.rabbitmq:amqp-client</code> et peut être testé avec un vrai RabbitMQ.</li></ul>
    <p style="color:var(--muted)">Raccourci : <span class="kbd">Ctrl</span> + <span class="kbd">Entrée</span> lance l'exécution principale. La progression est conservée dans ce navigateur.</p>
    <p><button class="btn small" id="b-wipe">Effacer ma progression</button></p></div></div>`;
  document.body.appendChild(ov);
  $('[data-close]', ov).onclick = () => ov.remove(); ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); });
  $('#b-wipe', ov).onclick = () => { if (!confirm('Effacer toute la progression de ce TP dans ce navigateur ?')) return; try { localStorage.removeItem(STORE); } catch (e) { } location.reload(); };
}
function welcome() {
  const ov = document.createElement('div'); ov.className = 'overlay';
  ov.innerHTML = `<div class="modal narrow rl-welcome" role="dialog" aria-label="Bienvenue"><div class="body">
    <img class="wl-logo" alt="" src="${LOGO_URI}"><h2>TP RabbitLab</h2>
    <p>Des questions courtes sur RabbitMQ, pour gagner un maximum de points.</p>
    <label class="f" for="w-name">Votre nom et prénom</label><input class="f" id="w-name" autocomplete="name" placeholder="ex. : Amina El Idrissi" aria-describedby="w-err"><div id="w-err" class="wl-err" aria-live="polite"></div>
    <button class="btn primary wl-go" id="w-go">Commencer</button>
  </div></div>`;
  document.body.appendChild(ov);
  const go = () => { const n = $('#w-name', ov).value.trim().slice(0, 80); if (n.length < 3) { $('#w-name', ov).focus(); $('#w-name', ov).style.borderColor = '#d93025'; $('#w-err', ov).textContent = 'Indiquez votre nom et prénom (3 caractères minimum).'; return; } S.name = n; S.started = Date.now(); save(); ov.remove(); updName(); track('début', null, 'Atelier commencé'); updateGate(); };
  $('#w-go', ov).onclick = go; $('#w-name', ov).addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); }); $('#w-name', ov).addEventListener('input', () => { $('#w-err', ov).textContent = ''; $('#w-name', ov).style.borderColor = ''; });
  setTimeout(() => $('#w-name', ov).focus(), 50);
}
function updName() { if (location.hash.startsWith('#/edit')) return; route(); }
/* ===== séance commune (chrono lancé par l'enseignant) ===== */
let SES = null, sesPrev = null, sesSkew = 0;
const sesNow = () => Date.now() + sesSkew;
function sesState() { if (!SES) return null; if (SES.state === 'waiting' || SES.state === 'paused') return SES.state; return sesNow() >= SES.end ? 'ended' : 'running'; }
const sesBlocked = () => { const st = sesState(); return st === 'waiting' || st === 'ended' || st === 'paused'; };
function pollSession() {
  if (!ONLINE) return;
  fetch('/api/session', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => {
    if (!d || !d.state) return; sesSkew = d.now - Date.now(); SES = d; updateGate();
  }).catch(() => {});
}
const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
function updateGate() {
  const st = sesState();
  if (st !== sesPrev) {
    if (sesPrev === 'waiting' && st === 'running') toast('C’est parti ! Vous avez ' + mmss(SES.end - sesNow()) + '.');
    if (sesPrev === 'ended' && st === 'running') toast('Temps supplémentaire : il reste ' + mmss(SES.end - sesNow()) + '.');
    if (sesPrev === 'paused' && st === 'running') toast('L’atelier reprend.');
    if (st === 'ended' && location.hash.startsWith('#/edit')) { go('#/'); }
    if (st === 'ended') track('fin', null, 'Temps écoulé');
    sesPrev = st;
  }
  let g = $('#rl-gate');
  if (!S.name || !st || st === 'running') { if (g) { g.classList.add('out'); setTimeout(() => g && g.remove(), 300); } return; }
  if (!g) { g = document.createElement('div'); g.id = 'rl-gate'; document.body.appendChild(g); }
  const key = st + (st === 'ended' ? totalScore() : '');
  if (g.dataset.k === key) return; g.dataset.k = key; g.classList.remove('out');
  g.innerHTML = st === 'paused'
    ? `<div class="gate-box"><div class="gate-flag">⏸</div><h2>Atelier en pause</h2><p>Le chrono est arrêté. Il reprendra au signal de l’enseignant.</p><div class="gate-score"><b>${mmss(SES.left)}</b><span>restantes</span></div></div>`
    : st === 'waiting'
    ? `<div class="gate-box"><img alt="" src="${LOGO_URI}"><h2>Bienvenue, ${esc(dispName())}</h2><p>L’atelier n’a pas encore commencé.<br>Il démarrera au signal de l’enseignant.</p><div class="gate-wait"><i></i><i></i><i></i></div></div>`
    : `<div class="gate-box end"><div class="gate-flag">⏱</div><h2>Temps écoulé !</h2><p>L’atelier est terminé. Vos réponses sont enregistrées.</p><div class="gate-score"><b>${totalScore()}</b><span>points</span></div><p class="gate-sm">Le classement est dévoilé à l’écran.</p></div>`;
}
function tick() {
  const el = $('#st-time');
  const st = sesState();
  if (st && st !== sesPrev) updateGate();
  if (!el) return;
  const box = el.parentElement;
  if (st === 'running') { const left = SES.end - sesNow(); el.textContent = mmss(left); box.classList.toggle('rl-late', left < 5 * 60000); box.title = 'Temps restant'; return; }
  if (st === 'waiting') { el.textContent = 'en attente'; return; }
  if (st === 'paused') { el.textContent = mmss(SES.left) + ' ⏸'; return; }
  if (st === 'ended') { el.textContent = 'terminé'; box.classList.add('rl-late'); return; }
  const ms = S.started ? Date.now() - S.started : 0, s = Math.floor(ms / 1000);
  el.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/* ================================================================ site (Exercism-style pages) */
const RES = {
  t1: ['Tutoriel 1 : « Hello World » (Java)', 'https://www.rabbitmq.com/tutorials/tutorial-one-java'],
  t2: ['Tutoriel 2 : Work Queues (Java)', 'https://www.rabbitmq.com/tutorials/tutorial-two-java'],
  t3: ['Tutoriel 3 : Publish/Subscribe (Java)', 'https://www.rabbitmq.com/tutorials/tutorial-three-java'],
  t4: ['Tutoriel 4 : Routing (Java)', 'https://www.rabbitmq.com/tutorials/tutorial-four-java'],
  t5: ['Tutoriel 5 : Topics (Java)', 'https://www.rabbitmq.com/tutorials/tutorial-five-java'],
  t7: ['Tutoriel 7 : Publisher Confirms (Java)', 'https://www.rabbitmq.com/tutorials/tutorial-seven-java'],
  queues: ['Documentation : Queues', 'https://www.rabbitmq.com/docs/queues'],
  confirms: ['Documentation : Consumer Acknowledgements and Publisher Confirms', 'https://www.rabbitmq.com/docs/confirms'],
  consumers: ['Documentation : Consumers', 'https://www.rabbitmq.com/docs/consumers'],
  reliability: ['Documentation : Reliability and Data Safety', 'https://www.rabbitmq.com/docs/reliability'],
  dlx: ['Documentation : Dead Letter Exchanges', 'https://www.rabbitmq.com/docs/dlx'],
  ttl: ['Documentation : Time-to-Live and Expiration', 'https://www.rabbitmq.com/docs/ttl'],
  all: ['Tous les tutoriels RabbitMQ', 'https://www.rabbitmq.com/tutorials']
};
/* Videos: put a file name (in the same folder as this HTML file) or a URL in `src` to show a real video. */
const OLD_LESSONS = {
  p01: { blurb: 'Ouvrir une connexion au broker et un channel.', icon: 'plug', color: '#e8f0ff',
    lesson: ["Une application ne parle pas directement à une autre : elle parle au broker RabbitMQ, avec le protocole AMQP 0-9-1, sur le port 5672.",
      "La Connection est une connexion TCP longue durée vers le broker. L'ouvrir coûte cher : on en ouvre une par application.",
      "Le Channel est une connexion logique légère, ouverte à l'intérieur de la Connection. Toutes les opérations (déclarer, publier, consommer, acquitter) passent par un channel."],
    points: ['ConnectionFactory : décrit où se trouve le broker (hôte, port, identifiants).', 'newConnection() : ouvre la connexion TCP.', 'createChannel() : ouvre un channel dans cette connexion.'],
    example: 'ConnectionFactory factory = new ConnectionFactory();\nfactory.setHost("localhost");\ntry (Connection connection = factory.newConnection();\n     Channel channel = connection.createChannel()) {\n    // ... travail avec le channel\n}',
    res: ['t1', 'all'] },
  p02: { blurb: 'Déclarer la file des paiements avec les bons paramètres.', icon: 'queue', color: '#fff1e6',
    lesson: ["Une queue est une file d'attente gérée par le broker : les messages y restent jusqu'à ce qu'un consumer les prenne.",
      "queueDeclare est idempotente : si la file existe déjà avec les mêmes paramètres, rien ne se passe. Si les paramètres diffèrent, le broker refuse (erreur 406 PRECONDITION_FAILED)."],
    points: ['durable : la file survit au redémarrage du broker.', 'exclusive : la file appartient à la connexion qui l\'a créée et disparaît avec elle.', 'autoDelete : la file est supprimée quand son dernier consumer se désabonne.', 'arguments : options avancées (TTL, dead-letter…), null sinon.'],
    example: 'channel.queueDeclare("nom.de.file", durable, exclusive, autoDelete, arguments);',
    res: ['queues', 't1'] },
  p03: { blurb: 'Publier la première commande dans payment.queue.', icon: 'send', color: '#e9f8ef',
    lesson: ["Le Producer publie toujours sur un exchange, jamais directement dans une queue.",
      "Il existe un exchange par défaut, dont le nom est la chaîne vide \"\". Il route chaque message vers la queue dont le nom est égal à la routing key.",
      "Le corps d'un message est un tableau d'octets : on convertit le texte avec un encodage explicite (UTF-8) pour que les accents arrivent intacts."],
    points: ['basicPublish(exchange, routingKey, propriétés, corps)', 'Exchange par défaut : "" ; routing key = nom de la file.', '"texte".getBytes(StandardCharsets.UTF_8)'],
    example: 'String message = "Bonjour";\nchannel.basicPublish("", "ma.file", null, message.getBytes(StandardCharsets.UTF_8));',
    res: ['t1'] },
  p04: { blurb: 'Recevoir les commandes dans le service de paiement.', icon: 'inbox', color: '#f1ecff',
    lesson: ["Un consumer s'abonne à une queue avec basicConsume. Le broker lui pousse ensuite les messages, un par un, dans un callback.",
      "Les messages publiés avant l'abonnement ne sont pas perdus : ils attendent dans la queue (état Ready). C'est l'un des intérêts de la communication asynchrone : le Producer et le Consumer n'ont pas besoin d'être actifs en même temps."],
    points: ['DeliverCallback : code exécuté à chaque message reçu.', 'delivery.getBody() : le corps (octets) ; à décoder avec le même encodage.', 'autoAck=true : le message est considéré traité dès sa livraison (on verra mieux en partie 06).'],
    example: 'DeliverCallback callback = (consumerTag, delivery) -> {\n    String texte = new String(delivery.getBody(), StandardCharsets.UTF_8);\n    System.out.println("Reçu : " + texte);\n};\nchannel.basicConsume("ma.file", true, callback, consumerTag -> { });',
    res: ['t1', 'consumers'] },
  p05: { blurb: 'Router chaque événement de commande vers les bons services.', icon: 'route', color: '#fff6dc',
    lesson: ["Un exchange reçoit les messages et décide, grâce aux bindings, dans quelles queues les copier.",
      "Un binding relie un exchange à une queue avec une binding key. Le type de l'exchange dit comment comparer la routing key du message à la binding key."],
    points: ['direct : la routing key doit être identique à la binding key.', 'fanout : copie dans toutes les queues liées, la clé est ignorée.', 'topic : clés en mots séparés par des points ; * = exactement un mot, # = zéro ou plusieurs mots.', 'headers : compare les en-têtes du message (x-match = all ou any).'],
    example: 'channel.exchangeDeclare("logs", BuiltinExchangeType.TOPIC, true);\nchannel.queueDeclare("alertes", true, false, false, null);\nchannel.queueBind("alertes", "logs", "*.critical");',
    res: ['t3', 't4', 't5'] },
  p05b: { blurb: 'Choisir le bon type d\'exchange pour quatre besoins.', icon: 'grid', color: '#e6f7f8',
    lesson: ["Chaque type d'exchange répond à un besoin différent : livrer à un destinataire précis, diffuser à tous, filtrer par motif ou filtrer par attributs.",
      "Un message qui ne correspond à aucun binding est abandonné (non routable)."],
    points: ['direct : routage exact (niveau de log, identifiant de service).', 'fanout : diffusion (audit, statistiques).', 'topic : routage hiérarchique (order.eu.fr, order.us.ny).', 'headers : routage sur plusieurs attributs à la fois.'],
    example: '// headers : le binding porte les critères\nchannel.queueBind("q", "docs", "", Map.of("x-match", "all", "format", "pdf"));',
    res: ['t3', 't4', 't5'] },
  p06: { blurb: 'Ne plus perdre de commande quand un service tombe.', icon: 'check', color: '#e9f8ef',
    lesson: ["Avec autoAck=true, le broker oublie le message dès qu'il l'a envoyé : si le consumer plante pendant le traitement, la commande est perdue.",
      "Avec l'acquittement manuel (autoAck=false), le message livré passe à l'état Unacked. Le consumer confirme avec basicAck une fois le traitement terminé. S'il meurt avant, le broker remet le message dans la file et le relivre (redelivered=true)."],
    points: ['basicAck(tag, false) : traité avec succès.', 'basicNack(tag, false, requeue) ou basicReject(tag, requeue) : refusé.', 'requeue=false : le message ne revient pas dans la file (ou part en dead-letter si configuré).', 'Acquitter deux fois le même tag, ou acquitter en autoAck : le broker ferme le channel.'],
    example: 'channel.basicConsume("ma.file", false, (tag, delivery) -> {\n    long deliveryTag = delivery.getEnvelope().getDeliveryTag();\n    // traiter puis :\n    channel.basicAck(deliveryTag, false);\n}, t -> { });',
    res: ['confirms', 't2'] },
  p07: { blurb: 'Garder les commandes après un redémarrage du broker.', icon: 'disk', color: '#eef1f6',
    lesson: ["Par défaut, ce qui est en mémoire du broker disparaît à son redémarrage.",
      "Pour qu'une commande survive, il faut trois choses ensemble : un exchange durable, une queue durable et un message persistant (deliveryMode 2). Une seule manquante suffit à perdre le message."],
    points: ['exchangeDeclare(nom, type, true)', 'queueDeclare(nom, true, …)', 'MessageProperties.PERSISTENT_TEXT_PLAIN à la publication.'],
    example: 'channel.basicPublish("ex", "cle", MessageProperties.PERSISTENT_TEXT_PLAIN, corps);',
    res: ['reliability', 'queues'] },
  p08: { blurb: 'Répartir le travail entre un worker rapide et un lent.', icon: 'scale', color: '#fdeef3',
    lesson: ["Plusieurs consumers sur la même queue se partagent les messages à tour de rôle (round-robin). Mais sans limite, le broker peut envoyer beaucoup de messages à un worker lent pendant que le rapide attend.",
      "basicQos(n) fixe le prefetch : le nombre maximum de messages non acquittés qu'un consumer peut détenir. Avec n = 1, un worker ne reçoit un nouveau message qu'après avoir acquitté le précédent."],
    points: ['basicQos s\'appelle avant basicConsume.', 'Le prefetch ne sert qu\'avec l\'acquittement manuel.'],
    example: 'channel.basicQos(1);\nchannel.basicConsume("taches", false, callback, t -> { });',
    res: ['t2', 'consumers'] },
  p09: { blurb: 'Savoir si le broker a bien pris la commande en charge.', icon: 'shield', color: '#e8f0ff',
    lesson: ["basicPublish ne renvoie rien : le Producer ne sait pas si le broker a vraiment reçu et stocké le message.",
      "Avec les publisher confirms, le broker répond ack (pris en charge) ou nack (refusé). Ce n'est pas l'ACK du consumer : cela ne dit rien du traitement du message."],
    points: ['confirmSelect() : active le mode confirm sur le channel.', 'waitForConfirmsOrDie(ms) : attend ; lève une exception en cas de nack ou de délai dépassé.'],
    example: 'channel.confirmSelect();\nchannel.basicPublish("ex", "cle", null, corps);\nchannel.waitForConfirmsOrDie(5000);',
    res: ['t7', 'confirms'] },
  p10: { blurb: 'Réessayer plus tard, puis isoler les commandes en échec.', icon: 'retry', color: '#fff1e6',
    lesson: ["Un message rejeté sans requeue, ou expiré (TTL), peut être « dead-lettered » : le broker le republie vers l'exchange indiqué par l'argument x-dead-letter-exchange de sa file.",
      "En combinant une file d'attente avec TTL (le délai) qui renvoie vers la file d'origine, on obtient un retry différé. L'en-tête x-death compte les tentatives ; au-delà d'un maximum, on range le message dans une DLQ (dead letter queue)."],
    points: ['x-dead-letter-exchange / x-dead-letter-routing-key : où envoyer le message mort.', 'x-message-ttl : durée de vie (ms) des messages dans la file.', 'x-death : historique des dead-letterings du message.'],
    example: 'Map<String, Object> args = new HashMap<>();\nargs.put("x-dead-letter-exchange", "retry.ex");\nargs.put("x-message-ttl", 10000);\nchannel.queueDeclare("attente", true, false, false, args);',
    res: ['dlx', 'ttl'] },
  p11: { blurb: 'Diagnostiquer et réparer un incident en production.', icon: 'alert', color: '#fdecec',
    lesson: ["En production, un problème de messagerie se voit rarement dans le code : il se voit dans les logs et dans l'état du broker (messages qui s'accumulent, Unacked qui ne baisse pas, channels fermés).",
      "Méthode : lire les logs, formuler une hypothèse, observer le broker pour la confirmer, corriger une seule cause, relancer, recommencer."],
    points: ['Erreurs de routage : une binding key mal écrite ne lève aucune erreur, le message est juste perdu.', 'Erreurs d\'acquittement : PRECONDITION_FAILED – unknown delivery tag.', 'Pertes au redémarrage : exchange, file et message doivent être durables/persistants.'],
    example: '// Aucun nouveau code : relisez, exécutez, observez, corrigez.',
    res: ['reliability', 'confirms'] }
};
const LESSONS = {
  p01: { blurb: 'Producer, broker, Consumer : qui fait quoi.', icon: 'route', color: '#efe9ff',
    lesson: ["Dans une application distribuée, les services ne s'appellent pas directement : ils s'échangent des messages par l'intermédiaire d'un broker, RabbitMQ.",
      "Le Producer envoie (publie) un message. Le broker le reçoit, le range dans une ou plusieurs queues. Le Consumer lit les messages de sa queue et les traite.",
      "La communication est asynchrone : le message attend dans la queue, donc le Producer n'a pas besoin que le Consumer soit disponible au même moment."],
    points: ['Producer : envoie les messages.', 'Broker (RabbitMQ) : reçoit, stocke et distribue.', 'Consumer : lit et traite les messages.', 'Un message peut être copié dans plusieurs queues.'],
    example: 'Order Service (Producer)  →  RabbitMQ  →  Payment Service (Consumer)\n                                  →  Inventory Service (Consumer)', res: ['t1', 'all'] },
  p02: OLD_LESSONS.p01,
  p03: { blurb: 'Comment un message trouve la bonne queue.', icon: 'send', color: '#e9f8ef',
    lesson: ["Le Producer publie toujours sur un exchange, jamais directement dans une queue.",
      "Un binding relie un exchange à une queue avec une binding key. Le message porte une routing key : l'exchange compare la routing key aux binding keys pour choisir les queues.",
      "Il existe un exchange par défaut, dont le nom est la chaîne vide \"\" : il envoie le message dans la queue dont le nom est égal à la routing key."],
    points: ['basicPublish(exchange, routingKey, propriétés, corps)', 'queueBind(queue, exchange, bindingKey)', 'Exchange par défaut : "" ; routing key = nom de la queue.'],
    example: 'channel.basicPublish("", "payment.queue", null, body);\nchannel.queueBind("payment.queue", "orders.exchange", "order.created");', res: ['t3', 't4'] },
  p04: Object.assign({}, OLD_LESSONS.p05b, { points: OLD_LESSONS.p05.points }),
  p05: Object.assign({}, OLD_LESSONS.p02, { points: OLD_LESSONS.p02.points.concat(['Message persistant : MessageProperties.PERSISTENT_TEXT_PLAIN.', 'Pour ne rien perdre au redémarrage : exchange durable + queue durable + message persistant.']) }),
  p06: OLD_LESSONS.p06,
  b1: OLD_LESSONS.p08, b2: OLD_LESSONS.p09, b3: OLD_LESSONS.p10
};
const ICON_PATHS = {
  plug: '<path d="M18 8v8M30 8v8M14 16h20v6a10 10 0 0 1-20 0zM24 32v8" />',
  queue: '<rect x="8" y="17" width="32" height="14" rx="3"/><path d="M15 17v14M22 17v14M29 17v14"/>',
  send: '<path d="M8 24 40 10 30 38 22 27z"/><path d="M22 27 40 10"/>',
  inbox: '<path d="M8 26l5-14h22l5 14v10H8z"/><path d="M8 26h9l2 4h10l2-4h9"/>',
  route: '<circle cx="12" cy="24" r="4"/><circle cx="36" cy="12" r="4"/><circle cx="36" cy="36" r="4"/><path d="M16 24h6l10-10M22 24l10 10"/>',
  grid: '<rect x="9" y="9" width="12" height="12" rx="2"/><rect x="27" y="9" width="12" height="12" rx="2"/><rect x="9" y="27" width="12" height="12" rx="2"/><rect x="27" y="27" width="12" height="12" rx="2"/>',
  check: '<circle cx="24" cy="24" r="15"/><path d="M17 24l5 5 9-10"/>',
  disk: '<ellipse cx="24" cy="13" rx="13" ry="5"/><path d="M11 13v22c0 3 6 5 13 5s13-2 13-5V13M11 24c0 3 6 5 13 5s13-2 13-5"/>',
  scale: '<path d="M24 9v30M14 39h20M10 15h28M10 15l-5 11h10zM38 15l-5 11h10z"/>',
  shield: '<path d="M24 8l14 5v10c0 9-6 15-14 18-8-3-14-9-14-18V13z"/><path d="M18 24l4 4 8-8"/>',
  retry: '<path d="M36 18a13 13 0 1 0 2 10"/><path d="M38 10v9h-9"/>',
  alert: '<path d="M24 9 41 38H7z"/><path d="M24 20v9M24 33v1"/>'
};
const exIcon = (ex, size) => { const L = LESSONS[ex.id] || {}; return `<svg class="exicon" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="24" fill="${L.color || '#eef0f6'}"/><g fill="none" stroke="#3d2f9e" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" transform="translate(4.8 4.8) scale(.8)">${ICON_PATHS[L.icon] || ''}</g></svg>`; };
const TRACK_ICON = (s) => `<svg width="${s}" height="${s}" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 3 57 17.5v29L32 61 7 46.5v-29z" fill="#fff" stroke="#e5532d" stroke-width="3"/><path d="M21 44V20h7v9h8v-9h7v24h-7v-8h-8v8z" fill="#ff6600"/></svg>`;

const statusOf = (ex) => { const st = stOf(ex); if (st.status === 'done') return 'completed'; if (isLocked(ex)) return 'locked'; if (st.status === 'progress') return 'in_progress'; return 'available'; };
const STATUS_FR = { completed: 'Terminé', in_progress: 'En cours', available: 'Disponible', locked: 'Verrouillé' };
const FINAL_MIN = 3;
function isLocked(ex) { return ex === EX[EX.length - 1] && EX.filter(e => e !== ex && stOf(e).status === 'done').length < FINAL_MIN; }
function errorsTotal() { return EX.reduce((a, e) => a + (stOf(e).fails || 0), 0); }
function hintsTotal() { return EX.reduce((a, e) => a + (stOf(e).hints || 0), 0); }
const TROPHIES = [
  { id: 'beginner', name: 'Débutant', metal: '#c98a4b', light: '#f6e3cf', criteria: 'Terminer les niveaux 1 et 2 (parties 01 à 05+).',
    ok: () => EX.filter(e => e.level <= 2).every(e => stOf(e).status === 'done') },
  { id: 'intermediate', name: 'Intermédiaire', metal: '#8d99ab', light: '#e7ebf1', criteria: 'Terminer le niveau 3 (parties 06 à 09).',
    ok: () => EX.filter(e => e.level <= 3).every(e => stOf(e).status === 'done') },
  { id: 'pro', name: 'Pro', metal: '#d9a514', light: '#fbefc4', criteria: 'Réussir l’incident final (partie 11) du premier coup, sans indice.',
    ok: () => { const st = S.ex.p11; return !!st && st.status === 'done' && st.attempts === 1 && !st.hints && EX.every(e => stOf(e).status === 'done'); } }
];
const trophySVG = (t, on) => `<svg viewBox="0 0 120 110" class="tsvg" aria-hidden="true"><g fill="${on ? t.light : '#f1f2f5'}" stroke="${on ? t.metal : '#d7dae0'}" stroke-width="3" stroke-linejoin="round">
  <path d="M38 18h44v22c0 14-10 24-22 24S38 54 38 40z"/><path d="M38 24H24c0 14 6 22 16 24M82 24h14c0 14-6 22-16 24" fill="none"/><path d="M54 64h12v14H54z"/><rect x="40" y="78" width="40" height="10" rx="3"/><rect x="34" y="88" width="52" height="10" rx="3"/></g>
  ${on ? `<text x="60" y="47" text-anchor="middle" font-size="17" font-weight="700" fill="${t.metal}" font-family="system-ui,sans-serif">${t.name[0]}</text><g fill="${t.metal}"><path d="M16 10l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M102 30l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z"/></g>` : ''}</svg>`;

/* ---------------- Exercism-style pages (markup from exercism.org, AGPL-3.0) */
function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
function route() {
  const h = location.hash || '#/';
  const m = h.match(/^#\/(edit|ex)\/(\w+)/);
  const editor = !!(m && m[1] === 'edit');
  document.body.className = 'theme-light user-signed_in' + (editor ? ' namespace-tracks controller-exercises action-edit editor-mode' : ' namespace-tracks controller-tracks action-show');
  if (m && EX.some(e => e.id === m[2])) {
    const ex = EX.find(e => e.id === m[2]);
    if (isLocked(ex)) { const n = EX.filter(e => e !== ex && stOf(e).status === 'done').length; toast(`La dernière partie se débloque après ${FINAL_MIN} parties réussies (encore ${FINAL_MIN - n}).`); go('#/'); return; }
    if (editor) return openEditor(ex.id);
    return renderExPage(ex);
  }
  if (h.startsWith('#/practice')) return renderTrack('practice');
  if (h.startsWith('#/about')) return renderTrack('about');
  return renderTrack('overview');
}
const STAFF_RE = /\s*-\s*test\s*$/i;
const isStaffName = () => STAFF_RE.test(S.name || '');
const dispName = () => String(S.name || '').replace(STAFF_RE, '').trim();
function siteHeader(sec) {
  const ini = (dispName() || '?').split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase() || '?';
  const n = MANDATORY.filter(id => S.ex[id].status === 'done').length;
  const nav = [['overview', 'Parcours', '#/'], ['about', 'À propos', '#/about']];
  return `<header id="site-header"><div class="lg-container container rl-hdr">
    <a class="rl-brand" href="#/"><img alt="" src="${LOGO_URI}"><span>TP RabbitLab</span></a>
    <nav class="rl-nav" role="navigation">${nav.map(([k, l, href]) => `<a class="${k === sec ? 'on' : ''}" href="${href}">${l}</a>`).join('')}</nav>
    <div class="rl-user">
      <span class="rl-stat" title="Parties validées">${n}/${MANDATORY.length}</span><span class="rl-stat" title="Score">★ <strong>${totalScore()}</strong></span>
      <span class="rl-stat rl-time">⏱ <strong id="st-time">00:00</strong></span>
      ${helpBtn()}
      <button type="button" class="c-avatar rl-avatar" data-profile style="background-image:url(&quot;${avatarURI(ini)}&quot;)" title="Mon profil" aria-label="Mon profil : ${esc(dispName() || 'Étudiant')}"></button>
    </div></div></header>`;
}
function helpBtn() { return `<button type="button" class="rl-help${S.help ? ' on' : ''}" data-help title="${S.help ? 'Cliquez pour annuler la demande' : 'Prévenir l’équipe : quelqu’un viendra vous aider'}">✋ <span class="lg">${S.help ? 'Aide demandée · annuler' : 'J’ai besoin d’aide'}</span><span class="sm">${S.help ? 'Annuler' : 'Aide'}</span></button>`; }
function toggleHelp() {
  if (S.help) { S.help = null; track('aide', S.current, 'Demande d’aide annulée'); toast('Demande d’aide annulée.'); }
  else { S.help = { t: Date.now(), part: S.current || null }; track('aide', S.current, 'Demande d’aide'); toast(ONLINE ? 'Demande envoyée : un membre de l’équipe arrive.' : 'Levez la main : un membre de l’équipe arrive.'); }
  save(); scheduleSync(100);
  for (const b of $$('[data-help]')) b.outerHTML = helpBtn();
  for (const b of $$('[data-help]')) b.onclick = toggleHelp;
}
const LV_COLOR = ['', '#002060', '#2e8fb8', '#14b03d', '#bf0000'];
function pathSVG(vertical) {
  const nodes = EX.map((e, i) => ({ e, i }));
  const N = nodes.length;
  let W, H, pts;
  if (vertical) {
    W = 360; H = 70 + N * 92;
    pts = nodes.map((nd, i) => [62 + (i % 2 ? 22 : 0), 52 + i * 92]);
  } else {
    W = 1000; H = 430; const top = Math.ceil(N / 2), xs = (k, c) => 80 + k * (840 / (c - 1));
    pts = nodes.map((nd, i) => i < top ? [xs(i, top), 110 + (i % 2 ? 26 : -6)] : [xs(top - 1 - (i - top), top), 318 + ((i - top) % 2 ? -26 : 6)]);
  }
  const nextPart = EX.find(e => statusOf(e) === 'in_progress') || EX.find(e => statusOf(e) === 'available');
  const doneIdx = EX.reduce((m, e, i) => stOf(e).status === 'done' ? i : m, -1);
  const allDone = EX.every(e => stOf(e).status === 'done');
  const seg = (a, b) => { const [x1, y1] = a, [x2, y2] = b; if (!vertical && Math.abs(y2 - y1) > 120) return `M${x1} ${y1} C${x1 + 90} ${y1} ${x2 + 90} ${y2} ${x2} ${y2}`; const mx = (x1 + x2) / 2, my = (y1 + y2) / 2; return vertical ? `M${x1} ${y1} Q${x1 + (x2 > x1 ? -30 : 30)} ${my} ${x2} ${y2}` : `M${x1} ${y1} Q${mx} ${y1 + (y2 > y1 ? -30 : 30)} ${x2} ${y2}`; };
  let lines = '', dots = '';
  for (let i = 1; i < N; i++) {
    const on = stOf(nodes[i - 1].e).status === 'done' && stOf(nodes[i].e).status === 'done', lv = nodes[i].final ? 4 : nodes[i].e.level;
    lines += `<path d="${seg(pts[i - 1], pts[i])}" fill="none" stroke="${on ? LV_COLOR[lv] : '#d9dce3'}" stroke-width="${on ? 7 : 5}" stroke-linecap="round"${on ? '' : ' stroke-dasharray="2 11"'}/>`;
  }
  const wrap = (t, max) => { const w = t.split(' '), out = ['']; for (const x of w) { if ((out[out.length - 1] + ' ' + x).trim().length > max && out[out.length - 1]) out.push(x); else out[out.length - 1] = (out[out.length - 1] + ' ' + x).trim(); } return out.slice(0, 3); };
  nodes.forEach((nd, i) => {
    const [x, y] = pts[i];
    if (nd.final) {
      const c = allDone ? '#e0a800' : '#c3c8d2';
      dots += `<a href="#/" data-deliv class="rl-node${allDone ? '' : ' locked'}"><title>Projet final : livrables</title><circle cx="${x}" cy="${y}" r="27" fill="${allDone ? '#fff6cc' : '#eef0f4'}" stroke="${c}" stroke-width="4"/><text x="${x}" y="${y + 7}" text-anchor="middle" font-size="22">🏁</text>`
        + (vertical ? `<text class="pl" x="${x + 46}" y="${y + 5}">Projet final</text>` : `<text class="pl" x="${x}" y="${y + 52}" text-anchor="middle">Projet final</text>`) + '</a>';
      return;
    }
    const e = nd.e, s = statusOf(e), col = LV_COLOR[e.level];
    const cur = e === nextPart;
    const fill = s === 'completed' ? col : s === 'locked' ? '#eef0f4' : '#fff', stroke = s === 'locked' ? '#c3c8d2' : col;
    const inner = s === 'completed' ? `<path d="M${x - 9} ${y + 1} l6 6 l12 -13" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`
      : s === 'locked' ? `<g fill="none" stroke="#9aa1ad" stroke-width="2.6"><rect x="${x - 8}" y="${y - 2}" width="16" height="12" rx="2" fill="#9aa1ad"/><path d="M${x - 5} ${y - 2} v-4 a5 5 0 0 1 10 0 v4"/></g>`
      : `<text x="${x}" y="${y + 6}" text-anchor="middle" font-size="${e.bonus ? 15 : 17}" font-weight="800" fill="${col}">${e.bonus ? '★' : e.num}</text>`;
    const ttl = e.bonus ? 'Bonus : ' + e.title.replace('Bonus · ', '') : e.title;
    const lab = wrap(ttl, vertical ? 30 : 15);
    const vl = wrap((e.bonus ? '★ ' : e.num + ' · ') + e.title.replace('Bonus · ', 'Bonus : '), 24);
    const label = vertical ? vl.map((l, k) => `<text class="pl${s === 'locked' ? ' dim' : ''}" x="${x + 44}" y="${y + 5 + (k - (vl.length - 1) / 2) * 18}">${esc(l)}</text>`).join('')
      : lab.map((l, k) => `<text class="pl${s === 'locked' ? ' dim' : ''}" x="${x}" y="${y + 50 + k * 18}" text-anchor="middle">${esc(l)}</text>`).join('');
    dots += `<a href="#/ex/${e.id}" class="rl-node${s === 'locked' ? ' locked' : ''}" data-node="${e.id}" aria-label="Partie ${e.num} · ${esc(e.title)} — ${STATUS_FR[s]}">${cur ? `<circle class="pulse" cx="${x}" cy="${y}" r="30" fill="none" stroke="${col}" stroke-width="3"/>` : ''}<circle cx="${x}" cy="${y}" r="${cur ? 26 : 22}" fill="${fill}" stroke="${stroke}" stroke-width="${cur ? 5 : 4}"/>${inner}${label}</a>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="rl-pathsvg${vertical ? ' v' : ''}" role="img" aria-label="Parcours de l’atelier">${lines}${dots}</svg>`;
}
let rankT = 0, rankData = null, homeVertical = null;
window.addEventListener('resize', () => { if (homeVertical !== null && $('#page-home') && (innerWidth < 760) !== homeVertical) route(); });
function rankHTML() {
  if (!ONLINE) return '<p class="rl-muted">Le classement en direct s’affiche dans la version en ligne de l’atelier.</p>';
  if (!rankData) return '<p class="rl-muted">Chargement du classement…</p>';
  const staffNote = isStaffName() || (rankData.me && rankData.me.staff) ? '<p class="rl-muted"><b>Compte équipe</b> (nom terminé par -test) : vous êtes hors concours et n’apparaissez pas dans le classement.</p>' : '';
  if (!rankData.total) return staffNote + '<p class="rl-muted">Personne n’a encore de points. À vous de jouer !</p>';
  const medal = r => r === 1 ? '🥇' : r === 2 ? '🥈' : r === 3 ? '🥉' : r;
  const me = rankData.me && !rankData.me.staff ? rankData.me : null;
  const row = (x) => `<li class="${me && x.rank === me.rank ? 'me' : ''}"><span class="rk">${medal(x.rank)}</span><span class="nm">${esc(x.name)}${me && x.rank === me.rank ? ' (vous)' : ''}</span><span class="sc">${x.score} pts</span></li>`;
  const inTop = me && rankData.top.some(x => x.rank === me.rank);
  return staffNote + `<ol class="rl-rank">${rankData.top.map(row).join('')}${me && !inTop ? `<li class="gap">…</li>${row(me)}` : ''}</ol><p class="rl-muted">${rankData.total} participant${rankData.total > 1 ? 's' : ''} · à égalité de points, le plus rapide passe devant.</p>`;
}
function loadRank() {
  clearTimeout(rankT);
  if (!ONLINE || !$('#rank-body')) return;
  fetch('/api/ranking?sid=' + encodeURIComponent(S.sid || ''), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => { if (d) rankData = d; const b = $('#rank-body'); if (b) b.innerHTML = rankHTML(); }).catch(() => {}).finally(() => { if ($('#rank-body')) rankT = setTimeout(loadRank, 20000); });
}
function renderTrack(tab) {
  replayState.token++;
  const counts = { completed: 0, in_progress: 0, available: 0, locked: 0 }; EX.forEach(e => counts[statusOf(e)]++);
  const pct = Math.round(1000 * counts.completed / EX.length) / 10;
  const groups = s => EX.filter(e => statusOf(e) === s);
  let main = '';
  if (tab === 'overview' || tab === 'practice') {
    tab = 'overview';
    const next = EX.find(e => statusOf(e) === 'in_progress') || EX.find(e => statusOf(e) === 'available');
    const vertical = innerWidth < 760;
    main = `<div class="rl-home lg-container container">
      <section class="rl-card rl-journey">
        <div class="rl-jhead"><h1>Vous avez fait <em>${String(pct).replace('.', ',')} %</em> du parcours. <span>${pct === 100 ? 'Parcours terminé ! 🏆' : pct ? 'Continuez comme ça ! 🚀' : 'C’est parti ! 🚀'}</span></h1>
          <div class="rl-pbar"><i style="width:${pct}%"></i></div></div>
        <div class="rl-path">${pathSVG(vertical)}</div>
        <div class="rl-legend"><span><i class="d done"></i>Terminée</span><span><i class="d cur"></i>À faire</span><span><i class="d lock"></i>Verrouillée</span><span><b style="color:#bf0000">★</b> Bonus</span><span class="sep">Fais les parties dans l’ordre que tu veux. La dernière s’ouvre après ${FINAL_MIN} parties réussies.</span></div>
      </section>
      <aside class="rl-side">
        <section class="rl-card rl-next">${next ? `<h3>${statusOf(next) === 'in_progress' ? 'Reprendre' : 'Prochaine partie'}</h3><a class="rl-nextlink" href="#/ex/${next.id}"><span class="n" style="background:${LV_COLOR[next.level]}">${next.num}</span><span><b>${esc(next.title)}</b><small>${pointsOf(next)} points · ≈ ${next.minutes} min</small></span><span class="go">→</span></a>` : '<h3>Parcours terminé 🏆</h3><p class="rl-muted">Bravo ! Toutes les parties et tous les bonus sont réussis. Regardez votre place dans le classement.</p>'}</section>
        <section class="rl-card rl-prize"><h3>Récompenses</h3>
          <div class="pz p1"><span class="ic">🥇</span><span><b>1<sup>re</sup> place</b><small>1 mois de ChatGPT Plus</small></span></div>
          <div class="pz"><span class="ic">🥈🥉</span><span><b>2<sup>e</sup> et 3<sup>e</sup> places</b><small>Coupon −50 % sur ChatGPT Plus</small></span></div>
          <p class="rl-muted">Votre score : <b>${totalScore()}</b> / ${MAX_SCORE}. Chaque erreur et chaque indice retirent des points. Le classement sera dévoilé à la fin de l’atelier.</p></section>
      </aside></div>`;
  } else {
    main = `<section class="about-section pb-48 md:pb-64"><div class="lg-container"><div class="inner flex-col md:flex-row">
      <div class="info mb-32 md:mb-0"><div class="c-textual-content --large"><h2>À propos de RabbitMQ</h2>
        <div class="c-react-component c-react-wrapper-common-expander"><div class="c-expander" id="expander"><div class="content">
          <p><a href="https://www.rabbitmq.com/" target="_blank" rel="noreferrer">RabbitMQ</a> est un broker de messages open source : un intermédiaire qui reçoit des messages d'applications productrices, les stocke dans des files et les distribue à des applications consommatrices. Il implémente notamment le protocole AMQP 0-9-1.</p>
          <p>Il sert à faire communiquer des services de manière asynchrone : le Producer dépose un message et continue son travail, sans attendre que le Consumer soit disponible. Les services sont ainsi découplés : on peut en arrêter, en redémarrer ou en ajouter sans casser les autres.</p>
          <p>Le modèle AMQP repose sur quelques objets : l'exchange reçoit les messages, les bindings et les routing keys décident dans quelles queues les copier, et les consumers lisent les queues. La fiabilité vient des acquittements (ACK/NACK), de la durabilité des files, de la persistance des messages et des publisher confirms.</p>
          <p>Cas d'usage typiques : traitement de commandes, envoi d'e-mails et de notifications, répartition de tâches longues entre plusieurs workers, intégration de microservices, absorption des pics de charge.</p>
          <p>Dans ce TP, vous utilisez le client Java officiel <code>com.rabbitmq:amqp-client</code> dans un broker simulé dans le navigateur. Le projet généré à la fin fonctionne avec un vrai RabbitMQ.</p>
        </div></div></div></div></div>
      <pre class="rl"><code>${['ConnectionFactory factory = new ConnectionFactory();', 'factory.setHost("localhost");', '', 'try (Connection c = factory.newConnection();', '     Channel ch = c.createChannel()) {', '    ch.queueDeclare("hello", false, false, false, null);', '    ch.basicPublish("", "hello", null,', '        "Hello, RabbitMQ!".getBytes(StandardCharsets.UTF_8));', '}'].map(hl).join('\n')}</code></pre>
    </div></div></section>
    <section class="exercises-section"><div class="lg-container"><div class="inner"><div class="info">
      <h2><em class="c-underline">${EX.length} parties de questions</em> sur RabbitMQ. De l’architecture au retry avec DLQ.</h2><hr class="c-divider">
      <p>Progressez avec des questions courtes sur chaque notion du cours, puis gagnez des points avec les bonus.</p>
      <div class="exercises">${EX.slice(0, 3).map(e => `<a class="exercise" href="#/ex/${e.id}"><img alt="" class="c-icon c-exercise-icon" src="${exIconURI(e)}"><div class="exercise-info"><h3>${esc(e.title)}</h3><p>${esc((LESSONS[e.id] || {}).blurb || '')}</p></div>${img(IC.chevR, 'action-icon')}</a>`).join('')}</div>
      <a class="c-prominent-link" href="#/"><span>Voir le parcours</span>${img(IC.arrowR)}</a>
    </div></div></div></section>`;
  }
  $('#site').innerHTML = siteHeader(tab) + `<div id="${tab === 'overview' ? 'page-home' : 'page-track-about'}">${main}</div>`;
  if (tab === 'overview') { loadRank(); homeVertical = innerWidth < 760; }
  if ($('#ex-search')) $('#ex-search').oninput = (e) => { const v = e.target.value.toLowerCase().trim(); for (const c of $$('.c-exercise-widget')) c.style.display = !v || c.dataset.title.includes(v) ? '' : 'none'; };
  if ($('#expand-btn')) $('#expand-btn').onclick = () => { const x = $('#expander'); x.classList.toggle('compressed'); $('#expand-btn').textContent = x.classList.contains('compressed') ? 'Lire la suite sur RabbitMQ' : 'Réduire'; };
  bindSite(); window.scrollTo(0, 0);
}
function nodeTip(e) {
  const st = stOf(e), s = statusOf(e), n = e.questions ? e.questions.length : 0;
  const ok = st.results ? st.results.filter(x => x.ok).length : 0;
  const chosen = st.answers ? Object.keys(st.answers).filter(k => { const v = st.answers[k]; return Array.isArray(v) ? v.length : v !== undefined && v !== null && v !== ''; }).length : 0;
  const done = s === 'completed';
  const pct = done ? 100 : n ? Math.round(100 * (st.results ? ok : chosen) / n) : 0;
  const label = done ? `Réussie · ${partScore(e)} / ${pointsOf(e)} pts` : s === 'locked' ? `Verrouillée · s’ouvre après ${FINAL_MIN} parties réussies` : st.results ? `${ok}/${n} bonnes réponses` : chosen ? `${chosen}/${n} réponses choisies` : 'Pas encore commencée';
  const extra = (st.fails || st.hints) ? `<span class="tx">${st.fails || 0} erreur${(st.fails || 0) > 1 ? 's' : ''} · ${st.hints || 0} indice${(st.hints || 0) > 1 ? 's' : ''}</span>` : '';
  return `<b>${e.bonus ? 'Bonus' : 'Partie ' + e.num} · ${esc(e.title.replace('Bonus · ', ''))}</b><div class="tbar ${done ? 'ok' : s === 'locked' ? 'lock' : ''}"><i style="width:${pct}%"></i></div><span class="tl">${label}</span>${extra}`;
}
function bindSite() {
  let tip = $('#rl-tip');
  if (!tip) { tip = document.createElement('div'); tip.id = 'rl-tip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip); }
  tip.classList.remove('on');
  const place = (el) => { const r = el.querySelector('circle:not(.pulse)').getBoundingClientRect(); tip.style.left = Math.min(innerWidth - tip.offsetWidth - 8, Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2)) + 'px'; const top = r.top - tip.offsetHeight - 10; tip.style.top = (top < 8 ? r.bottom + 10 : top) + 'px'; };
  for (const a of $$('[data-node]')) {
    const ex = EX.find(x => x.id === a.dataset.node); if (!ex) continue;
    const show = () => { tip.innerHTML = nodeTip(ex); tip.classList.add('on'); place(a); };
    a.addEventListener('mouseenter', show); a.addEventListener('focus', show);
    a.addEventListener('mouseleave', () => tip.classList.remove('on')); a.addEventListener('blur', () => tip.classList.remove('on'));
  }
  for (const b of $$('[data-profile]')) b.onclick = openProfile;
  for (const b of $$('[data-help]')) b.onclick = toggleHelp;
  for (const a of $$('a[data-deliv]')) a.onclick = (e) => { e.preventDefault(); if (EX.every(x => stOf(x).status === 'done')) openDeliverables(); else toast('Le projet final se débloque quand les 12 parties sont réussies.'); };
  if ($('#h-deliv')) $('#h-deliv').onclick = openDeliverables;
  for (const b of $$('[data-deliv]')) b.onclick = openDeliverables;
  for (const b of $$('[data-about]')) b.onclick = (e) => { e.preventDefault(); openAbout(); };
  tick();
}
function renderExPage(ex) {
  replayState.token++;
  const st = stOf(ex), s = statusOf(ex), L = LESSONS[ex.id] || {};
  const idx = EX.indexOf(ex), prev = EX[idx - 1], next = EX[idx + 1];
  const action = s === 'completed'
    ? `<div class="action-box completed"><div class="action-box-content"><h3>Exercice résolu</h3><p class="mb-12">${st.attempts || 0} lancement${(st.attempts || 0) > 1 ? 's' : ''} des tests, ${st.fails || 0} en échec, ${st.hints || 0} indice${(st.hints || 0) > 1 ? 's' : ''}. Le code de cette partie est intégré au projet.</p><div class="flex gap-12 flex-wrap"><a class="btn-secondary btn-m" href="#/edit/${ex.id}">Rouvrir l'éditeur</a>${next ? `<a class="btn-primary btn-m" href="#/ex/${next.id}">Partie ${next.num} →</a>` : ''}</div></div></div>`
    : `<div class="action-box"><div class="action-box-content"><h3>${s === 'in_progress' ? 'Exercice en cours' : 'Prêt à commencer ?'}</h3><p class="mb-12">${s === 'in_progress' ? `Reprenez là où vous vous êtes arrêté.${st.attempts ? ` ${st.attempts} lancement${st.attempts > 1 ? 's' : ''} des tests jusqu'ici.` : ''}` : 'Lisez le cours ci-contre, puis répondez aux questions.'}</p><a class="btn-primary btn-m" href="#/edit/${ex.id}">${s === 'in_progress' ? 'Continuer les questions' : 'Répondre aux questions'}</a></div></div>`;

  $('#site').innerHTML = siteHeader('overview') + `<div id="page-exercise-show">
    <header class="c-exercise-header"><div class="c-track-breadcrumbs"><div class="lg-container container">
      <a href="#/"><img alt="RabbitMQ" class="c-track-icon" src="${LOGO_URI}"><div class="span">RabbitMQ</div></a><div class="seperator">/</div>
      <a href="#/">Parcours</a><div class="seperator">/</div><div class="exercise-title">${esc(ex.title)}</div></div></div>
      <div class="flex"><div class="content lg-container container flex items-center relative">
        <img alt="${esc(ex.title)}" class="c-icon c-exercise-icon self-start md:self-center" src="${exIconURI(ex)}">
        <div class="flex-grow flex flex-col md:flex-row"><div class="info"><h1>${esc(ex.title)} ${s === 'completed' ? img(IC.check, '', 'Exercice terminé') : ''}</h1>
          <div class="tags mb-16 lg:mb-0"><div class="c-exercise-status-tag ${TAG_CLASS[s]}">${STATUS_FR[s]}</div><div class="c-exercise-type-tag --tutorial">Partie ${ex.num} · ${pointsOf(ex)} pts · ≈ ${ex.minutes} min</div></div></div></div></div></div>
      <div class="lg-container navbar"><div class="tabs"><a class="c-tab selected" href="#/ex/${ex.id}">${img(IC.overview)}<span data-text="Aperçu">Aperçu</span></a></div>
        <div class="c-combo-button"><a class="--primary-segment" href="#/edit/${ex.id}">Répondre aux questions</a></div></div>
    </header>
    <div class="lg-container flex flex-col lg:flex-row">
      <div class="flex-shrink-0 mb-32 lg:mb-0 lg:w-[40%]">
        <div class="bg-backgroundColorA shadow-lg py-20 px-20 rounded-8 mb-16 lg:py-24 lg:px-32">${action}</div>
        <div class="bg-backgroundColorA shadow-lg py-20 px-20 rounded-8 lg:py-24 lg:px-32"><h3 class="text-h5 mb-12">Dans ce parcours</h3>
          <div class="flex flex-col gap-4 rl-mini">${EX.map(e => `<a class="flex items-center gap-12 py-6 px-8 rounded-5${e.id === ex.id ? ' bg-backgroundColorD font-semibold' : ''}" href="#/ex/${e.id}"><span class="c-ed ${ED_CLASS[statusOf(e)]}"></span><span class="font-mono text-14 text-textColor6">${e.num}</span><span>${esc(e.title)}</span></a>`).join('')}</div></div>
      </div>
      <div class="lg:ms-32 lg:w-arbitary flex-grow">
        <section class="instructions c-textual-content --large px-20 lg:px-32 py-20 lg:py-24">
          <h2>Introduction</h2>${(L.lesson || []).map(p => `<p>${esc(p)}</p>`).join('')}
          <h3>À retenir</h3><ul>${(L.points || []).map(p => `<li>${esc(p)}</li>`).join('')}</ul>
          <h3>Exemple</h3><pre class="rl"><code>${(L.example || '').split('\n').map(hl).join('\n')}</code></pre>
          <h2>Instructions</h2><p>${esc(ex.brief)}</p>${ex.scenarioText ? `<p>${esc(ex.scenarioText)}</p>` : ''}
          <h3>Tâches</h3><ol>${ex.goals.map(g => `<li>${esc(g)}</li>`).join('')}</ol>
          <div class="rl-helpcard"><h2>Tu as besoin d’aide ?</h2><p>Clique sur le bouton : un membre de l’équipe vient te voir à ta place.</p>${helpBtn()}</div>
          <div class="source"><hr class="c-divider --small"><h3>Navigation</h3><p>${prev ? `<a href="#/ex/${prev.id}">← ${esc(prev.title)}</a>` : ''}${prev && next ? ' · ' : ''}${next ? `<a href="#/ex/${next.id}">${esc(next.title)} →</a>` : ''}</p></div>
        </section>
      </div>
    </div></div>`;
  bindSite(); window.scrollTo(0, 0);
}
function openEditor(id) {
  if (S.current !== id) { replayState.token++; view.errLine = null; view.hintOpen = false; view.panel = 'instr'; outBuf = []; evBuf = []; errBuf = []; }
  if (S.current !== id || !view.opened) track('ouverture', id, 'Éditeur ouvert'); view.opened = true;
  S.current = id; view.tab = 'ex'; save();
  const ex = cur();
  $('#site').innerHTML = `<div id="app"><div id="page-editor" class="${ex.kind === 'quiz' ? 'rl-quizmode' : ''}">
    <div class="header">
      <a href="#/ex/${ex.id}" class="close-btn">${img(IC.back)}Retour à l'exercice</a>
      <div class="title"><div class="track">RabbitMQ</div><div class="divider">/</div><div class="exercise" id="crumb-part">${esc(ex.title)}</div></div>
      <div class="options">
        <button class="settings-btn" id="tb-reset" title="Redémarrer le broker simulé à vide (le code est conservé)">${img(IC.reset, '', 'Redémarrer le broker')}</button>
        <button class="settings-btn" id="tb-restore" title="Revenir au code de départ">${img(IC.restore, '', 'Code de départ')}</button>
        ${helpBtn()}
        <button class="more-btn" id="b-about" title="Aide : fonctionnement du simulateur">${img(IC.help, '', 'Aide')}</button>
      </div></div>
    <div class="c-split-pane">
      <div class="--split-lhs">
        <div class="c-iteration-pane">
          <div class="tabs" id="tabs"></div>
          <div role="tabpanel" class="--tab-panel"><div class="editor"><div class="rl rl-ws" id="view"></div></div></div>
        </div>
        <footer class="lhs-footer" id="edbar"></footer>
      </div>
      <div class="--split-divider"></div>
      <div class="--split-rhs">
        <div class="tabs" id="ptabs"></div>
        <div id="pview" class="rl-pview"><div id="p-instr" role="tabpanel" class="--tab-panel"></div><div id="p-tests" role="tabpanel" class="--tab-panel"></div><div id="p-results" role="tabpanel" class="--tab-panel"></div><div id="p-broker" role="tabpanel" class="--tab-panel"></div></div>
      </div>
    </div></div></div>`;
  $('#b-about').onclick = openAbout;
  for (const b of $$('[data-help]')) b.onclick = toggleHelp;
  $('#tb-reset').onclick = resetBroker;
  $('#tb-restore').onclick = restoreCode;
  renderCenter(); renderPanel(); window.scrollTo(0, 0);
}
function renderCrumb() { const c = $('#crumb-part'); if (c) c.textContent = cur().title; }
document.addEventListener('keydown', (e) => {
  if (!document.body.classList.contains('editor-mode')) return;
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (e.shiftKey) primaryRun(); else doTests(); }
});

/* ================================================================ suivi enseignant (version en ligne) */
const ONLINE = /^https?:$/.test(location.protocol) && !/^(localhost|127\.)/.test(location.hostname) || /[?&]track=1/.test(location.search);
let syncT = 0, lastSync = 0;
function track(type, part, detail) {
  if (!S) return;
  S.activity = S.activity || [];
  S.activity.push({ t: Date.now(), type, part: part || null, detail: detail || '' });
  if (S.activity.length > 150) S.activity.splice(0, S.activity.length - 150);
  save(); scheduleSync();
}
function scheduleSync(delay) { if (!ONLINE) return; clearTimeout(syncT); syncT = setTimeout(sync, delay == null ? 1200 : delay); }
function summary() {
  const parts = {};
  for (const ex of EX) { const st = stOf(ex); parts[ex.id] = { s: st.status || 'todo', a: st.attempts || 0, f: st.fails || 0, h: st.hints || 0, r: st.runs || 0, d: st.doneAt || 0, ok: st.results ? st.results.filter(x => x.ok).length : 0, n: st.results ? st.results.length : 0 }; }
  return { sid: S.sid, name: S.name || '', started: S.started || 0, now: Date.now(), current: S.current, page: location.hash || '#/',
    mandatoryDone: MANDATORY.filter(id => S.ex[id].status === 'done').length, mandatoryTotal: MANDATORY.length,
    extDone: EX.filter(e => !e.mandatory && S.ex[e.id].status === 'done').length, extTotal: EX.filter(e => !e.mandatory).length,
    errors: errorsTotal(), score: totalScore(), help: S.help || null, trophies: [], visible: document.visibilityState === 'visible',
    parts, activity: (S.activity || []).slice(-150) };
}
function sync() {
  if (!ONLINE || !S || !S.started || !S.sid) return;
  lastSync = Date.now();
  try {
    fetch('/api/track', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(summary()), keepalive: true })
      .then(r => r.status === 200 ? r.json() : null).then(applyServer).catch(() => {});
  } catch (e) { /* hors ligne */ }
}
// corrections de l'enseignant renvoyées par le serveur : nom corrigé, demande d'aide traitée
function applyServer(d) {
  if (!d) return;
  if (d.name && d.name !== S.name) { S.name = d.name; save(); if (!location.hash.startsWith('#/edit')) route(); toast('Votre nom a été corrigé par l’enseignant : ' + dispName()); }
  if (d.helpDone && S.help && S.help.t <= d.helpDone) { S.help = null; save(); for (const b of $$('[data-help]')) b.outerHTML = helpBtn(); for (const b of $$('[data-help]')) b.onclick = toggleHelp; toast('Votre demande d’aide a été prise en charge.'); }
}

/* ================================================================ boot */
function boot() {
  load();
  document.body.innerHTML = '<div id="site"></div>';
  window.addEventListener('hashchange', route);
  route();
  if (!S.sid) { S.sid = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)).replace(/[^\w-]/g, ''); save(); }
  if (!S.started) welcome(); else track('reprise', S.current, 'Page ouverte');
  setInterval(tick, 1000);
  pollSession(); setInterval(() => { if (document.visibilityState === 'visible') pollSession(); }, 5000);
  setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - lastSync > 25000) sync(); }, 5000);
  document.addEventListener('visibilitychange', () => scheduleSync(300));
  window.RabbitLab = { state: () => S, select: (id) => go('#/edit/' + id), run: doRun, test: doTests, live, files: projectFiles, report: reportHTML };
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
