/* ---------------- Exercism-style pages (markup from exercism.org, AGPL-3.0) */
function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
function route() {
  const h = location.hash || '#/';
  const m = h.match(/^#\/(edit|ex)\/(\w+)/);
  const editor = !!(m && m[1] === 'edit');
  document.body.className = 'theme-light user-signed_in' + (editor ? ' namespace-tracks controller-exercises action-edit editor-mode' : ' namespace-tracks controller-tracks action-show');
  if (m && EX.some(e => e.id === m[2])) {
    const ex = EX.find(e => e.id === m[2]);
    if (isLocked(ex)) { toast('Terminez d\'abord la partie 01 pour débloquer les autres exercices.'); go('#/ex/p01'); return; }
    if (editor) return openEditor(ex.id);
    return renderExPage(ex);
  }
  if (h.startsWith('#/practice')) return renderTrack('practice');
  if (h.startsWith('#/about')) return renderTrack('about');
  return renderTrack('overview');
}
function siteHeader(sec) {
  const ini = (S.name || '?').split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase() || '?';
  const n = MANDATORY.filter(id => S.ex[id].status === 'done').length;
  const nav = [['overview', 'Parcours', '#/'], ['practice', 'Exercices', '#/practice'], ['about', 'À propos', '#/about']];
  return `<header id="site-header"><div class="lg-container container">
    <a class="exercism-link xl:block" href="#/"><img alt="RabbitLab" class="c-icon wordmark" src="${WORDMARK_URI}"><img alt="RabbitLab" class="c-icon face" src="${FACE_URI}"></a>
    <nav class="signed-in" role="navigation"><ul>${nav.map(([k, l, href]) => `<li class="nav-element${k === sec ? ' current' : ''}"><a class="nav-element-link nav-element-focusable" href="${href}"><span class="nav-element-label">${l}</span></a></li>`).join('')}</ul></nav>
    <div class="user-section">
      <span class="rl-stat" title="Parcours obligatoire">${n}/${MANDATORY.length} obligatoires</span>
      <span class="rl-stat">⏱ <strong id="st-time">00:00</strong></span>
      <button type="button" class="btn-secondary btn-s" id="h-deliv">${img(IC.download)}<span>Livrables</span></button>
      <div class="c-avatar" style="background-image:url(&quot;${avatarURI(ini)}&quot;)" title="${esc(S.name || 'Étudiant')}"></div>
    </div></div></header>`;
}
function trackHeader(tab) {
  const tabs = [['overview', 'Aperçu', '#/', IC.overview], ['practice', 'Exercices', '#/practice', IC.exercises], ['about', 'À propos de RabbitMQ', '#/about', IC.info]];
  return `<header class="c-track-header"><div class="lg-container container"><div class="flex items-center"><div class="flex-grow w-100">
    <div class="flex items-center relative lg:static">
      <img alt="RabbitMQ" class="c-track-icon me-16 lg:me-20" src="${TRACK_URI}">
      <div class="flex flex-col md:flex-row md:items-center"><div class="text-h1 md:me-24">RabbitMQ</div>
        <div class="students hidden lg:flex items-center">${img(IC.students)}<span>${EX.length} exercices · ${MANDATORY.length} obligatoires</span></div>
        <div class="tags lg:hidden mt-8"><div class="c-tag --practice-mode --compact">${img(IC.practice)}<span>Mode TP</span></div></div></div>
    </div>
    <div class="tabs overflow-x-auto">${tabs.map(([k, l, href, ic]) => `<a class="c-tab-2${k === tab ? ' selected' : ''}" href="${href}">${img(ic)}<span>${l}</span></a>`).join('')}</div>
  </div>
  <div class="mr-84 hidden lg:flex items-center ml-auto"><div class="tags mr-32"><div class="c-tag --practice-mode --compact">${img(IC.practice)}<span>Mode TP · exécution simulée</span></div></div></div>
  </div></div></header>`;
}
function renderTrack(tab) {
  replayState.token++;
  const counts = { completed: 0, in_progress: 0, available: 0, locked: 0 }; EX.forEach(e => counts[statusOf(e)]++);
  const pct = Math.round(1000 * counts.completed / EX.length) / 10;
  const groups = s => EX.filter(e => statusOf(e) === s);
  let main = '';
  if (tab === 'overview') {
    const next = EX.find(e => statusOf(e) === 'in_progress') || EX.find(e => statusOf(e) === 'available');
    main = `<article class="summary-article"><div class="lg-container container">
      <div class="lhs">
        <section class="progress-chart mb-24">
          <h2>Vous avez fait <em>${String(pct).replace('.', ',')} %</em> du parcours RabbitMQ. <strong>${pct === 100 ? 'Parcours terminé ! 🏆' : pct ? 'Continuez comme ça ! 🚀' : 'C\'est parti ! 🚀'}</strong></h2>
          <div class="c-progress"><div class="bar" style="width: ${pct}%"></div><img alt="RabbitMQ" class="c-track-icon" src="${TRACK_URI}"><div class="completed-icon">${img(IC.check, 'completed', 'Terminé')}</div></div>
          <div class="c-react-component c-react-wrapper-student-exercise-status-chart"><div class="exercises">${EX.map(e => `<a href="#/ex/${e.id}" class="c-ed ${ED_CLASS[statusOf(e)]} --practice" title="Partie ${e.num} · ${esc(e.title)} — ${STATUS_FR[statusOf(e)]}"></a>`).join('')}</div></div>
          <div class="key">${['completed', 'in_progress', 'available', 'locked'].map(s => `<div class="item"><div class="c-ed ${ED_CLASS[s]}"></div><div class="status">${STATUS_FR[s]}</div><div class="count">${counts[s]}</div></div>`).join('')}<div class="item total"><div class="status">Total des exercices</div><div class="count">${EX.length}</div></div></div>
        </section>
        <div class="stats-boxes">${[['completed', counts.completed > 1 ? 'Exercices terminés' : 'Exercice terminé'], ['in_progress', 'Exercices en cours'], ['available', counts.available > 1 ? 'Exercices disponibles' : 'Exercice disponible']].map(([s, l]) => `<a class="stats-box" href="#/practice?s=${s}"><div class="info"><div class="count">${counts[s]}</div><h3>${l}</h3><div class="icons">${groups(s).slice(0, 5).map(e => `<img alt="${esc(e.title)}" class="c-icon c-exercise-icon" src="${exIconURI(e)}">`).join('')}</div></div>${img(IC.chevR, 'action-icon')}</a>`).join('')}</div>
        <section class="trophy-cabinet" id="trophy-cabinet">
          <h2 class="text-h4 mb-2 text-center">Vitrine des trophées RabbitMQ</h2>
          <p class="text-p-base text-textColor6 mb-20 text-center">Le niveau dépend de ce que vous terminez et du nombre de tests échoués (actuellement <strong>${errorsTotal()}</strong>).</p>
          <div class="c-react-component c-react-wrapper-track-trophies"><div class="trophies rl-trophies">${TROPHIES.map(t => { const on = t.ok(); return `<div class="trophy ${on ? 'acquired' : 'not-acquired'}" title="${esc(t.criteria)}"><div class="icon"><img alt="" width="128" height="128" class="c-icon" src="${trophyURI(t, true)}"></div><div class="title">${on ? t.name : 'Verrouillé · ' + t.name}</div></div>`; }).join('')}</div></div>
          <ul class="text-p-base list-disc ml-20 mt-20 rl-crit">${TROPHIES.map(t => `<li class="mb-2"><strong>${t.name} :</strong> ${esc(t.criteria)}</li>`).join('')}</ul>
        </section>
      </div>
      <div class="rhs flex flex-col gap-32">
        <section><h3 class="text-h4 mb-12">${next && statusOf(next) === 'in_progress' ? 'Reprendre…' : 'Prochain exercice…'}</h3>
          ${next ? `<a class="flex items-start bg-backgroundColorA px-16 py-12 shadow-base hover:shadow-smZ1 rounded-5 mb-8" href="#/ex/${next.id}"><img alt="" class="me-8 h-[32px] w-[32px] rounded-circle" src="${exIconURI(next)}"><div class="flex flex-col mr-auto"><h5 class="text-h6">${esc(next.title)}</h5><div class="text-textColor6 leading-150">Partie ${next.num} · ≈ ${next.minutes} min</div></div></a>` : '<p class="text-p-base">Toutes les parties sont terminées. Bravo !</p>'}
          <a class="c-prominent-link mb-12 --with-bg" href="#/practice"><span>Voir tous les exercices</span>${img(IC.arrowR)}</a></section>
        <section><h3 class="text-h4 mb-6">Livrables…</h3><p class="text-p-base text-textColor6 mb-12">Le projet Maven et le rapport sont générés à partir des parties terminées.</p><button type="button" class="btn-primary btn-m" data-deliv>Ouvrir les livrables</button></section>
        <section><h3 class="text-h4 mb-6">Bloqué ? Explorez la documentation…</h3><ul class="text-p-base list-disc ml-20">
          <li class="mb-2"><a href="#/about">À propos de RabbitMQ</a></li>
          <li class="mb-2"><a href="https://www.rabbitmq.com/tutorials/tutorial-one-java" target="_blank" rel="noopener">Tutoriels officiels (Java)</a></li>
          <li class="mb-2"><a href="#" data-about>Comment fonctionne le simulateur</a></li></ul></section>
      </div></div></article>`;
  } else if (tab === 'practice') {
    const q = new URLSearchParams((location.hash.split('?')[1]) || ''); const filt = q.get('s') || 'all';
    const tabBtn = (k, l, n) => `<a href="#/practice${k === 'all' ? '' : '?s=' + k}" class="c-tab${filt === k ? ' selected' : ''}">${k === 'all' ? '' : `<div class="c-ed ${ED_CLASS[k]}"></div>`}<span data-text="${l}">${l}</span><div class="count">${n}</div></a>`;
    const widget = (e) => { const s = statusOf(e); return `<a class="c-exercise-widget --${s === 'completed' ? 'completed' : s === 'in_progress' ? 'started' : s} --interactive" href="#/ex/${e.id}" data-title="${esc((e.title + ' ' + e.num).toLowerCase())}"><img alt="" class="c-icon c-exercise-icon" src="${exIconURI(e)}"><div class="--info"><div class="--title">${esc(e.title)}</div><div class="--data"><div class="c-exercise-status-tag ${TAG_CLASS[s]} --small">${STATUS_FR[s]}</div><div class="c-exercise-type-tag ${e.mandatory ? '--tutorial' : '--concept'} --small">${e.mandatory ? 'Obligatoire' : 'Extension'}</div></div><div class="--blurb">Partie ${e.num} · ${esc((LESSONS[e.id] || {}).blurb || '')}</div></div></a>`; };
    main = `<article class="content"><header class="page-header"><div class="lg-container container flex-col sm:flex-row">
        <img alt="" class="c-icon graphic mb-16 md:mb-0" src="${TRACK_URI}">
        <div class="info text-center sm:text-start"><h1>Les exercices RabbitMQ</h1><p>Un seul projet fil rouge : le système de commandes d'une boutique. Terminez la partie 01 pour débloquer la suite.</p></div></div></header>
      <section class="exercises"><div class="c-react-component c-react-wrapper-student-exercise-list"><div class="lg-container container">
        <div class="c-search-bar"><input class="--search" placeholder="Rechercher par titre" type="text" id="ex-search"></div>
        <div class="tabs">${tabBtn('all', 'Tous les exercices', EX.length)}${tabBtn('completed', 'Terminés', counts.completed)}${tabBtn('in_progress', 'En cours', counts.in_progress)}${tabBtn('available', 'Disponibles', counts.available)}${tabBtn('locked', 'Verrouillés', counts.locked)}</div>
        <div class="exercises grid-cols-1 md:grid-cols-2">${EX.filter(e => filt === 'all' || statusOf(e) === filt).map(widget).join('')}</div>
      </div></div></section></article>`;
  } else {
    main = `<section class="about-section pb-48 md:pb-64"><div class="lg-container"><div class="inner flex-col md:flex-row">
      <div class="info mb-32 md:mb-0"><div class="c-textual-content --large"><h2>À propos de RabbitMQ</h2>
        <div class="c-react-component c-react-wrapper-common-expander"><div class="c-expander compressed" id="expander"><div class="content">
          <p><a href="https://www.rabbitmq.com/" target="_blank" rel="noreferrer">RabbitMQ</a> est un broker de messages open source : un intermédiaire qui reçoit des messages d'applications productrices, les stocke dans des files et les distribue à des applications consommatrices. Il implémente notamment le protocole AMQP 0-9-1.</p>
          <p>Il sert à faire communiquer des services de manière asynchrone : le Producer dépose un message et continue son travail, sans attendre que le Consumer soit disponible. Les services sont ainsi découplés : on peut en arrêter, en redémarrer ou en ajouter sans casser les autres.</p>
          <p>Le modèle AMQP repose sur quelques objets : l'exchange reçoit les messages, les bindings et les routing keys décident dans quelles queues les copier, et les consumers lisent les queues. La fiabilité vient des acquittements (ACK/NACK), de la durabilité des files, de la persistance des messages et des publisher confirms.</p>
          <p>Cas d'usage typiques : traitement de commandes, envoi d'e-mails et de notifications, répartition de tâches longues entre plusieurs workers, intégration de microservices, absorption des pics de charge.</p>
          <p>Dans ce TP, vous utilisez le client Java officiel <code>com.rabbitmq:amqp-client</code> dans un broker simulé dans le navigateur. Le projet généré à la fin fonctionne avec un vrai RabbitMQ.</p>
        </div><button type="button" id="expand-btn">Lire la suite sur RabbitMQ</button></div></div></div></div>
      <pre class="rl"><code>${['ConnectionFactory factory = new ConnectionFactory();', 'factory.setHost("localhost");', '', 'try (Connection c = factory.newConnection();', '     Channel ch = c.createChannel()) {', '    ch.queueDeclare("hello", false, false, false, null);', '    ch.basicPublish("", "hello", null,', '        "Hello, RabbitMQ!".getBytes(StandardCharsets.UTF_8));', '}'].map(hl).join('\n')}</code></pre>
    </div></div></section>
    <section class="exercises-section"><div class="lg-container"><div class="inner"><div class="info">
      <h2><em class="c-underline">${EX.length} exercices pratiques</em> sur RabbitMQ. De la connexion au retry avec DLQ.</h2><hr class="c-divider">
      <p>Progressez avec des exercices qui testent votre compréhension des concepts dans un broker simulé.</p>
      <div class="exercises">${EX.slice(0, 3).map(e => `<a class="exercise" href="#/ex/${e.id}"><img alt="" class="c-icon c-exercise-icon" src="${exIconURI(e)}"><div class="exercise-info"><h3>${esc(e.title)}</h3><p>${esc((LESSONS[e.id] || {}).blurb || '')}</p></div>${img(IC.chevR, 'action-icon')}</a>`).join('')}</div>
      <a class="c-prominent-link" href="#/practice"><span>Voir tous les exercices RabbitMQ</span>${img(IC.arrowR)}</a>
    </div></div></div></section>`;
  }
  $('#site').innerHTML = siteHeader(tab) + `<div id="${tab === 'overview' ? 'page-track-show' : tab === 'practice' ? 'page-exercises-index' : 'page-track-about'}">${trackHeader(tab)}${main}</div>`;
  if ($('#ex-search')) $('#ex-search').oninput = (e) => { const v = e.target.value.toLowerCase().trim(); for (const c of $$('.c-exercise-widget')) c.style.display = !v || c.dataset.title.includes(v) ? '' : 'none'; };
  if ($('#expand-btn')) $('#expand-btn').onclick = () => { const x = $('#expander'); x.classList.toggle('compressed'); $('#expand-btn').textContent = x.classList.contains('compressed') ? 'Lire la suite sur RabbitMQ' : 'Réduire'; };
  bindSite(); window.scrollTo(0, 0);
}
function bindSite() {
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
    : `<div class="action-box"><div class="action-box-content"><h3>${s === 'in_progress' ? 'Exercice en cours' : 'Prêt à commencer ?'}</h3><p class="mb-12">${s === 'in_progress' ? `Reprenez là où vous vous êtes arrêté.${st.attempts ? ` ${st.attempts} lancement${st.attempts > 1 ? 's' : ''} des tests jusqu'ici.` : ''}` : 'Lisez le cours ci-contre, puis ouvrez l\'éditeur. Le code s\'exécute dans un broker simulé dans le navigateur.'}</p><a class="btn-primary btn-m" href="#/edit/${ex.id}">${s === 'in_progress' ? 'Continuer dans l\'éditeur' : 'Commencer dans l\'éditeur'}</a></div></div>`;
  const videos = (L.videos || []).map(v => v.src
    ? `<figure class="rl-video"><video controls preload="none" src="${esc(v.src)}"></video><figcaption>${esc(v.title)}</figcaption></figure>`
    : `<figure class="rl-video"><div class="rl-vph">${img(IC.play)}<span>Vidéo à venir</span></div><figcaption>${esc(v.title)}</figcaption></figure>`).join('');
  $('#site').innerHTML = siteHeader('practice') + `<div id="page-exercise-show">
    <header class="c-exercise-header"><div class="c-track-breadcrumbs"><div class="lg-container container">
      <a href="#/"><img alt="RabbitMQ" class="c-track-icon" src="${TRACK_URI}"><div class="span">RabbitMQ</div></a><div class="seperator">/</div>
      <a href="#/practice">Exercices</a><div class="seperator">/</div><div class="exercise-title">${esc(ex.title)}</div></div></div>
      <div class="flex"><div class="content lg-container container flex items-center relative">
        <img alt="${esc(ex.title)}" class="c-icon c-exercise-icon self-start md:self-center" src="${exIconURI(ex)}">
        <div class="flex-grow flex flex-col md:flex-row"><div class="info"><h1>${esc(ex.title)} ${s === 'completed' ? img(IC.check, '', 'Exercice terminé') : ''}</h1>
          <div class="tags mb-16 lg:mb-0"><div class="c-exercise-status-tag ${TAG_CLASS[s]}">${STATUS_FR[s]}</div><div class="c-exercise-type-tag ${ex.mandatory ? '--tutorial' : '--concept'}">${ex.mandatory ? 'Exercice obligatoire' : 'Extension'} · Partie ${ex.num} · ≈ ${ex.minutes} min</div></div></div></div></div></div>
      <div class="lg-container navbar"><div class="tabs"><a class="c-tab selected" href="#/ex/${ex.id}">${img(IC.overview)}<span data-text="Aperçu">Aperçu</span></a></div>
        <div class="c-combo-button"><a class="--primary-segment" href="#/edit/${ex.id}">Ouvrir dans l'éditeur</a></div></div>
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
          <h2>Vidéos</h2><div class="rl-videos">${videos}</div>
          <h2>Ressources</h2><ul>${(L.res || []).map(k => RES[k] ? `<li><a href="${RES[k][1]}" target="_blank" rel="noreferrer">${esc(RES[k][0])}</a></li>` : '').join('')}</ul>
          <div class="source"><hr class="c-divider --small"><h3>Navigation</h3><p>${prev ? `<a href="#/ex/${prev.id}">← ${esc(prev.title)}</a>` : ''}${prev && next ? ' · ' : ''}${next ? `<a href="#/ex/${next.id}">${esc(next.title)} →</a>` : ''}</p></div>
        </section>
      </div>
    </div></div>`;
  bindSite(); window.scrollTo(0, 0);
}
function openEditor(id) {
  if (S.current !== id) { replayState.token++; view.errLine = null; view.hintOpen = false; view.panel = 'instr'; outBuf = []; evBuf = []; errBuf = []; }
  S.current = id; view.tab = 'ex'; save();
  const ex = cur();
  $('#site').innerHTML = `<div id="app"><div id="page-editor">
    <div class="header">
      <a href="#/ex/${ex.id}" class="close-btn">${img(IC.back)}Retour à l'exercice</a>
      <div class="title"><div class="track">RabbitMQ</div><div class="divider">/</div><div class="exercise" id="crumb-part">${esc(ex.title)}</div></div>
      <div class="options">
        <button class="settings-btn" id="tb-reset" title="Redémarrer le broker simulé à vide (le code est conservé)">${img(IC.reset, '', 'Redémarrer le broker')}</button>
        <button class="settings-btn" id="tb-restore" title="Revenir au code de départ">${img(IC.restore, '', 'Code de départ')}</button>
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
  $('#tb-reset').onclick = resetBroker;
  $('#tb-restore').onclick = restoreCode;
  renderCenter(); renderPanel(); window.scrollTo(0, 0);
}
function renderCrumb() { const c = $('#crumb-part'); if (c) c.textContent = cur().title; }
document.addEventListener('keydown', (e) => {
  if (!document.body.classList.contains('editor-mode')) return;
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (e.shiftKey) primaryRun(); else doTests(); }
});
