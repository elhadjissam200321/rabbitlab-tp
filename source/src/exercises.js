/* RabbitLab — the TP: one continuous project (order system), 11 parts.
 * Every check runs the student's code in the simulator and inspects what actually happened. */
(function (G) {
'use strict';
const RL = G.RL = G.RL || {};
const { Session } = RL;
const Q = RL.q;

/* ------------------------------------------------------------------ shared pieces */
const CONN = [
  'ConnectionFactory factory = new ConnectionFactory();',
  'factory.setHost("localhost");',
  'Connection connection = factory.newConnection();',
  'Channel channel = connection.createChannel();'
];
const ctxLines = (extra) => CONN.concat(extra || []).map(l => '~' + l);
const NAMES = { 'payment.queue': 'PaymentConsumer', 'inventory.queue': 'InventoryConsumer', 'notification.queue': 'NotificationConsumer' };
const RULES = {
  processPayment: (m) => /INVALID/.test(m) ? { exc: 'InvalidOrderException', msg: 'invalid order: ' + m } : {},
  updateStock: () => ({}),
  sendNotification: () => ({ duration: 400 }),
  chargeCard: (m, d, s) => {
    const k = d ? d.msg.mid : m; const n = (s.attempts.get(k) || 0) + 1; s.attempts.set(k, n);
    if (/INVALID/.test(m)) return { exc: 'PermanentFailureException', msg: 'card refused' };
    if (/DOWN/.test(m)) return { exc: 'TemporaryFailureException', msg: 'payment gateway timeout' };
    if (/TEMP/.test(m) && n === 1) return { exc: 'TemporaryFailureException', msg: 'payment gateway timeout' };
    return {};
  }
};
const session = (extra) => new Session(Object.assign({ rules: RULES, consumerNames: NAMES }, extra || {}));
const T = (name, ok, msg) => ({ name, ok: !!ok, msg: ok ? '' : msg });
const SKIP = (name, msg) => ({ name, ok: false, skip: true, msg: msg || 'Non évalué : corrigez d\'abord le test précédent.' });
const fill = (line, ans) => line.replace(/\[\[(\w+)\]\]/g, (m, id) => (ans && ans[id] !== undefined ? ans[id] : ''));
const short = (label) => { const m = /#\d+/.exec(label || ''); return m ? m[0] : label; };
const delivered = (s, queue) => Q.events(s, 'deliver', e => e.queue === queue).map(e => short(e.label));
const errorsOf = (s) => Q.errors(s);

/* program building --------------------------------------------------- */
function buildBlanks(ex, st) {
  const lines = [], map = [];
  ex.template.forEach((raw, i) => { const ctx = raw.startsWith('~'); lines.push(fill(ctx ? raw.slice(1) : raw, st.answers)); map.push({ kind: 'tpl', i }); });
  return { src: lines.join('\n'), map };
}
function buildOrder(ex, st) {
  const lines = [], map = [];
  (ex.prefix || []).forEach((raw, i) => { const ctx = raw.startsWith('~'); lines.push(fill(ctx ? raw.slice(1) : raw, st.answers)); map.push({ kind: 'prefix', i }); });
  st.order.forEach(id => { const b = ex.blocks.find(x => x.id === id); lines.push(fill(b.code, st.answers)); map.push({ kind: 'block', id }); });
  (ex.suffix || []).forEach((raw, i) => { lines.push(fill(raw.replace(/^~/, ''), st.answers)); map.push({ kind: 'suffix', i }); });
  return { src: lines.join('\n'), map };
}
function buildEditor(ex, st) {
  const pre = ex.prelude || [];
  return { src: pre.concat([st.code]).join('\n'), map: null, offset: pre.length };
}
RL.buildProgram = (ex, st) => ex.kind === 'order' ? buildOrder(ex, st) : ex.kind === 'editor' ? buildEditor(ex, st) : ex.kind === 'builder' ? builderProgram(st.model) : buildBlanks(ex, st);

/* French explanation of an error --------------------------------------- */
RL.explain = function (err) {
  if (!err) return '';
  const m = err.msg || '';
  if (err.kind === 'compile') {
    let x;
    if ((x = /symbol:\s+class (\w+)/.exec(m))) return `La classe ${x[1]} est inconnue à cet endroit : il manque l'import correspondant.`;
    if ((x = /symbol:\s+variable (\w+)/.exec(m))) return `« ${x[1]} » est utilisé alors qu'il n'est pas (encore) déclaré. Vérifiez l'ordre des instructions et l'orthographe.`;
    if ((x = /symbol:\s+method (\w+)[\s\S]*location: variable (\w+) of type (\w+)/.exec(m))) return `${x[3]} ne possède pas de méthode « ${x[1]} ». Vérifiez le nom exact dans l'API du client Java RabbitMQ.`;
    if ((x = /symbol:\s+method (\w+)/.exec(m))) return `La méthode « ${x[1]} » n'existe pas ici.`;
    if ((x = /method (\w+) in .* cannot be applied to given types;\s*required: (.*)\s*found:\s*(.*)/.exec(m))) return `Les arguments de ${x[1]}() ne correspondent pas à sa signature.\nAttendu : ${x[2].trim()}\nReçu : ${x[3].trim()}`;
    if (/incompatible types/.test(m)) return 'Types incompatibles : ' + m.replace('incompatible types: ', '');
    if (/already defined/.test(m)) return 'Une variable est déclarée deux fois.';
    if (/not a statement/.test(m)) return "Cette ligne n'est pas une instruction Java valide.";
    if (/<identifier> expected/.test(m)) return "Erreur de syntaxe : un nom est attendu à cet endroit. Un champ à compléter est peut-être encore vide.";
    if (/expected/.test(m)) return 'Erreur de syntaxe : ' + m + '.';
    return 'Erreur de compilation : ' + m;
  }
  if (err.kind === 'limit') return m;
  let x;
  if (/UnknownHostException/.test(m)) return "L'hôte est introuvable : dans ce TP, le broker écoute sur la machine locale (localhost).";
  if (/ConnectException/.test(m)) return 'Connexion refusée : le broker écoute sur le port AMQP par défaut (5672).';
  if (/AuthenticationFailure/.test(m)) return 'Identifiants refusés par le broker.';
  if ((x = /NOT_FOUND - no exchange '([^']*)'/.exec(m))) return `L'exchange « ${x[1]} » n'existe pas : le broker a fermé le channel.`;
  if ((x = /NOT_FOUND - no queue '([^']*)'/.exec(m))) return `La file « ${x[1]} » n'existe pas : le broker a fermé le channel.`;
  if ((x = /inequivalent arg '([^']+)' for (queue|exchange) '([^']*)'/.exec(m))) return `${x[2] === 'queue' ? 'La file' : "L'exchange"} « ${x[3]} » existe déjà avec une autre valeur de « ${x[1]} ». Un objet existant ne peut pas être redéclaré différemment : utilisez « Réinitialiser » pour repartir d'un broker vide.`;
  if ((x = /invalid arg '([^']+)'.*unacceptable_type,(\w+)/.exec(m))) return `L'argument « ${x[1]} » a un type refusé par le broker (${x[2] === 'longstr' ? 'une chaîne' : x[2]}). Vérifiez s'il attend un nombre ou une chaîne.`;
  if (/Key x-dead-letter-exchange should be defined/.test(m)) return 'x-dead-letter-routing-key exige aussi x-dead-letter-exchange.';
  if (/RESOURCE_LOCKED/.test(m)) return "La file est exclusive : seule la connexion qui l'a déclarée peut l'utiliser.";
  if (/ACCESS_REFUSED - operation not permitted on the default exchange/.test(m)) return "L'exchange par défaut (« ») ne peut être ni déclaré ni lié : il relie automatiquement chaque file à son propre nom.";
  if (/unknown delivery tag/.test(m)) return 'Accusé de réception pour un message inconnu (ou déjà acquitté) : le broker a fermé le channel.';
  if (/AlreadyClosedException/.test(m)) return 'Le channel était déjà fermé par une erreur précédente : ' + (/reply-text=([^,]+)/.exec(m) || ['', ''])[1];
  if (/Confirms not selected/.test(m)) return "waitForConfirmsOrDie() n'est possible qu'après confirmSelect().";
  if (/nacks received/.test(m)) return 'Le broker a refusé (nack) au moins une publication.';
  if (/NullPointerException/.test(m)) return 'Une valeur null est utilisée comme un objet.';
  if (/COMMAND_INVALID - unknown exchange type/.test(m)) return "Type d'exchange inconnu.";
  return 'Exception : ' + m.split('\n')[0];
};

/* ------------------------------------------------------------------ Part 05 builder */
function builderLines(model) {
  const L = [];
  for (const x of model.exchanges) L.push(`channel.exchangeDeclare("${x.name}", BuiltinExchangeType.${x.type.toUpperCase()}, ${x.durable});`);
  for (const q of model.queues) L.push(`channel.queueDeclare("${q.name}", ${q.durable}, false, false, null);`);
  for (const b of model.bindings) L.push(`channel.queueBind("${b.q}", "${b.ex}", "${b.key}");`);
  return L;
}
function builderProgram(model) {
  const lines = CONN.concat(['']).concat(builderLines(model));
  return { src: lines.join('\n'), map: null };
}
RL.builderLines = builderLines;

const P05_EVENTS = [['order.created', 'Commande #5001 créée'], ['order.cancelled', 'Commande #5002 annulée'], ['order.shipped', 'Commande #5003 expédiée'], ['order.refunded', 'Commande #5004 remboursée']];
const P05_EXPECT = { PaymentConsumer: ['#5001'], InventoryConsumer: ['#5001', '#5002'], NotificationConsumer: ['#5001', '#5002', '#5003', '#5004'] };
function runBuilder(model, s) {
  s = s || session();
  const p = builderProgram(model);
  const r = s.run(p.src, { label: 'RabbitConfig' });
  const sinks = {};
  if (r.ok) {
    for (const [cons, q] of Object.entries(model.consumers)) if (q && s.b.queues.has(q)) sinks[cons] = s.sink(q, cons);
    if (model.target) for (const [k, txt] of P05_EVENTS) s.b.publish(s.harnessChannel(), model.target, k, { deliveryMode: 2 }, RL.encode(txt, 'UTF-8'), { from: 'OrderProducer' });
    s.advance();
  }
  return { s, r, sinks };
}

/* ------------------------------------------------------------------ canonical producer for part 04 */
const P04_PRODUCER = (n) => CONN.concat([
  'channel.queueDeclare("payment.queue", true, false, false, null);',
  `String message = "Commande #${n} validée : 450 €";`,
  'channel.basicPublish("", "payment.queue", null, message.getBytes(StandardCharsets.UTF_8));',
  'System.out.println(" [x] Sent \'" + message + "\'");'
]).join('\n');

/* ------------------------------------------------------------------ the parts */
const EX = [];

/* ===== 01 — Connexion ===== */
EX.push({
  id: 'p01', num: '01', title: 'Connexion', mandatory: true, minutes: 3, file: 'RabbitConfig.java', kind: 'order',
  brief: "Ouvrez une connexion au broker puis un channel. Importez les classes, remettez les instructions dans l'ordre d'exécution et complétez les éléments manquants.",
  goals: ['Les classes utilisées sont importées.', 'Le client se connecte au broker local (localhost:5672).', 'Un channel est ouvert sur cette connexion.'],
  prefix: ['import com.rabbitmq.client.[[i1]];', 'import com.rabbitmq.client.[[i2]];', 'import com.rabbitmq.client.[[i3]];', ''],
  blocks: [
    { id: 'b1', code: 'ConnectionFactory factory = new ConnectionFactory();' },
    { id: 'b2', code: 'factory.setHost("[[host]]");' },
    { id: 'b3', code: 'Connection connection = factory.newConnection();' },
    { id: 'b4', code: 'Channel channel = connection.[[mc]]();' }
  ],
  initialOrder: ['b3', 'b1', 'b4', 'b2'],
  suffix: ['', 'System.out.println("Connected to " + factory.getHost() + ", channel #" + channel.getChannelNumber());'],
  blanks: { i1: { ph: 'Classe', w: 18 }, i2: { ph: 'Classe', w: 18 }, i3: { ph: 'Classe', w: 18 }, host: { ph: 'hôte', w: 10 }, mc: { ph: 'méthode', w: 14 } },
  label: 'RabbitConfig', checkImports: true,
  runs: [{ id: 'run', label: 'Exécuter RabbitConfig', primary: true }],
  run(ctx) { const p = ctx.program(); const s = ctx.session(); const r = s.run(p.src, { label: 'RabbitConfig', checkImports: true }); s.advance(); return { r }; },
  tests(ctx) {
    const p = ctx.program(), s = session();
    const r = s.run(p.src, { label: 'RabbitConfig', checkImports: true }); s.advance();
    const out = [];
    if (!r.ok && r.error.kind !== 'runtime') { out.push(T('Le code compile', false, RL.explain(r.error))); return out.concat(['Connexion', 'Ordre', 'Channel'].map(n => SKIP(n))); }
    out.push(T('Le code compile', true));
    const conn = s.b.connections.find(c => c.label === 'RabbitConfig');
    out.push(T('Connexion ouverte vers le broker local', conn && conn.open, r.ok ? 'Aucune connexion ouverte.' : RL.explain(r.error)));
    const calls = s.calls.map(c => c.name), iH = calls.indexOf('setHost'), iN = calls.indexOf('newConnection');
    out.push(T("Le host est configuré avant l'ouverture de la connexion", iH >= 0 && iN >= 0 && iH < iN, iH < 0 ? "setHost() n'est jamais exécuté." : "setHost() est exécuté après newConnection() : cette configuration n'est pas prise en compte pour la connexion déjà ouverte."));
    const ch = conn && conn.channels.find(c => c.open);
    out.push(T('Un channel est ouvert sur la connexion', !!ch && r.ok, r.ok ? "Aucun channel n'est ouvert." : RL.explain(r.error)));
    return out;
  },
  hints: [
    "Une instruction ne peut utiliser qu'un objet déjà créé. Commencez par l'objet qui n'a besoin de rien.",
    'La chaîne est : fabrique → configuration de la fabrique → connexion TCP → channel. Le broker du TP tourne sur la machine locale.',
    'Importez les trois types déclarés : ConnectionFactory, Connection et Channel. La méthode qui ouvre un channel commence par « create ».'
  ],
  project: (st) => ({ host: st.answers.host || 'localhost' })
});

/* ===== 02 — Création des queues ===== */
const P02_TPL = ctxLines().concat(['', 'String queueName = "[[qn]]";', 'channel.[[m]](queueName, [[d]], [[x]], [[ad]], [[args]]);', 'System.out.println("Queue declared: " + queueName);']);
EX.push({
  id: 'p02', num: '02', title: 'Création des queues', mandatory: true, minutes: 3, file: 'RabbitConfig.java', kind: 'blanks',
  brief: 'Déclarez la file du service de paiement. Choisissez chaque paramètre pour respecter le cahier des charges : le simulateur vérifie leur effet réel.',
  goals: ['Nom de la file : payment.queue', 'Elle survit à un redémarrage du broker.', 'Plusieurs services, sur des connexions différentes, peuvent la consommer.', 'Elle ne disparaît pas quand son dernier consumer se déconnecte.'],
  template: P02_TPL,
  blanks: { qn: { ph: 'nom', w: 15 }, m: { ph: 'méthode', w: 14 }, d: { sel: ['true', 'false'], ph: 'durable' }, x: { sel: ['true', 'false'], ph: 'exclusive' }, ad: { sel: ['true', 'false'], ph: 'autoDelete' }, args: { sel: ['null', 'Map.of("x-max-length", 10000)'], ph: 'arguments' } },
  runs: [{ id: 'run', label: 'Exécuter', primary: true }, { id: 'restart', label: 'Redémarrer le broker' }],
  run(ctx, id) {
    const s = ctx.session();
    if (id === 'restart') { s.b.restart(); return {}; }
    const r = s.run(ctx.program().src, { label: 'RabbitConfig' }); s.advance(); return { r };
  },
  tests(ctx) {
    const src = ctx.program().src;
    const base = () => { const s = session(); const r = s.run(src, { label: 'RabbitConfig' }); s.advance(); return { s, r }; };
    const out = []; let { s, r } = base();
    if (!r.ok) { out.push(T('La file est déclarée', false, RL.explain(r.error))); return out.concat(['Durabilité', 'Partage', 'Suppression automatique'].map(n => SKIP(n))); }
    const q = s.b.queues.get('payment.queue');
    const other = [...s.b.queues.keys()][0];
    out.push(T('La file payment.queue est déclarée', !!q, other ? `La file déclarée s'appelle « ${other} » : le cahier des charges demande payment.queue.` : 'Aucune file déclarée.'));
    if (!q) return out.concat(['Durabilité', 'Partage', 'Suppression automatique'].map(n => SKIP(n)));
    s.b.restart();
    const after = s.b.queues.get('payment.queue');
    out.push(T('Elle survit au redémarrage du broker', !!after, q.exclusive ? "La file a été supprimée avec la connexion qui l'avait déclarée : c'est l'effet d'un autre paramètre que la durabilité." : "La file a disparu au redémarrage : elle n'est pas durable."));
    ({ s } = base());
    const sk = s.sink('payment.queue', 'InventoryService'); s.advance();
    const locked = errorsOf(s).some(e => /RESOURCE_LOCKED/.test(e.reason || ''));
    out.push(T('Un second service (autre connexion) peut la consommer', !locked && sk.r.ok, "Le broker refuse le second service : RESOURCE_LOCKED. La file est réservée à la connexion qui l'a déclarée."));
    if (locked) { out.push(SKIP('Elle reste en place sans consumer', 'Non évaluable tant que la file est réservée à une seule connexion.')); return out; }
    s.b.closeChannel(sk.ch, null); s.advance();
    out.push(T('Elle reste en place quand le dernier consumer se déconnecte', s.b.queues.has('payment.queue'), "La file a été supprimée dès que son dernier consumer s'est déconnecté."));
    return out;
  },
  hints: [
    'Lisez chaque exigence comme un test : que se passe-t-il au redémarrage ? quand un second service se connecte ? quand le dernier consumer part ? Le bouton « Redémarrer le broker » vous permet de vérifier.',
    'Les trois booléens sont, dans l’ordre : durable, exclusive, autoDelete. Le dernier argument (arguments optionnels) peut rester null.',
    'Une file partagée et permanente : durable = true, exclusive = false, autoDelete = false.'
  ],
  project: (st) => ({ queue: { name: st.answers.qn, durable: st.answers.d === 'true', exclusive: st.answers.x === 'true', autoDelete: st.answers.ad === 'true', args: st.answers.args } })
});

/* ===== 03 — Publication ===== */
EX.push({
  id: 'p03', num: '03', title: "Publication d'un message", mandatory: true, minutes: 3, file: 'Producer.java', kind: 'blanks',
  brief: "Publiez la commande #1001 dans payment.queue en passant par l'exchange par défaut. Le texte contient des accents et le symbole € : l'encodage compte.",
  goals: ['Le message contient « #1001 » (par exemple : Commande #1001 validée : 450 €).', 'Il est converti en octets UTF-8.', "Il passe par l'exchange par défaut, qui route vers la file portant le nom de la routing key.", 'Il arrive dans payment.queue.'],
  template: ctxLines(['channel.queueDeclare("payment.queue", true, false, false, null);']).concat(['', 'String message = "[[msg]]";', 'byte[] body = message.[[gb]](StandardCharsets.[[cs]]);', 'channel.[[pub]]("[[ex]]", "[[rk]]", null, body);', 'System.out.println(" [x] Sent \'" + message + "\'");']),
  blanks: { msg: { ph: 'Commande #1001 validée : 450 €', w: 30 }, gb: { ph: 'méthode', w: 10 }, cs: { ph: 'charset', w: 10 }, pub: { ph: 'méthode', w: 13 }, ex: { ph: 'exchange', w: 10 }, rk: { ph: 'routing key', w: 15 } },
  runs: [{ id: 'run', label: 'Exécuter le Producer', primary: true }],
  run(ctx) { const s = ctx.session(); const r = s.run(ctx.program().src, { label: 'Producer' }); s.advance(); return { r }; },
  tests(ctx) {
    const s = session(); const r = s.run(ctx.program().src, { label: 'Producer' }); s.advance();
    const out = [];
    if (!r.ok) { out.push(T('Le Producer s’exécute', false, RL.explain(r.error))); return out.concat(['Channel', 'Arrivée', 'Routage', 'Contenu', 'Encodage'].map(n => SKIP(n))); }
    out.push(T('Le Producer s’exécute sans exception', true));
    const chErr = errorsOf(s).find(e => e.type === 'ch.close');
    out.push(T('Le broker accepte la publication', !chErr, chErr ? RL.explain({ kind: 'runtime', msg: chErr.reason }) + ' Le programme affiche pourtant « Sent » : basicPublish() est asynchrone.' : ''));
    const q = s.b.queues.get('payment.queue'), m = q && q.ready[0];
    const pub = Q.events(s, 'publish')[0];
    out.push(T('Le message arrive dans payment.queue', !!m, pub && Q.events(s, 'unroutable').length ? `Le message publié sur « ${pub.exchange || '(défaut)'} » avec la clé « ${pub.key} » n'a trouvé aucune file : il est perdu.` : "payment.queue est vide."));
    out.push(T("Il passe par l'exchange par défaut", pub && pub.exchange === '' && pub.key === 'payment.queue', pub ? `Publication sur « ${pub.exchange || '(défaut)'} » avec la clé « ${pub.key} ».` : 'Aucune publication.'));
    out.push(T('Le message contient #1001', m && /#1001/.test(m.label), 'Le texte publié ne contient pas « #1001 ».'));
    const sent = (Q.printed(s, 'Producer')[0] || '').replace(/^ \[x\] Sent '/, '').replace(/'$/, '');
    const got = m ? RL.decode(m.body, 'UTF-8') : '';
    out.push(T('Il est lisible en UTF-8', m && got === sent && /[^\x00-\x7f]/.test(sent), !m ? 'Pas de message à vérifier.' : got !== sent ? `Un consumer qui décode en UTF-8 lira « ${got} » au lieu de « ${sent} ».` : 'Ajoutez au moins un caractère accentué ou « € » au texte pour vérifier l’encodage.'));
    return out;
  },
  hints: [
    "basicPublish() attend : exchange, routing key, propriétés, corps en octets. Avec l'exchange par défaut, la routing key est le nom de la file.",
    "L'exchange par défaut n'a pas de nom : c'est la chaîne vide. Les octets s'obtiennent avec getBytes(...).",
    'Charset : UTF_8 (classe StandardCharsets). Exchange : "" ; routing key : "payment.queue".'
  ],
  project: (st) => ({ charset: st.answers.cs, message: st.answers.msg })
});

/* ===== 04 — Consommation ===== */
EX.push({
  id: 'p04', num: '04', title: 'Consommation', mandatory: true, minutes: 4, file: 'Consumer.java', kind: 'blanks',
  brief: 'Écrivez le PaymentConsumer : il lit les commandes de payment.queue et les affiche. Lancez-le séparément du Producer et observez la console.',
  goals: ['Le consumer s’abonne à payment.queue.', 'Il lit le corps du message et le décode en UTF-8.', 'Il reçoit les commandes publiées avant et après son démarrage.'],
  template: ctxLines(['channel.queueDeclare("payment.queue", true, false, false, null);']).concat(['', 'DeliverCallback deliverCallback = (consumerTag, delivery) -> {', '    String message = new String(delivery.[[gb]](), StandardCharsets.[[cs]]);', '    System.out.println(" [x] Received \'" + message + "\'");', '};', 'channel.[[bc]]("[[q]]", true, deliverCallback, consumerTag -> { });', 'System.out.println(" [*] Waiting for messages.");']),
  blanks: { gb: { ph: 'méthode', w: 9 }, cs: { ph: 'charset', w: 8 }, bc: { ph: 'méthode', w: 13 }, q: { ph: 'file', w: 14 } },
  note: 'autoAck = true pour l’instant : la Partie 06 traite les accusés de réception.',
  runs: [{ id: 'producer', label: 'Lancer le Producer' }, { id: 'consumer', label: 'Lancer le Consumer', primary: true }],
  run(ctx, id) {
    const s = ctx.session();
    if (id === 'producer') { ctx.state.n = (ctx.state.n || 1001) + 1; const r = s.run(P04_PRODUCER(ctx.state.n), { label: 'Producer' }); s.advance(); return { r }; }
    const r = s.run(ctx.program().src, { label: 'Consumer' }); s.advance(); return { r };
  },
  tests(ctx) {
    const s = session();
    s.run(P04_PRODUCER(1002), { label: 'Producer' }); s.run(P04_PRODUCER(1003), { label: 'Producer' }); s.advance();
    const r = s.run(ctx.program().src, { label: 'Consumer' }); s.advance();
    s.run(P04_PRODUCER(1004), { label: 'Producer' }); s.advance();
    const out = [];
    if (!r.ok) { out.push(T('Le Consumer démarre', false, RL.explain(r.error))); return out.concat(['Abonnement', 'Réception', 'File vide'].map(n => SKIP(n))); }
    out.push(T('Le Consumer démarre sans erreur', true));
    const st = Q.events(s, 'consumer.start')[0];
    out.push(T('Il est abonné à payment.queue', st && st.queue === 'payment.queue', st ? `Il est abonné à « ${st.queue} ».` : RL.explain({ kind: 'runtime', msg: (errorsOf(s)[0] || {}).reason || '' }) || "Aucun abonnement."));
    const got = Q.printed(s, 'PaymentConsumer').map(t => t.replace(/^ \[x\] Received '/, '').replace(/'$/, ''));
    const want = [1002, 1003, 1004].map(n => `Commande #${n} validée : 450 €`);
    const okRecv = want.every((w, i) => got[i] === w) && got.length === 3;
    let why = `Reçu : ${got.length ? got.map(g => '« ' + g + ' »').join(', ') : 'rien'}.`;
    if (got.length && got.some((g, i) => g !== want[i] && /#100/.test(g))) why += ' Le texte est déformé : vérifiez le charset de décodage.';
    out.push(T('Il reçoit les 3 commandes, texte intact', okRecv, why));
    const q = s.b.queues.get('payment.queue');
    out.push(T('payment.queue est vide à la fin', q && !q.ready.length, q ? `${q.ready.length} message(s) restent dans la file.` : 'La file a disparu.'));
    return out;
  },
  hints: [
    "Le callback reçoit un objet delivery : son corps est un tableau d'octets qu'il faut retransformer en texte avec le même charset que le Producer.",
    'basicConsume() attend : nom de la file, autoAck, callback de livraison, callback d’annulation.',
    'delivery.getBody(), StandardCharsets.UTF_8, channel.basicConsume("payment.queue", ...).'
  ],
  project: () => ({ consumer: true })
});

/* ===== 05 — Exchanges et bindings (builder) ===== */
EX.push({
  id: 'p05', num: '05', title: 'Exchanges et bindings', mandatory: true, minutes: 5, file: 'RabbitConfig.java', kind: 'builder',
  brief: "Construisez l'architecture : un exchange pour les événements de commande, une file par service, des bindings, et branchez chaque consumer sur sa file.",
  goals: ['Exchange durable « orders.exchange » ; le Producer publie dessus.', 'PaymentConsumer reçoit order.created.', 'InventoryConsumer reçoit order.created et order.cancelled.', "NotificationConsumer reçoit tous les événements order.*, y compris ceux qui seront ajoutés plus tard, avec un seul binding."],
  initialModel: () => ({ exchanges: [], queues: [{ name: 'payment.queue', durable: true }], bindings: [], consumers: { PaymentConsumer: '', InventoryConsumer: '', NotificationConsumer: '' }, target: '' }),
  runs: [{ id: 'run', label: 'Déployer et publier 4 événements', primary: true }],
  run(ctx) { const s = ctx.session(); const res = runBuilder(ctx.state.model, s); return { r: res.r }; },
  tests(ctx) {
    const m = ctx.state.model, out = [];
    const { s, r } = runBuilder(m);
    if (!r.ok) { out.push(T('La topologie se déploie', false, RL.explain(r.error))); return out.concat(['Exchange', 'Branchement', 'Payment', 'Inventory', 'Notification', 'Binding unique'].map(n => SKIP(n))); }
    out.push(T('La topologie se déploie sans erreur', true));
    const ex = m.exchanges.find(x => x.name === 'orders.exchange');
    out.push(T('orders.exchange est durable et reçoit les publications', ex && ex.durable && m.target === 'orders.exchange', !ex ? "Aucun exchange nommé « orders.exchange »." : !ex.durable ? "orders.exchange n'est pas durable." : 'Le Producer ne publie pas sur orders.exchange.'));
    const plug = Object.entries(m.consumers).filter(([, q]) => !q).map(([c]) => c);
    out.push(T('Chaque consumer est branché sur une file', !plug.length, `Non branché(s) : ${plug.join(', ')}.`));
    const names = { PaymentConsumer: 'Payment', InventoryConsumer: 'Inventory', NotificationConsumer: 'Notification' };
    for (const [cons, want] of Object.entries(P05_EXPECT)) {
      const got = Q.events(s, 'deliver', e => e.consumer === cons).map(e => short(e.label));
      const miss = want.filter(w => !got.includes(w)), extra = got.filter(g => !want.includes(g));
      const evt = (id) => (P05_EVENTS.find(e => e[1].includes(id)) || [id])[0];
      const shared = Object.entries(m.consumers).filter(([c, q]) => q && q === m.consumers[cons] && c !== cons).map(([c]) => c);
      let msg = [miss.length ? 'manque ' + miss.map(evt).join(', ') : '', extra.length ? 'reçoit en trop ' + extra.map(evt).join(', ') : ''].filter(Boolean).join(' ; ');
      if (shared.length) msg += ` (il partage sa file avec ${shared.join(', ')} : les messages sont alors répartis, pas copiés)`;
      out.push(T(`${cons} reçoit exactement ses événements`, !miss.length && !extra.length, `${names[cons]} : ${msg || 'aucun message'}.`));
    }
    const nq = m.consumers.NotificationConsumer;
    const nb = m.bindings.filter(b => b.q === nq).length;
    out.push(T('NotificationConsumer utilise un seul binding', nq && nb === 1, `La file de NotificationConsumer a ${nb} binding(s).`));
    return out;
  },
  hints: [
    "Un exchange « direct » ne compare que des clés identiques. Pour « tous les événements order.*, même futurs », il faut un type qui accepte des motifs.",
    'Topic : « * » remplace exactement un mot, « # » zéro ou plusieurs mots. Une file peut avoir plusieurs bindings ; deux consumers sur la même file se partagent les messages.',
    'orders.exchange (topic, durable). payment.queue ← order.created ; inventory.queue ← order.created et order.cancelled ; notification.queue ← order.*'
  ],
  project: (st) => ({ topology: JSON.parse(JSON.stringify(st.model)) })
});

/* ===== 05b — Types d'exchanges (optional) ===== */
const P05B_PRE = [
  'channel.queueDeclare("errors.queue", true, false, false, null);',
  'channel.queueDeclare("audit.queue", true, false, false, null);',
  'channel.queueDeclare("analytics.queue", true, false, false, null);',
  'channel.queueDeclare("eu.queue", true, false, false, null);',
  'channel.queueDeclare("invoices.queue", true, false, false, null);'
];
EX.push({
  id: 'p05b', num: '05+', title: "Les quatre types d'exchanges", mandatory: false, minutes: 4, file: 'RabbitConfig.java', kind: 'blanks',
  brief: "Pour chaque besoin, complétez le type d'exchange ou les clés de binding. Les messages de test sont publiés automatiquement.",
  goals: ['Direct : errors.queue reçoit uniquement les logs de niveau « error ».', 'Fanout : audit.queue et analytics.queue reçoivent toutes les commandes, quelle que soit la clé.', "Topic : eu.queue reçoit les commandes européennes, quel que soit le niveau de détail (order.eu.fr, order.eu.de.berlin), mais pas order.us.ny.", 'Headers : invoices.queue reçoit seulement les documents qui sont à la fois format=pdf et type=invoice.'],
  template: ctxLines(P05B_PRE).concat(['', '// 1. Direct', 'channel.exchangeDeclare("logs.direct", BuiltinExchangeType.[[t1]], true);', 'channel.queueBind("errors.queue", "logs.direct", "[[k1]]");', '', '// 2. Fanout', 'channel.exchangeDeclare("orders.broadcast", BuiltinExchangeType.[[t2]], true);', 'channel.queueBind("audit.queue", "orders.broadcast", "[[k2]]");', 'channel.queueBind("analytics.queue", "orders.broadcast", "[[k3]]");', '', '// 3. Topic', '~channel.exchangeDeclare("orders.region", BuiltinExchangeType.TOPIC, true);', 'channel.queueBind("eu.queue", "orders.region", "[[k4]]");', '', '// 4. Headers', '~channel.exchangeDeclare("documents", BuiltinExchangeType.HEADERS, true);', '~Map<String, Object> match = new HashMap<>();', 'match.put("x-match", "[[k5]]");', '~match.put("format", "pdf");', '~match.put("type", "invoice");', '~channel.queueBind("invoices.queue", "documents", "", match);']),
  blanks: { t1: { sel: ['DIRECT', 'FANOUT', 'TOPIC', 'HEADERS'], ph: 'type' }, k1: { ph: 'clé', w: 10 }, t2: { sel: ['DIRECT', 'FANOUT', 'TOPIC', 'HEADERS'], ph: 'type' }, k2: { ph: 'clé', w: 10 }, k3: { ph: 'clé', w: 10 }, k4: { ph: 'motif', w: 12 }, k5: { sel: ['all', 'any'], ph: 'x-match' } },
  runs: [{ id: 'run', label: 'Exécuter et publier les tests', primary: true }],
  scenario(src) {
    const s = session(); const r = s.run(src, { label: 'RabbitConfig' }); s.advance();
    if (!r.ok) return { s, r };
    const sinks = {}; for (const q of ['errors.queue', 'audit.queue', 'analytics.queue', 'eu.queue', 'invoices.queue']) sinks[q] = s.sink(q, q.replace('.queue', '') + '-consumer');
    for (const k of ['error', 'info', 'warning']) s.publish('logs.direct', k, 'log ' + k);
    for (const k of ['order.created', 'anything']) s.publish('orders.broadcast', k, 'broadcast ' + k);
    for (const k of ['order.eu.fr', 'order.eu.de.berlin', 'order.us.ny']) s.publish('orders.region', k, 'region ' + k);
    for (const [f, t] of [['pdf', 'invoice'], ['pdf', 'report'], ['xml', 'invoice']]) s.publish('documents', '', `doc ${f}/${t}`, { headers: { format: f, type: t } });
    s.advance(); return { s, r, sinks };
  },
  run(ctx) { const res = this.scenario(ctx.program().src); ctx.adopt(res.s); return { r: res.r }; },
  tests(ctx) {
    const { s, r, sinks } = this.scenario(ctx.program().src), out = [];
    if (!r.ok) { out.push(T('La configuration se déploie', false, RL.explain(r.error))); return out.concat(['Direct', 'Fanout', 'Topic', 'Headers'].map(n => SKIP(n))); }
    const chk = (name, q, want) => { const got = sinks[q].got.map(x => x.replace(/^\w+ /, '')).sort(); const w = want.slice().sort(); out.push(T(name, JSON.stringify(got) === JSON.stringify(w), `${q} reçoit : ${got.length ? got.join(', ') : 'rien'} — attendu : ${w.join(', ')}.`)); };
    chk('Direct : seulement « error »', 'errors.queue', ['error']);
    chk('Fanout : audit reçoit tout', 'audit.queue', ['order.created', 'anything']);
    chk('Fanout : analytics reçoit tout', 'analytics.queue', ['order.created', 'anything']);
    chk('Topic : commandes européennes', 'eu.queue', ['order.eu.fr', 'order.eu.de.berlin']);
    chk('Headers : pdf ET invoice', 'invoices.queue', ['pdf/invoice']);
    return out;
  },
  hints: ["Direct compare des clés identiques ; fanout ignore la clé ; topic compare un motif ; headers compare des en-têtes.", "Le niveau de détail variable (order.eu.fr ou order.eu.de.berlin) demande le joker qui couvre plusieurs mots.", 'DIRECT / error ; FANOUT (clés quelconques) ; order.eu.# ; x-match = all.'],
  project: () => ({ exchangeTypes: true })
});

/* ===== 06 — ACK et NACK (editor) ===== */
const P06_PRE = CONN.concat(['channel.queueDeclare("payment.queue", true, false, false, null);']);
const P06_CODE = `DeliverCallback deliverCallback = (consumerTag, delivery) -> {
    String message = new String(delivery.getBody(), StandardCharsets.UTF_8);
    long deliveryTag = delivery.getEnvelope().getDeliveryTag();
    System.out.println("[payment] received: " + message);
    try {
        processPayment(message);
        // TODO 2: confirm the message
    } catch (InvalidOrderException e) {
        System.out.println("[payment] invalid order: " + message);
        // TODO 3: refuse the message without putting it back in the queue
    }
};
// TODO 1: switch to manual acknowledgements
channel.basicConsume("payment.queue", true, deliverCallback, consumerTag -> { });`;
function p06Scenario(code) {
  const s = session();
  const src = P06_PRE.concat([code]).join('\n');
  const r = s.run(src, { label: 'Consumer' });
  if (!r.ok) return { s, r };
  for (const n of ['#2001', '#2002 INVALID', '#2003']) s.publish('', 'payment.queue', 'Commande ' + n);
  let e = s.advance(6000); if (e) return { s, r: { ok: false, error: e } };
  s.publish('', 'payment.queue', 'Commande #2004');
  s.b.schedule(s.b.time + 500, () => s.b.crash('PaymentConsumer'));
  e = s.advance(2000); if (e) return { s, r: { ok: false, error: e } };
  s.out('Banc de test', '— le PaymentConsumer est relancé —', 'info');
  const r2 = s.run(src, { label: 'Consumer' });
  e = s.advance(40000);
  return { s, r: r2.ok ? (e ? { ok: false, error: e } : r) : r2 };
}
EX.push({
  id: 'p06', num: '06', title: 'ACK et NACK', mandatory: true, minutes: 5, file: 'Consumer.java', kind: 'editor',
  brief: "En production, le PaymentConsumer s'est arrêté pendant un paiement : la commande a disparu. Modifiez le code pour qu'aucune commande ne soit perdue et qu'une commande invalide ne bloque pas la file.",
  goals: ['Acquittement manuel.', 'Une commande traitée est confirmée après son traitement.', 'Une commande invalide est refusée sans retour dans la file.', "Si le consumer s'arrête pendant un traitement, la commande est relivrée."],
  prelude: P06_PRE, initialCode: P06_CODE, context: 'Contexte (Parties 01 à 04) : factory, connection, channel et payment.queue sont déjà déclarés.',
  scenarioText: 'Test : 3 commandes (#2001, #2002 invalide, #2003), puis #2004 avec un arrêt brutal du consumer pendant le traitement, puis redémarrage du consumer.',
  runs: [{ id: 'run', label: 'Exécuter le scénario', primary: true }],
  run(ctx) { const res = p06Scenario(ctx.state.code); ctx.adopt(res.s); return { r: res.r }; },
  tests(ctx) {
    const { s, r } = p06Scenario(ctx.state.code), out = [];
    if (!r.ok) { out.push(T('Le Consumer démarre', false, RL.explain(r.error))); return out.concat(['ACK manuel', 'Confirmation', 'Refus', 'Relivraison', 'État final'].map(n => SKIP(n))); }
    const starts = Q.events(s, 'consumer.start', e => e.label === 'PaymentConsumer');
    out.push(T('Acquittement manuel (autoAck = false)', starts.length && starts.every(e => !e.autoAck), 'Le consumer est encore en autoAck : chaque message est supprimé dès son envoi, avant tout traitement.'));
    const acks = (id) => Q.events(s, 'ack', e => short(e.label) === id);
    const dels = (id) => Q.events(s, 'deliver', e => short(e.label) === id);
    const proc = (id) => s.processed.find(p => short(p.text) === id);
    const okAck = ['#2001', '#2003'].every(id => acks(id).length === 1 && proc(id) && acks(id)[0].t >= proc(id).at);
    let why = '';
    for (const id of ['#2001', '#2003']) {
      if (!acks(id).length) { why = `${id} n'est jamais confirmé : il reste « Unacked » puis revient dans la file à la déconnexion.`; break; }
      if (acks(id).length > 1) { why = `${id} est confirmé ${acks(id).length} fois.`; break; }
      if (proc(id) && acks(id)[0].t < proc(id).at) { why = `${id} est confirmé avant la fin de son traitement : une panne à ce moment ferait perdre la commande.`; break; }
    }
    if (!why && !okAck && starts.some(e => e.autoAck)) why = 'En autoAck, il n’y a pas de confirmation explicite.';
    out.push(T('Commandes valides confirmées après traitement', okAck, why || 'Confirmation incorrecte.'));
    const bad = Q.events(s, 'reject', e => short(e.label) === '#2002').concat(Q.events(s, 'nack', e => short(e.label) === '#2002'));
    const d2 = dels('#2002').length;
    let w3 = '';
    if (d2 > 1) w3 = `#2002 a été livré ${d2} fois : remis dans la file, il revient sans fin et bloque le consumer.`;
    else if (!bad.length) w3 = acks('#2002').length ? '#2002 est confirmé (ACK) alors que son traitement a échoué.' : "#2002 n'est ni confirmé ni refusé : il reste « Unacked ».";
    out.push(T('Commande invalide refusée sans retour dans la file', d2 === 1 && bad.length === 1 && !bad[0].requeue && !acks('#2002').length, w3));
    const d4 = dels('#2004');
    const lost = Q.events(s, 'lost', e => short(e.label) === '#2004').length;
    out.push(T('#2004 est relivré après la panne et confirmé', d4.length === 2 && d4[1].redelivered && acks('#2004').length === 1, lost ? "#2004 est perdu : il avait été retiré de la file dès sa livraison." : d4.length < 2 ? (acks('#2004').length ? '#2004 a été confirmé avant la panne, donc avant la fin de son traitement : la commande est perdue.' : "#2004 n'a pas été relivré.") : "#2004 a été relivré mais pas confirmé."));
    const q = s.b.queues.get('payment.queue'); const errs = errorsOf(s).filter(e => e.type !== 'error');
    out.push(T('File vide et aucune erreur de channel', q && !q.ready.length && !q.unacked.size && !errs.length, errs.length ? RL.explain({ kind: 'runtime', msg: errs[0].reason || errs[0].error || '' }) : `payment.queue : ${q ? q.ready.length : '?'} prêt(s), ${q ? q.unacked.size : '?'} non acquitté(s).`));
    return out;
  },
  hints: [
    "Le deuxième argument de basicConsume() décide qui acquitte : le broker (dès l'envoi) ou votre code (après traitement).",
    'Confirmer : basicAck(deliveryTag, multiple). Refuser : basicReject(deliveryTag, requeue) ou basicNack(deliveryTag, multiple, requeue). Que se passe-t-il si requeue vaut true pour une commande toujours invalide ?',
    'autoAck = false ; dans le try après processPayment : channel.basicAck(deliveryTag, false) ; dans le catch : channel.basicReject(deliveryTag, false).'
  ],
  project: (st) => ({ manualAck: true, ackCode: st.code })
});

/* ===== 07 — Durabilité et persistance ===== */
EX.push({
  id: 'p07', num: '07', title: 'Durabilité et persistance', mandatory: false, minutes: 3, file: 'RabbitConfig.java', kind: 'blanks',
  brief: "Cette configuration perd les commandes quand le broker redémarre. Publiez, redémarrez le broker, observez la perte, puis réparez la configuration et refaites le test.",
  goals: ["L'exchange, la file et le binding existent toujours après le redémarrage.", 'La commande #7001 est toujours dans inventory.queue.', 'Vous avez exécuté vous-même le test de redémarrage.'],
  template: ctxLines().concat(['', 'channel.exchangeDeclare("orders.exchange", BuiltinExchangeType.TOPIC, [[exd]]);', 'channel.queueDeclare("inventory.queue", [[qd]], false, false, null);', 'channel.queueBind("inventory.queue", "orders.exchange", "order.created");', 'byte[] body = "Commande #7001".getBytes(StandardCharsets.UTF_8);', 'channel.basicPublish("orders.exchange", "order.created", [[pr]], body);']),
  blanks: { exd: { sel: ['true', 'false'], init: 'false', ph: 'durable' }, qd: { sel: ['true', 'false'], init: 'false', ph: 'durable' }, pr: { sel: ['null', 'MessageProperties.TEXT_PLAIN', 'MessageProperties.PERSISTENT_TEXT_PLAIN'], init: 'null', ph: 'propriétés' } },
  note: 'Les files non durables sont déconseillées dans les versions récentes de RabbitMQ ; elles restent utiles ici pour observer la différence.',
  runs: [{ id: 'run', label: 'Publier la commande', primary: true }, { id: 'restart', label: 'Redémarrer le broker' }],
  run(ctx, id) {
    const s = ctx.session();
    if (id === 'restart') { if (ctx.state.published) ctx.state.restartTested = true; s.b.restart(); return {}; }
    const r = s.run(ctx.program().src, { label: 'Producer' }); s.advance(); ctx.state.published = r.ok; return { r };
  },
  tests(ctx) {
    const s = session(); const r = s.run(ctx.program().src, { label: 'Producer' }); s.advance(); const out = [];
    if (!r.ok) { out.push(T('La configuration s’exécute', false, RL.explain(r.error))); return out.concat(['Exchange', 'File', 'Binding', 'Message', 'Test manuel'].map(n => SKIP(n))); }
    s.b.restart();
    out.push(T("L'exchange survit au redémarrage", s.b.exchanges.has('orders.exchange'), "orders.exchange a disparu au redémarrage."));
    const q = s.b.queues.get('inventory.queue');
    out.push(T('La file survit au redémarrage', !!q, 'inventory.queue a disparu au redémarrage.'));
    out.push(T('Le binding survit au redémarrage', s.b.bindings.some(b => b.q === 'inventory.queue' && b.ex === 'orders.exchange'), "Le binding a disparu : il disparaît avec l'exchange ou la file qu'il relie."));
    out.push(T('La commande #7001 est toujours là', q && q.ready.some(m => /#7001/.test(m.label)), q ? "La file est revenue vide : le message n'était pas persistant." : 'La file elle-même a disparu.'));
    out.push(T('Test de redémarrage exécuté par vous', !!ctx.state.restartTested, 'Cliquez sur « Publier la commande », puis sur « Redémarrer le broker » et observez la topologie.'));
    return out;
  },
  hints: ['Trois éléments doivent survivre : l’exchange, la file et le message. Les deux premiers dépendent d’un booléen, le troisième des propriétés du message.', 'La persistance est une propriété du message (deliveryMode = 2) ; MessageProperties fournit des propriétés prêtes à l’emploi.', 'true, true et MessageProperties.PERSISTENT_TEXT_PLAIN. Si le broker refuse la redéclaration, utilisez « Réinitialiser ».'],
  project: (st) => ({ persistent: st.answers.pr === 'MessageProperties.PERSISTENT_TEXT_PLAIN' })
});

/* ===== 08 — Work queues et prefetch ===== */
const P08_TPL = ctxLines(['channel.queueDeclare("inventory.queue", true, false, false, null);']).concat(['', 'DeliverCallback deliverCallback = (consumerTag, delivery) -> {', '    String message = new String(delivery.getBody(), StandardCharsets.UTF_8);', '    updateStock(message);', '    channel.basicAck(delivery.getEnvelope().getDeliveryTag(), false);', '};', 'channel.[[qm]]([[n]]);', 'channel.basicConsume("inventory.queue", false, deliverCallback, consumerTag -> { });']);
function p08Scenario(src, a, b) {
  const s = session();
  const r1 = s.run(src, { label: 'Worker A', consumerLabel: 'Worker A', speed: a });
  const r2 = s.run(src, { label: 'Worker B', consumerLabel: 'Worker B', speed: b });
  if (!r1.ok || !r2.ok) return { s, r: r1.ok ? r2 : r1 };
  for (let i = 1; i <= 10; i++) s.publish('', 'inventory.queue', `Commande #80${String(i).padStart(2, '0')}`);
  const e = s.advance(120000);
  return { s, r: e ? { ok: false, error: e } : r1 };
}
const p08Stats = (s) => {
  const st = {};
  for (const w of ['Worker A', 'Worker B']) {
    const c = s.b.consumers.find(x => x.label === w);
    let max = 0; if (c) for (const ev of s.b.events) { const v = ev.snap.c[c.tag]; if (v && v[3] > max) max = v[3]; }
    st[w] = { done: Q.events(s, 'ack', e => e.consumer === w).length, maxUnacked: max, prefetch: c ? c.prefetch : null };
  }
  st.end = Math.max(0, ...Q.events(s, 'ack').map(e => e.t));
  return st;
};
EX.push({
  id: 'p08', num: '08', title: 'Work queues et prefetch', mandatory: false, minutes: 4, file: 'Consumer.java', kind: 'blanks',
  brief: "Deux instances de l'InventoryConsumer se partagent inventory.queue : le Worker A est rapide, le Worker B lent. Réglez la distribution pour que le worker lent ne retienne pas de commandes en attente.",
  goals: ['Les 10 commandes sont traitées une seule fois.', 'Le Worker B (lent) ne détient jamais plus d’une commande non acquittée.', 'Le Worker A (rapide) traite au moins deux fois plus de commandes que B.'],
  template: P08_TPL,
  blanks: { qm: { ph: 'méthode', w: 9 }, n: { ph: 'n', w: 3 } },
  controls: [{ id: 'a', label: 'Worker A : durée de traitement (ms)', value: 1000, min: 100, max: 8000 }, { id: 'b', label: 'Worker B : durée de traitement (ms)', value: 4000, min: 100, max: 8000 }],
  runs: [{ id: 'run', label: 'Lancer 2 workers et 10 commandes', primary: true }],
  run(ctx) {
    const c = ctx.state.controls || {}; const res = p08Scenario(ctx.program().src, +c.a || 1000, +c.b || 4000); ctx.adopt(res.s);
    if (res.r.ok) { const st = p08Stats(res.s); res.s.out('Banc de test', `Bilan : Worker A ${st['Worker A'].done} commandes, Worker B ${st['Worker B'].done} commandes, fin à ${(st.end / 1000).toFixed(1)} s. Pic de messages non acquittés chez B : ${st['Worker B'].maxUnacked}.`, 'info'); }
    return { r: res.r };
  },
  tests(ctx) {
    const { s, r } = p08Scenario(ctx.program().src, 1000, 4000), out = [];
    if (!r.ok) { out.push(T('Les workers démarrent', false, RL.explain(r.error))); return out.concat(['Traitement', 'Worker lent', 'Répartition'].map(n => SKIP(n))); }
    out.push(T('Les deux workers démarrent', true));
    const st = p08Stats(s), A = st['Worker A'], B = st['Worker B'];
    const acked = new Set(Q.events(s, 'ack').map(e => short(e.label)));
    out.push(T('Les 10 commandes sont traitées une seule fois', acked.size === 10 && A.done + B.done === 10, `${acked.size} commandes confirmées.`));
    out.push(T('Le worker lent ne retient pas de commandes', B.maxUnacked <= 1, B.prefetch === 0 ? `Sans limite, le Worker B a reçu jusqu'à ${B.maxUnacked} commandes d'un coup, qu'il traite lentement pendant que A attend.` : `Le Worker B a détenu jusqu'à ${B.maxUnacked} commandes non acquittées (prefetch = ${B.prefetch}).`));
    out.push(T('Le worker rapide traite au moins deux fois plus', A.done >= 2 * B.done, `Répartition : A = ${A.done}, B = ${B.done}.`));
    return out;
  },
  hints: ['Sans réglage, RabbitMQ distribue les messages à tour de rôle, sans tenir compte de la vitesse de chaque consumer.', 'basicQos(n) limite le nombre de messages non acquittés par consumer. Il doit être appelé avant basicConsume().', 'channel.basicQos(1);'],
  project: (st) => ({ prefetch: Number(st.answers.n) })
});

/* ===== 09 — Publisher confirms ===== */
function p09Run(src, fail) {
  const s = session(); s.b.failPublishes = fail;
  const r = s.run(src, { label: 'Producer' }); s.advance(); return { s, r };
}
EX.push({
  id: 'p09', num: '09', title: 'Publisher confirms', mandatory: false, minutes: 3, file: 'Producer.java', kind: 'order', pool: true,
  brief: "Le Producer doit savoir si le broker a bien pris la commande en charge. Placez les instructions utiles dans l'ordre ; laissez de côté celles qui n'ont rien à faire dans un Producer.",
  goals: ['Le Producer active les confirmations avant de publier.', 'Il attend la confirmation du broker.', 'Si le broker refuse, le message « confirmed » ne s’affiche pas.', 'La confirmation de publication n’est pas l’accusé de réception d’un consumer.'],
  prefix: ctxLines(['channel.exchangeDeclare("orders.exchange", BuiltinExchangeType.TOPIC, true);', 'channel.queueDeclare("payment.queue", true, false, false, null);', 'channel.queueBind("payment.queue", "orders.exchange", "order.created");', 'byte[] body = "Commande #9001".getBytes(StandardCharsets.UTF_8);']).concat(['']),
  blocks: [
    { id: 'c1', code: 'channel.confirmSelect();' },
    { id: 'c2', code: 'channel.basicPublish("orders.exchange", "order.created", MessageProperties.PERSISTENT_TEXT_PLAIN, body);' },
    { id: 'c3', code: 'channel.waitForConfirmsOrDie(5000);' },
    { id: 'c4', code: 'System.out.println("Order #9001 confirmed by the broker");' },
    { id: 'd1', code: 'channel.basicAck(1, false);' }
  ],
  initialOrder: [], initialPool: ['c3', 'd1', 'c4', 'c1', 'c2'],
  controls: [{ id: 'scenario', label: 'Scénario du broker', type: 'select', options: [['ok', 'Écriture réussie (ack)'], ['nack', "Échec d'écriture : disque saturé (nack)"]], value: 'ok' }],
  runs: [{ id: 'run', label: 'Exécuter le Producer', primary: true }],
  run(ctx) { const res = p09Run(ctx.program().src, (ctx.state.controls || {}).scenario === 'nack'); ctx.adopt(res.s); return { r: res.r }; },
  tests(ctx) {
    const src = ctx.program().src, out = [];
    const ok = p09Run(src, false), ko = p09Run(src, true);
    const conf = (s) => Q.printed(s, 'Producer').some(t => /confirmed/.test(t));
    const used = new Set(ctx.state.order);
    out.push(T("basicAck() n'est pas utilisé par le Producer", !used.has('d1'), "basicAck() est l'accusé de réception d'un consumer pour un message qu'il a reçu. Ici, le broker ferme le channel : « unknown delivery tag »."));
    out.push(T('Broker disponible : la commande est confirmée', ok.r.ok && conf(ok.s) && Q.events(ok.s, 'route').length === 1, !ok.r.ok ? RL.explain(ok.r.error) : !Q.events(ok.s, 'route').length ? "Aucune commande n'a été publiée." : "Le message de confirmation n'est pas affiché."));
    const calls = ok.s.calls.map(c => c.name);
    out.push(T('Les confirmations sont activées avant la publication', calls.indexOf('confirmSelect') >= 0 && calls.indexOf('confirmSelect') < calls.indexOf('basicPublish'), calls.indexOf('confirmSelect') < 0 ? "confirmSelect() n'est pas appelé." : 'confirmSelect() est appelé après basicPublish() : cette publication-là ne sera jamais confirmée.'));
    const iw = calls.indexOf('waitForConfirmsOrDie'), ip = calls.indexOf('basicPublish');
    out.push(T('Broker en échec : le refus est détecté', !ko.r.ok && /nacks received/.test(ko.r.error.msg) && !conf(ko.s), iw >= 0 && iw < ip ? "waitForConfirmsOrDie() est appelé avant la publication : il n'attend rien, et le refus passe inaperçu." : conf(ko.s) ? 'Le Producer affiche « confirmed » alors que le broker a refusé la commande.' : "Le refus du broker n'est pas détecté."));
    return out;
  },
  hints: ['Une confirmation se demande avant de publier, et s’attend après avoir publié.', "Le Producer ne reçoit pas de message : il n'a rien à acquitter. Une instruction doit rester de côté.", 'Ordre : confirmSelect(), basicPublish(...), waitForConfirmsOrDie(5000), println(...).'],
  project: () => ({ confirms: true })
});

/* ===== 10 — Retry, DLX et DLQ ===== */
const P10_TPL = ctxLines(['channel.exchangeDeclare("orders.retry", BuiltinExchangeType.DIRECT, true);', 'channel.queueDeclare("payment.dlq", true, false, false, null);']).concat([
  '', 'Map<String, Object> paymentArgs = new HashMap<>();', 'paymentArgs.put("[[a1]]", "orders.retry");', 'paymentArgs.put("[[a2]]", "[[a3]]");', 'channel.queueDeclare("payment.queue", true, false, false, paymentArgs);',
  '', 'Map<String, Object> retryArgs = new HashMap<>();', 'retryArgs.put("[[a4]]", [[a5]]);', 'retryArgs.put("x-dead-letter-exchange", "[[a6]]");', 'retryArgs.put("x-dead-letter-routing-key", "[[a7]]");', '~channel.queueDeclare("payment.retry.queue", true, false, false, retryArgs);', '~channel.queueBind("payment.retry.queue", "orders.retry", "payment.retry");',
  '', 'int maxRetries = [[a8]];', '~DeliverCallback deliverCallback = (consumerTag, delivery) -> {', '~    String message = new String(delivery.getBody(), StandardCharsets.UTF_8);', '~    long tag = delivery.getEnvelope().getDeliveryTag();', '~    try {', '~        chargeCard(message);', '~        channel.basicAck(tag, false);', '~    } catch (TemporaryFailureException e) {', '~        if (RabbitConfig.getRetryCount(delivery) < maxRetries) {', '~            channel.basicReject(tag, false);', '~        } else {', '~            channel.basicPublish("", "payment.dlq", null, delivery.getBody());', '~            channel.basicAck(tag, false);', '~        }', '~    } catch (PermanentFailureException e) {', '~        channel.basicPublish("", "payment.dlq", null, delivery.getBody());', '~        channel.basicAck(tag, false);', '~    }', '~};', '~channel.basicConsume("payment.queue", false, deliverCallback, consumerTag -> { });']);
function p10Scenario(src) {
  const s = session({ retryQueue: 'payment.queue' });
  const r = s.run(src, { label: 'PaymentService' });
  if (!r.ok) return { s, r };
  for (const n of ['#3001 OK', '#3002 TEMP', '#3003 DOWN', '#3004 INVALID']) s.publish('', 'payment.queue', 'Paiement ' + n);
  const e = s.advance(90000);
  return { s, r: e ? { ok: false, error: e } : r };
}
EX.push({
  id: 'p10', num: '10', title: 'Retry, DLX et DLQ', mandatory: false, minutes: 5, file: 'RabbitConfig.java', kind: 'blanks',
  brief: "La passerelle de paiement est parfois indisponible. Complétez les arguments des files : un refus envoie le paiement dans une file d'attente de 5 s, qui le renvoie ensuite vers payment.queue. Après 3 nouvelles tentatives, il part en DLQ.",
  goals: ['Un rejet dans payment.queue part vers orders.retry avec la clé payment.retry.', "payment.retry.queue garde le message 5 s, puis le renvoie à payment.queue par l'exchange par défaut.", '#3002 (échec temporaire unique) réussit au 2e essai.', '#3003 (passerelle en panne) est tenté 4 fois au total puis rangé dans payment.dlq.', '#3004 (carte refusée, échec définitif) va directement en DLQ.'],
  template: P10_TPL,
  blanks: { a1: { ph: 'argument', w: 22 }, a2: { ph: 'argument', w: 25 }, a3: { ph: 'clé', w: 13 }, a4: { ph: 'argument', w: 13 }, a5: { ph: 'valeur', w: 6 }, a6: { ph: 'exchange', w: 8 }, a7: { ph: 'clé', w: 13 }, a8: { ph: 'n', w: 3 } },
  runs: [{ id: 'run', label: 'Lancer 4 paiements', primary: true }],
  run(ctx) { const res = p10Scenario(ctx.program().src); ctx.adopt(res.s); return { r: res.r }; },
  tests(ctx) {
    const { s, r } = p10Scenario(ctx.program().src), out = [];
    if (!r.ok) { out.push(T('La topologie de retry se déploie', false, RL.explain(r.error))); return out.concat(['OK', 'Temporaire', 'Panne', 'Définitif', 'Délai', 'Files'].map(n => SKIP(n))); }
    out.push(T('La topologie de retry se déploie', true));
    const del = (id) => Q.events(s, 'deliver', e => e.queue === 'payment.queue' && short(e.label) === id);
    const dlq = s.b.queues.get('payment.dlq'), inDlq = dlq ? dlq.ready.map(m => short(m.label)) : [];
    out.push(T('#3001 est payé du premier coup', del('#3001').length === 1 && s.processed.some(p => short(p.text) === '#3001'), '#3001 : ' + del('#3001').length + ' livraison(s).'));
    const d2 = del('#3002');
    out.push(T('#3002 réussit au 2e essai', d2.length === 2 && s.processed.some(p => short(p.text) === '#3002'), d2.length < 2 ? "#3002 n'est jamais revenu dans payment.queue : vérifiez le chemin rejet → orders.retry → payment.retry.queue → retour." : `#3002 : ${d2.length} livraisons.`));
    const d3 = del('#3003'); const want = Number(ctx.state.answers.a8) + 1;
    out.push(T('#3003 : 4 tentatives puis DLQ', d3.length === 4 && inDlq.includes('#3003'), `#3003 : ${d3.length} tentative(s)${inDlq.includes('#3003') ? ', puis DLQ' : ", jamais rangé en DLQ"}${d3.length !== 4 && want !== 4 ? ` (maxRetries = ${ctx.state.answers.a8})` : ''}.`));
    out.push(T('#3004 va directement en DLQ', del('#3004').length === 1 && inDlq.includes('#3004'), `#3004 : ${del('#3004').length} tentative(s).`));
    const rej = Q.events(s, 'reject', e => e.queue === 'payment.queue' && short(e.label) === '#3003')[0];
    const back = rej && Q.events(s, 'route', e => e.queue === 'payment.queue' && short(e.label) === '#3003' && e.t > rej.t)[0];
    const gap = back ? back.t - rej.t : 0;
    out.push(T('Le message attend 5 s avant de revenir', gap === 5000, back ? `Retour dans payment.queue ${(gap / 1000).toFixed(1)} s après le rejet.` : 'Aucun retour dans payment.queue observé.'));
    const pq = s.b.queues.get('payment.queue'), rq = s.b.queues.get('payment.retry.queue');
    out.push(T('À la fin, seules les 2 commandes en échec restent, en DLQ', pq && rq && !pq.ready.length && !rq.ready.length && inDlq.length === 2, `payment.queue : ${pq ? pq.ready.length : '?'}, payment.retry.queue : ${rq ? rq.ready.length : '?'}, payment.dlq : ${inDlq.length}.`));
    return out;
  },
  hints: ["Le dead-lettering se configure par des arguments de file dont le nom commence par « x-dead-letter- ». Le délai d'attente est la durée de vie des messages dans la file de retry.", "Les durées s'expriment en millisecondes et doivent être des nombres, pas des chaînes. L'exchange par défaut s'écrit avec une chaîne vide.", 'x-dead-letter-exchange ; x-dead-letter-routing-key = payment.retry ; x-message-ttl = 5000 ; retour : exchange "" et clé payment.queue ; maxRetries = 3.'],
  project: (st) => ({ retry: { ttl: Number(st.answers.a5), max: Number(st.answers.a8) } })
});

/* ===== 11 — Incident final ===== */
const P11_PRE = CONN;
const P11_CODE = `// ---------- Topology ----------
channel.exchangeDeclare("orders.exchange", BuiltinExchangeType.TOPIC, true);
channel.queueDeclare("payment.queue", true, false, false, null);
channel.queueDeclare("inventory.queue", true, false, false, null);
channel.queueDeclare("notification.queue", true, false, false, null);
channel.queueBind("payment.queue", "orders.exchange", "order.create");
channel.queueBind("inventory.queue", "orders.exchange", "order.created");
channel.queueBind("inventory.queue", "orders.exchange", "order.cancelled");
channel.queueBind("notification.queue", "orders.exchange", "order.#");

// ---------- Consumers ----------
DeliverCallback paymentCallback = (consumerTag, delivery) -> {
    String message = new String(delivery.getBody(), StandardCharsets.UTF_8);
    processPayment(message);
    channel.basicAck(delivery.getEnvelope().getDeliveryTag(), false);
};
DeliverCallback inventoryCallback = (consumerTag, delivery) -> {
    String message = new String(delivery.getBody(), StandardCharsets.UTF_8);
    updateStock(message);
    channel.basicAck(delivery.getEnvelope().getDeliveryTag(), false);
};
DeliverCallback notificationCallback = (consumerTag, delivery) -> {
    String message = new String(delivery.getBody(), StandardCharsets.UTF_8);
    sendNotification(message);
    channel.basicAck(delivery.getEnvelope().getDeliveryTag(), false);
};
channel.basicConsume("payment.queue", false, paymentCallback, consumerTag -> { });
channel.basicConsume("inventory.queue", true, inventoryCallback, consumerTag -> { });
channel.basicConsume("notification.queue", false, notificationCallback, consumerTag -> { });

// ---------- Producer ----------
channel.basicPublish("orders.exchange", "order.created", null, "Commande #4001".getBytes(StandardCharsets.UTF_8));
channel.basicPublish("orders.exchange", "order.created", null, "Commande #4002".getBytes(StandardCharsets.UTF_8));
channel.basicPublish("orders.exchange", "order.cancelled", null, "Commande #4003 annulée".getBytes(StandardCharsets.UTF_8));`;
const P11_LOGS = [
  '09:58:02 INFO  [producer]      3 événements publiés sur orders.exchange',
  '10:02:11 WARN  [payment]       aucune commande reçue depuis 10 min (payment.queue : 0 message)',
  '10:02:15 ERROR [inventory]     channel error: PRECONDITION_FAILED - unknown delivery tag 1',
  '10:02:15 WARN  [notification]  consumer cancelled: channel closed',
  '10:30:00 INFO  [ops]           redémarrage du broker (maintenance), services arrêtés',
  '10:30:04 ERROR [support]       14 commandes publiées pendant la maintenance sont introuvables'
];
function p11Run(code, opts) {
  const s = session(); const r = s.run(P11_PRE.concat([code]).join('\n'), Object.assign({ label: 'OrderSystem' }, opts || {}));
  const e = s.advance(60000); return { s, r: e ? { ok: false, error: e } : r };
}
EX.push({
  id: 'p11', num: '11', title: 'Incident final', mandatory: true, minutes: 6, file: 'Projet complet', kind: 'editor',
  brief: "Le système de commandes en production est en panne. Lisez le journal de production, inspectez le code, trouvez et corrigez les erreurs. Les tests automatiques valident le projet complet.",
  goals: ['PaymentConsumer reçoit order.created ; InventoryConsumer order.created et order.cancelled ; NotificationConsumer tout.', 'Aucun channel fermé par une erreur ; tous les consumers en acquittement manuel.', 'Les commandes publiées pendant que les services sont arrêtés survivent à un redémarrage du broker.'],
  prelude: P11_PRE, initialCode: P11_CODE, context: 'Contexte : factory, connection et channel (Partie 01) sont déjà créés.', logs: P11_LOGS,
  runs: [{ id: 'run', label: 'Exécuter le système', primary: true }, { id: 'maint', label: 'Simuler la maintenance' }],
  run(ctx, id) {
    if (id === 'maint') {
      const res = p11Run(ctx.state.code, { skipConsume: true }); ctx.adopt(res.s);
      if (res.r.ok) { res.s.out('Banc de test', '— services arrêtés, 3 commandes publiées, redémarrage du broker —', 'info'); res.s.b.restart(); }
      return { r: res.r };
    }
    const res = p11Run(ctx.state.code); ctx.adopt(res.s); return { r: res.r };
  },
  tests(ctx) {
    const out = []; const { s, r } = p11Run(ctx.state.code);
    if (!r.ok) { out.push(T('Le système démarre', false, RL.explain(r.error))); return out.concat(['Payment', 'Inventory', 'Notification', 'Channels', 'ACK', 'Redémarrage'].map(n => SKIP(n))); }
    out.push(T('Le système démarre', true));
    const exp = { 'payment.queue': ['#4001', '#4002'], 'inventory.queue': ['#4001', '#4002', '#4003'], 'notification.queue': ['#4001', '#4002', '#4003'] };
    for (const [q, want] of Object.entries(exp)) {
      const got = delivered(s, q); const miss = want.filter(w => !got.includes(w));
      const pub = Q.events(s, 'route', e => e.queue === q).map(e => short(e.label));
      const why = miss.length ? (pub.length < want.length ? `${NAMES[q]} ne reçoit pas ${miss.join(', ')} : le message n'est jamais routé vers ${q}.` : `${NAMES[q]} ne reçoit pas ${miss.join(', ')} : le message attend dans ${q} mais le consumer ne tourne plus.`) : '';
      out.push(T(`${NAMES[q]} reçoit ses commandes`, !miss.length, why));
    }
    const errs = errorsOf(s).filter(e => e.type !== 'error');
    out.push(T('Aucun channel fermé par une erreur', !errs.length, errs.length ? RL.explain({ kind: 'runtime', msg: errs[0].reason || errs[0].error || '' }) + (/unknown delivery tag/.test(errs[0].reason || '') ? ' Un consumer en autoAck envoie aussi un ACK manuel.' : '') : ''));
    const starts = Q.events(s, 'consumer.start');
    const auto = starts.filter(e => e.autoAck).map(e => e.label);
    out.push(T('Tous les consumers en acquittement manuel', starts.length === 3 && !auto.length, auto.length ? `${auto.join(', ')} est en autoAck : une panne pendant le traitement ferait perdre la commande.` : `${starts.length} consumer(s) démarré(s).`));
    const m = p11Run(ctx.state.code, { skipConsume: true }); m.s.b.restart();
    const cnt = (q) => { const x = m.s.b.queues.get(q); return x ? x.ready.length : -1; };
    const ok = cnt('payment.queue') === 2 && cnt('inventory.queue') === 3 && cnt('notification.queue') === 3;
    const lost = RL.q.events(m.s, 'lost').length;
    out.push(T('Les commandes survivent à la maintenance', ok, lost ? `${lost} message(s) perdu(s) au redémarrage : ils n'étaient pas persistants.` : `Après redémarrage : payment ${cnt('payment.queue')}, inventory ${cnt('inventory.queue')}, notification ${cnt('notification.queue')}.`));
    return out;
  },
  hints: ['Chaque ligne du journal correspond à une erreur. Utilisez « Exécuter le système » puis « Simuler la maintenance », et comparez avec la topologie et l’onglet Messages.', 'Trois erreurs : une clé de binding, le mode d’acquittement d’un consumer, et les propriétés des messages publiés.', '"order.create" → "order.created" ; inventory : autoAck false ; basicPublish : MessageProperties.PERSISTENT_TEXT_PLAIN au lieu de null.'],
  project: () => ({ incident: true })
});

RL.EXERCISES = EX; RL.newSession = session;
RL.P11_CODE = P11_CODE; RL.P06_CODE = P06_CODE;
})(typeof window !== 'undefined' ? window : globalThis);
