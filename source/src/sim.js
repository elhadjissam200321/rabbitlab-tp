/* RabbitLab — simulation engine.
 * A deterministic, in-memory model of a RabbitMQ broker (AMQP 0-9-1 semantics used in the TP)
 * and an interpreter for a small, controlled subset of Java.
 * Nothing here contacts a real broker and nothing compiles Java. */
(function (G) {
'use strict';
const RL = G.RL = G.RL || {};

/* ------------------------------------------------------------------ errors */
class JavaException extends Error {
  constructor(cls, msg, line, cause) { super(msg || cls); this.cls = cls; this.jmsg = msg || ''; this.line = line; this.cause = cause || null; }
  toString() { return this.cls + (this.jmsg ? ': ' + this.jmsg : ''); }
  full() { return this.toString() + (this.cause ? '\nCaused by: ' + this.cause : ''); }
}
class CompileError extends Error { constructor(msg, line, col) { super(msg); this.line = line; this.col = col; } }
class SimLimit extends Error { constructor(msg, line) { super(msg); this.line = line; } }
RL.JavaException = JavaException; RL.CompileError = CompileError; RL.SimLimit = SimLimit;

const EXC = {
  'java.lang.Exception': 'java.lang.Throwable',
  'java.io.IOException': 'java.lang.Exception',
  'java.net.ConnectException': 'java.io.IOException',
  'java.net.UnknownHostException': 'java.io.IOException',
  'com.rabbitmq.client.AuthenticationFailureException': 'java.io.IOException',
  'java.util.concurrent.TimeoutException': 'java.lang.Exception',
  'java.lang.InterruptedException': 'java.lang.Exception',
  'java.lang.RuntimeException': 'java.lang.Exception',
  'java.lang.IllegalStateException': 'java.lang.RuntimeException',
  'java.lang.IllegalArgumentException': 'java.lang.RuntimeException',
  'java.lang.NullPointerException': 'java.lang.RuntimeException',
  'com.rabbitmq.client.ShutdownSignalException': 'java.lang.RuntimeException',
  'com.rabbitmq.client.AlreadyClosedException': 'com.rabbitmq.client.ShutdownSignalException',
  'InvalidOrderException': 'java.lang.Exception',
  'TemporaryFailureException': 'java.lang.Exception',
  'PermanentFailureException': 'java.lang.Exception'
};
const SHORT_EXC = {};
Object.keys(EXC).forEach(k => { SHORT_EXC[k.split('.').pop()] = k; });
function isA(cls, target) {
  let c = cls;
  while (c) { if (c === target || c.split('.').pop() === target) return true; c = EXC[c]; }
  return target === 'Throwable' || target === 'java.lang.Throwable';
}
RL.isA = isA;

/* ------------------------------------------------------------------ text encoding */
const CHARSETS = { UTF_8: 'UTF-8', ISO_8859_1: 'ISO-8859-1', US_ASCII: 'US-ASCII', UTF_16: 'UTF-16' };
function encode(s, cs) {
  s = String(s);
  if (cs === 'ISO-8859-1') return Uint8Array.from([...s].map(ch => { const c = ch.codePointAt(0); return c < 256 ? c : 63; }));
  if (cs === 'US-ASCII') return Uint8Array.from([...s].map(ch => { const c = ch.codePointAt(0); return c < 128 ? c : 63; }));
  if (cs === 'UTF-16') { const a = [0xFE, 0xFF]; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a.push(c >> 8, c & 255); } return Uint8Array.from(a); }
  return new TextEncoder().encode(s);
}
function decode(b, cs) {
  if (cs === 'ISO-8859-1') return Array.from(b, c => String.fromCharCode(c)).join('');
  if (cs === 'US-ASCII') return Array.from(b, c => c < 128 ? String.fromCharCode(c) : '\uFFFD').join('');
  if (cs === 'UTF-16') { let s = ''; let i = (b[0] === 0xFE && b[1] === 0xFF) ? 2 : 0; for (; i + 1 < b.length; i += 2) s += String.fromCharCode((b[i] << 8) | b[i + 1]); return s; }
  return new TextDecoder('utf-8').decode(b);
}
RL.encode = encode; RL.decode = decode;

/* ------------------------------------------------------------------ routing helpers */
function topicMatch(pattern, key) {
  const p = pattern.split('.'), k = key.split('.'), memo = new Map();
  const m = (i, j) => {
    const id = i * 1000 + j; if (memo.has(id)) return memo.get(id);
    let r;
    if (i === p.length) r = j === k.length;
    else if (p[i] === '#') r = m(i + 1, j) || (j < k.length && m(i, j + 1));
    else if (j === k.length) r = false;
    else r = (p[i] === '*' || p[i] === k[j]) && m(i + 1, j + 1);
    memo.set(id, r); return r;
  };
  return m(0, 0);
}
function headersMatch(bargs, headers) {
  headers = headers || {}; bargs = bargs || {};
  const mode = bargs['x-match'] === 'any' ? 'any' : 'all';
  const keys = Object.keys(bargs).filter(k => !k.startsWith('x-'));
  if (!keys.length) return mode === 'all';
  const eq = k => Object.prototype.hasOwnProperty.call(headers, k) && String(headers[k]) === String(bargs[k]);
  return mode === 'any' ? keys.some(eq) : keys.every(eq);
}
RL.topicMatch = topicMatch; RL.headersMatch = headersMatch;

/* ------------------------------------------------------------------ broker */
class Broker {
  constructor() {
    this.time = 0; this.seq = 0; this.agenda = []; this.events = []; this.kicks = new Set();
    this.exchanges = new Map(); this.queues = new Map(); this.bindings = [];
    this.connections = []; this.consumers = [];
    this.ids = { msg: 0, conn: 0, tag: 0, gen: 0, copy: 0 };
    this.failPublishes = false; this.halted = null; this.steps = 0;
    for (const [n, t] of [['', 'direct'], ['amq.direct', 'direct'], ['amq.fanout', 'fanout'], ['amq.topic', 'topic'], ['amq.headers', 'headers']])
      this.exchanges.set(n, { name: n, type: t, durable: true, builtin: true });
  }
  static fmt(r) {
    return `channel error; protocol method: #method<channel.close>(reply-code=${r.code}, reply-text=${r.text}, class-id=${r.cls}, method-id=${r.meth})`;
  }
  snap() {
    const q = {}; for (const x of this.queues.values()) q[x.name] = [x.ready.length, x.unacked.size, x.consumers.length];
    const c = {}; for (const x of this.consumers) c[x.tag] = [x.alive ? 1 : 0, x.busy ? 1 : 0, x.done, this.unackedOf(x)];
    return { q, c };
  }
  log(type, data) { const ev = Object.assign({ t: this.time, type }, data || {}); ev.snap = this.snap(); this.events.push(ev); return ev; }
  schedule(at, fn) { this.agenda.push({ at: Math.max(at, this.time), seq: this.seq++, fn }); }
  runUntil(limit) {
    while (this.agenda.length && !this.halted) {
      let bi = 0;
      for (let i = 1; i < this.agenda.length; i++) {
        const a = this.agenda[i], b = this.agenda[bi];
        if (a.at < b.at || (a.at === b.at && a.seq < b.seq)) bi = i;
      }
      const it = this.agenda[bi];
      if (it.at > limit) break;
      this.agenda.splice(bi, 1); this.time = it.at;
      if (++this.steps > 60000) { this.halted = 'steps'; break; }
      it.fn();
    }
  }

  /* connections & channels */
  openConnection(conf) {
    conf = conf || {};
    const host = conf.host === undefined ? 'localhost' : conf.host;
    if (!['localhost', '127.0.0.1'].includes(host)) return { err: { cls: 'java.net.UnknownHostException', msg: host + ': Name or service not known' } };
    if ((conf.port || 5672) !== 5672) return { err: { cls: 'java.net.ConnectException', msg: 'Connection refused' } };
    if ((conf.user || 'guest') !== 'guest' || (conf.pass || 'guest') !== 'guest')
      return { err: { cls: 'com.rabbitmq.client.AuthenticationFailureException', msg: 'ACCESS_REFUSED - Login was refused using authentication mechanism PLAIN.' } };
    if ((conf.vhost || '/') !== '/')
      return { err: { cls: 'java.io.IOException', msg: '', cause: `com.rabbitmq.client.ShutdownSignalException: connection error; protocol method: #method<connection.close>(reply-code=530, reply-text=NOT_ALLOWED - vhost ${conf.vhost} not found, class-id=10, method-id=40)` } };
    const c = { id: ++this.ids.conn, label: conf.label || '', host, open: true, channels: [], chSeq: 0 };
    this.connections.push(c); this.log('conn.open', { conn: c.id, label: c.label, host });
    return { conn: c };
  }
  createChannel(conn) {
    const ch = { id: ++conn.chSeq, conn, open: true, prefetch: 0, confirm: false, pubSeq: 0, nacked: false, tagSeq: 0, unacked: new Map(), closeReason: null };
    conn.channels.push(ch); this.log('ch.open', { conn: conn.id, ch: ch.id, label: conn.label });
    return { ch };
  }
  chErr(ch, code, text, cls, meth) { const r = { code, text, cls: cls || 50, meth: meth || 10 }; this.closeChannel(ch, r); return { err: r }; }
  closeChannel(ch, reason) {
    if (!ch.open) return;
    ch.open = false; ch.closeReason = reason || null;
    this.log('ch.close', { conn: ch.conn.id, ch: ch.id, label: ch.conn.label, reason: reason ? Broker.fmt(reason) : null, code: reason ? reason.code : 200, error: !!(reason && reason.code !== 200) });
    for (const c of this.consumers) if (c.ch === ch && c.alive) this.dropConsumer(c);
    const entries = [...ch.unacked.entries()].sort((a, b) => b[0] - a[0]); ch.unacked.clear();
    const touched = new Set();
    for (const [, u] of entries) {
      const q = this.queues.get(u.queue); if (!q) continue;
      q.unacked.delete(u.msg.cid); u.msg.redelivered = true; q.ready.unshift(u.msg); touched.add(q.name);
      this.log('requeue', { queue: q.name, mid: u.msg.mid, label: u.msg.label, reason: 'channel fermé' });
    }
    touched.forEach(n => this.kick(n));
    this.checkAutoDelete();
  }
  closeConnection(conn, why) {
    if (!conn.open) return;
    conn.open = false; this.log('conn.close', { conn: conn.id, label: conn.label, reason: why || null });
    for (const ch of conn.channels) this.closeChannel(ch, null);
    for (const q of [...this.queues.values()]) if (q.exclusive && q.owner === conn) this.deleteQueue(q, 'file exclusive : sa connexion est fermée');
  }
  dropConsumer(c) {
    c.alive = false;
    const q = this.queues.get(c.queue); if (q) q.consumers = q.consumers.filter(x => x !== c);
    if (c.autoAck) {
      const lost = (c.busy && c.current ? [c.current] : []).concat(c.inbox);
      for (const d of lost) this.log('lost', { queue: c.queue, mid: d.msg.mid, label: d.msg.label, reason: 'autoAck : le message était déjà retiré de la file' });
    }
    c.inbox = [];
    this.log('consumer.stop', { tag: c.tag, label: c.label, queue: c.queue });
  }
  checkAutoDelete() {
    for (const q of [...this.queues.values()]) if (q.autoDelete && q.hadConsumer && !q.consumers.length) this.deleteQueue(q, 'auto-delete : plus aucun consumer');
  }
  deleteQueue(q, why) {
    if (this.queues.get(q.name) !== q) return;
    this.queues.delete(q.name);
    this.bindings = this.bindings.filter(b => b.q !== q.name);
    const n = q.ready.length + q.unacked.size;
    this.log('q.delete', { name: q.name, reason: why, lost: n });
  }

  /* declarations */
  exchangeDeclare(ch, name, type, durable, autoDelete) {
    const ex = this.exchanges.get(name);
    if (name === '') return this.chErr(ch, 403, 'ACCESS_REFUSED - operation not permitted on the default exchange', 40, 10);
    if (!ex && name.startsWith('amq.')) return this.chErr(ch, 403, `ACCESS_REFUSED - exchange name '${name}' contains reserved prefix 'amq.*'`, 40, 10);
    if (!['direct', 'fanout', 'topic', 'headers'].includes(type)) return this.chErr(ch, 503, `COMMAND_INVALID - unknown exchange type '${type}'`, 40, 10);
    if (ex) {
      if (ex.type !== type) return this.chErr(ch, 406, `PRECONDITION_FAILED - inequivalent arg 'type' for exchange '${name}' in vhost '/': received '${type}' but current is '${ex.type}'`, 40, 10);
      if (ex.durable !== durable) return this.chErr(ch, 406, `PRECONDITION_FAILED - inequivalent arg 'durable' for exchange '${name}' in vhost '/': received '${durable}' but current is '${ex.durable}'`, 40, 10);
      return { ok: true };
    }
    this.exchanges.set(name, { name, type, durable, autoDelete: !!autoDelete, builtin: false });
    this.log('ex.declare', { name, xtype: type, durable });
    return { ok: true };
  }
  checkArgs(name, args) {
    const where = `for queue '${name}' in vhost '/'`;
    for (const [k, v] of Object.entries(args)) {
      if (['x-message-ttl', 'x-max-length', 'x-expires', 'x-delivery-limit'].includes(k) && !(typeof v === 'number' && Number.isInteger(v) && v >= 0))
        return `PRECONDITION_FAILED - invalid arg '${k}' ${where}: {unacceptable_type,${typeof v === 'string' ? 'longstr' : typeof v}}`;
      if (['x-dead-letter-exchange', 'x-dead-letter-routing-key'].includes(k) && typeof v !== 'string')
        return `PRECONDITION_FAILED - invalid arg '${k}' ${where}: {unacceptable_type,${typeof v === 'number' ? 'long' : typeof v}}`;
      if (k === 'x-queue-type' && !['classic', 'quorum'].includes(v))
        return `PRECONDITION_FAILED - invalid arg 'x-queue-type' ${where}: ${JSON.stringify(v)} (simulateur : seules les files classic et quorum sont prises en charge)`;
    }
    if (args['x-dead-letter-routing-key'] !== undefined && args['x-dead-letter-exchange'] === undefined)
      return `PRECONDITION_FAILED - invalid arg 'x-dead-letter-routing-key' ${where}: Key x-dead-letter-exchange should be defined`;
    return null;
  }
  queueDeclare(ch, name, durable, exclusive, autoDelete, args) {
    args = args || {};
    if (name === '') name = 'amq.gen-' + String(++this.ids.gen).padStart(6, '0');
    else if (name.startsWith('amq.')) return this.chErr(ch, 403, `ACCESS_REFUSED - queue name '${name}' contains reserved prefix 'amq.*'`);
    const bad = this.checkArgs(name, args); if (bad) return this.chErr(ch, 406, bad);
    if (args['x-queue-type'] === 'quorum' && (!durable || exclusive)) return this.chErr(ch, 406, `PRECONDITION_FAILED - invalid property '${!durable ? 'non-durable' : 'exclusive'}' for queue '${name}' in vhost '/'`);
    const q = this.queues.get(name);
    if (q) {
      if (q.exclusive && q.owner !== ch.conn) return this.chErr(ch, 405, `RESOURCE_LOCKED - cannot obtain exclusive access to locked queue '${name}' in vhost '/'. It could be originally declared on another connection or the exclusive property value does not match that of the original declaration.`);
      for (const [k, v, cur] of [['durable', durable, q.durable], ['exclusive', exclusive, q.exclusive], ['auto_delete', autoDelete, q.autoDelete]])
        if (cur !== v) return this.chErr(ch, 406, `PRECONDITION_FAILED - inequivalent arg '${k}' for queue '${name}' in vhost '/': received '${v}' but current is '${cur}'`);
      const keys = new Set([...Object.keys(q.args), ...Object.keys(args)]);
      for (const k of keys) {
        if (!k.startsWith('x-') || k === 'x-queue-type') continue;
        if (String(q.args[k]) !== String(args[k]))
          return this.chErr(ch, 406, `PRECONDITION_FAILED - inequivalent arg '${k}' for queue '${name}' in vhost '/': received ${args[k] === undefined ? 'none' : JSON.stringify(args[k])} but current is ${q.args[k] === undefined ? 'none' : JSON.stringify(q.args[k])}`);
      }
      return { ok: true, name, count: q.ready.length, consumers: q.consumers.length };
    }
    this.queues.set(name, { name, durable, exclusive, autoDelete, owner: exclusive ? ch.conn : null, args: Object.assign({}, args), ready: [], unacked: new Map(), consumers: [], rr: 0, hadConsumer: false });
    this.log('q.declare', { name, durable, exclusive, autoDelete, args: Object.assign({}, args) });
    return { ok: true, name, count: 0, consumers: 0 };
  }
  queueBind(ch, qn, exn, key, args) {
    if (exn === '') return this.chErr(ch, 403, 'ACCESS_REFUSED - operation not permitted on the default exchange', 50, 20);
    const q = this.queues.get(qn); if (!q) return this.chErr(ch, 404, `NOT_FOUND - no queue '${qn}' in vhost '/'`, 50, 20);
    if (!this.exchanges.has(exn)) return this.chErr(ch, 404, `NOT_FOUND - no exchange '${exn}' in vhost '/'`, 50, 20);
    if (q.exclusive && q.owner !== ch.conn) return this.chErr(ch, 405, `RESOURCE_LOCKED - cannot obtain exclusive access to locked queue '${qn}' in vhost '/'`, 50, 20);
    const a = args || {};
    if (!this.bindings.find(b => b.q === qn && b.ex === exn && b.key === key && JSON.stringify(b.args) === JSON.stringify(a)))
      this.bindings.push({ ex: exn, q: qn, key, args: a });
    this.log('bind', { ex: exn, q: qn, key, args: a });
    return { ok: true };
  }

  /* publishing & routing */
  route(exn, key, headers) {
    const ex = this.exchanges.get(exn); if (!ex) return [];
    if (exn === '') return this.queues.has(key) ? [key] : [];
    const out = new Set();
    for (const b of this.bindings) {
      if (b.ex !== exn || !this.queues.has(b.q)) continue;
      let ok;
      if (ex.type === 'direct') ok = b.key === key;
      else if (ex.type === 'fanout') ok = true;
      else if (ex.type === 'topic') ok = topicMatch(b.key, key);
      else ok = headersMatch(b.args, headers);
      if (ok) out.add(b.q);
    }
    return [...out];
  }
  publish(ch, exn, key, props, body, meta) {
    props = props || {};
    const mid = ++this.ids.msg, label = decode(body, 'UTF-8');
    const from = (meta && meta.from) || ch.conn.label;
    this.log('publish', { exchange: exn, key, mid, label, from, persistent: props.deliveryMode === 2 });
    if (!this.exchanges.has(exn)) { this.chErr(ch, 404, `NOT_FOUND - no exchange '${exn}' in vhost '/'`, 60, 40); return { err: true, async: true }; }
    const qs = this.route(exn, key, props.headers);
    if (!qs.length) this.log('unroutable', { exchange: exn, key, mid, label });
    for (const qn of qs) this.enqueue(this.queues.get(qn), { mid, exchange: exn, routingKey: key, props: Object.assign({}, props, { headers: props.headers ? Object.assign({}, props.headers) : undefined }), body, label });
    if (ch.confirm) {
      ch.pubSeq++; const ok = !this.failPublishes; if (!ok) ch.nacked = true;
      this.log('confirm', { ack: ok, seq: ch.pubSeq, mid, label });
    }
    return { ok: true, queues: qs, mid };
  }
  enqueue(q, m) {
    const msg = Object.assign({ cid: ++this.ids.copy, redelivered: false, deliveries: 0 }, m);
    q.ready.push(msg);
    this.log('route', { queue: q.name, mid: msg.mid, label: msg.label, exchange: msg.exchange, key: msg.routingKey });
    const ttl = q.args['x-message-ttl'];
    if (typeof ttl === 'number') this.schedule(this.time + ttl, () => {
      const i = q.ready.indexOf(msg);
      if (i >= 0 && this.queues.get(q.name) === q) { q.ready.splice(i, 1); this.log('expire', { queue: q.name, mid: msg.mid, label: msg.label }); this.deadLetter(q, msg, 'expired'); }
    });
    this.kick(q.name);
  }
  deadLetter(q, msg, reason) {
    const dlx = q.args['x-dead-letter-exchange'];
    if (dlx === undefined) { this.log('discard', { queue: q.name, mid: msg.mid, label: msg.label, reason }); return; }
    const rk = q.args['x-dead-letter-routing-key'] !== undefined ? q.args['x-dead-letter-routing-key'] : msg.routingKey;
    const headers = Object.assign({}, (msg.props && msg.props.headers) || {});
    const deaths = (headers['x-death'] || []).map(d => Object.assign({}, d));
    const e = deaths.find(d => d.queue === q.name && d.reason === reason);
    if (e) { e.count++; deaths.splice(deaths.indexOf(e), 1); deaths.unshift(e); }
    else deaths.unshift({ queue: q.name, reason, count: 1, exchange: msg.exchange, 'routing-keys': [msg.routingKey] });
    headers['x-death'] = deaths;
    this.log('deadletter', { queue: q.name, to: dlx, key: rk, mid: msg.mid, label: msg.label, reason });
    if (!this.exchanges.has(dlx)) { this.log('discard', { queue: q.name, mid: msg.mid, label: msg.label, reason: `l'exchange de dead-letter '${dlx}' n'existe pas` }); return; }
    const qs = this.route(dlx, rk, headers);
    if (!qs.length) this.log('unroutable', { exchange: dlx, key: rk, mid: msg.mid, label: msg.label });
    for (const qn of qs) this.enqueue(this.queues.get(qn), { mid: msg.mid, exchange: dlx, routingKey: rk, props: Object.assign({}, msg.props, { headers }), body: msg.body, label: msg.label });
  }

  /* consuming */
  consume(ch, qn, autoAck, meta) {
    const q = this.queues.get(qn); if (!q) return this.chErr(ch, 404, `NOT_FOUND - no queue '${qn}' in vhost '/'`, 60, 20);
    if (q.exclusive && q.owner !== ch.conn) return this.chErr(ch, 405, `RESOURCE_LOCKED - cannot obtain exclusive access to locked queue '${qn}' in vhost '/'. It could be originally declared on another connection or the exclusive property value does not match that of the original declaration.`, 60, 20);
    const c = { tag: 'amq.ctag-' + (++this.ids.tag), label: meta.label || ('consumer-' + this.ids.tag), ch, queue: qn, autoAck: !!autoAck, prefetch: ch.prefetch, handler: meta.handler, inbox: [], busy: false, alive: true, done: 0, current: null };
    this.consumers.push(c); q.consumers.push(c); q.hadConsumer = true;
    this.log('consumer.start', { tag: c.tag, label: c.label, queue: qn, autoAck: c.autoAck, prefetch: c.prefetch });
    this.kick(qn);
    return { ok: true, tag: c.tag, consumer: c };
  }
  unackedOf(c) { let n = 0; for (const u of c.ch.unacked.values()) if (u.consumer === c) n++; return n; }
  kick(qn) {
    if (this.kicks.has(qn)) return;
    this.kicks.add(qn);
    this.schedule(this.time, () => { this.kicks.delete(qn); this.dispatch(qn); });
  }
  dispatch(qn) {
    const q = this.queues.get(qn); if (!q) return;
    while (q.ready.length) {
      const cs = q.consumers.filter(c => c.alive && c.ch.open);
      if (!cs.length) break;
      let chosen = null;
      for (let n = 0; n < cs.length; n++) {
        const c = cs[(q.rr + n) % cs.length];
        if (c.autoAck || !c.prefetch || this.unackedOf(c) < c.prefetch) { chosen = c; q.rr = (q.rr + n + 1) % cs.length; break; }
      }
      if (!chosen) break;
      this.deliver(q, q.ready.shift(), chosen);
    }
  }
  deliver(q, msg, c) {
    msg.deliveries++;
    const tag = ++c.ch.tagSeq;
    const d = { msg, tag, queue: q.name, consumer: c, redelivered: msg.redelivered };
    if (!c.autoAck) { c.ch.unacked.set(tag, { msg, queue: q.name, consumer: c }); q.unacked.set(msg.cid, c); }
    this.log('deliver', { queue: q.name, consumer: c.label, tag, mid: msg.mid, label: msg.label, redelivered: msg.redelivered, autoAck: c.autoAck });
    c.inbox.push(d);
    if (!c.busy) this.startNext(c);
  }
  startNext(c) {
    if (c.busy || !c.alive || !c.inbox.length) return;
    const d = c.inbox.shift(); c.busy = true; c.current = d;
    const start = this.time;
    const res = c.handler(d, start) || { actions: [], end: start };
    for (const a of res.actions) this.schedule(a.at, () => {
      if (!c.alive && !a.always) { this.log('skip', { consumer: c.label, what: a.kind }); return; }
      a.fn();
    });
    if (res.error) this.schedule(res.end, () => {
      if (!c.alive) return;
      this.log('consumer.exception', { consumer: c.label, error: res.error.full ? res.error.full() : String(res.error) });
      this.closeChannel(c.ch, { code: 200, text: 'Closed due to exception from Consumer ' + c.tag + ' (' + res.error.cls + ')', cls: 0, meth: 0 });
    });
    this.schedule(res.end, () => { c.busy = false; c.current = null; if (c.alive) this.startNext(c); });
  }
  settle(ch, tag, multiple, mode, requeue) {
    const meth = { ack: 80, nack: 120, reject: 90 }[mode];
    if (!ch.unacked.has(tag)) return this.chErr(ch, 406, `PRECONDITION_FAILED - unknown delivery tag ${tag}`, 60, meth);
    const tags = multiple ? [...ch.unacked.keys()].filter(t => t <= tag).sort((a, b) => a - b) : [tag];
    const req = [], touched = new Set();
    for (const t of tags) {
      const u = ch.unacked.get(t); ch.unacked.delete(t);
      const q = this.queues.get(u.queue); if (q) q.unacked.delete(u.msg.cid);
      touched.add(u.queue);
      if (mode === 'ack') { u.consumer.done++; this.log('ack', { queue: u.queue, consumer: u.consumer.label, tag: t, mid: u.msg.mid, label: u.msg.label }); continue; }
      this.log(mode, { queue: u.queue, consumer: u.consumer.label, tag: t, mid: u.msg.mid, label: u.msg.label, requeue: !!requeue });
      if (!q) continue;
      if (requeue) { u.msg.redelivered = true; req.push([q, u.msg]); } else this.deadLetter(q, u.msg, 'rejected');
    }
    for (const [q, m] of req.reverse()) { q.ready.unshift(m); this.log('requeue', { queue: q.name, mid: m.mid, label: m.label, reason: mode }); }
    touched.forEach(n => this.kick(n));
    return { ok: true };
  }

  /* incidents */
  crash(label) {
    const cs = this.consumers.filter(c => c.alive && c.label === label);
    if (!cs.length) return false;
    this.log('consumer.crash', { label });
    for (const cn of new Set(cs.map(c => c.ch.conn))) this.closeConnection(cn, 'processus arrêté brutalement');
    return true;
  }
  restart() {
    this.log('restart.begin', {});
    for (const c of this.connections) if (c.open) this.closeConnection(c, 'redémarrage du broker');
    for (const q of [...this.queues.values()]) {
      if (!q.durable) { this.deleteQueue(q, 'file non durable : supprimée au redémarrage'); continue; }
      const keep = [];
      for (const m of q.ready) {
        if (m.props && m.props.deliveryMode === 2) keep.push(m);
        else this.log('lost', { queue: q.name, mid: m.mid, label: m.label, reason: 'message non persistant : perdu au redémarrage' });
      }
      q.ready = keep;
    }
    for (const ex of [...this.exchanges.values()]) if (!ex.durable) { this.exchanges.delete(ex.name); this.log('ex.delete', { name: ex.name, reason: 'exchange non durable : supprimé au redémarrage' }); }
    this.bindings = this.bindings.filter(b => this.exchanges.has(b.ex) && this.queues.has(b.q));
    this.log('restart.end', {});
  }
}
RL.Broker = Broker;

/* ------------------------------------------------------------------ tokenizer */
function tokenize(src) {
  const toks = []; let i = 0, line = 1, col = 1;
  const OPS = ['->', '==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '::'];
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\n') { i++; line++; col = 1; continue; }
    if (/\s/.test(ch)) { i++; col++; continue; }
    if (src.startsWith('//', i)) { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (src.startsWith('/*', i)) {
      const e = src.indexOf('*/', i + 2), end = e < 0 ? src.length : e + 2;
      for (let k = i; k < end; k++) { if (src[k] === '\n') { line++; col = 1; } else col++; }
      i = end; continue;
    }
    const l = line, c = col;
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i; while (j < src.length && /[\w$]/.test(src[j])) j++;
      toks.push({ type: 'id', value: src.slice(i, j), line: l, col: c }); col += j - i; i = j; continue;
    }
    if (/[0-9]/.test(ch)) {
      let j = i; while (j < src.length && /[0-9_]/.test(src[j])) j++;
      let dbl = false, lng = false;
      if (src[j] === '.' && /[0-9]/.test(src[j + 1] || '')) { j++; while (/[0-9]/.test(src[j] || '')) j++; dbl = true; }
      if (/[lL]/.test(src[j] || '')) { lng = true; j++; } else if (/[dDfF]/.test(src[j] || '')) { dbl = true; j++; }
      const raw = src.slice(i, j);
      toks.push({ type: 'num', value: Number(raw.replace(/[_lLdDfF]/g, '')), dbl, lng, line: l, col: c }); col += j - i; i = j; continue;
    }
    if (ch === '"') {
      let j = i + 1, out = '';
      while (j < src.length && src[j] !== '"') {
        if (src[j] === '\n') throw new CompileError('unclosed string literal', l, c);
        if (src[j] === '\\') { const n = src[j + 1]; out += n === 'n' ? '\n' : n === 't' ? '\t' : n; j += 2; }
        else { out += src[j]; j++; }
      }
      if (j >= src.length) throw new CompileError('unclosed string literal', l, c);
      toks.push({ type: 'str', value: out, line: l, col: c }); col += j + 1 - i; i = j + 1; continue;
    }
    if (ch === "'") throw new SimLimit("Les littéraux char ('a') ne sont pas pris en charge par le simulateur : utilisez une chaîne \"a\".", l);
    let op = OPS.find(o => src.startsWith(o, i));
    if (!op) {
      if ('(){}[];,.=+-*/<>!?:&|%'.includes(ch)) op = ch;
      else throw new CompileError(`illegal character: '${ch}'`, l, c);
    }
    toks.push({ type: 'op', value: op, line: l, col: c }); i += op.length; col += op.length;
  }
  toks.push({ type: 'eof', value: null, line, col });
  return toks;
}

/* ------------------------------------------------------------------ parser */
const PRIM = ['int', 'long', 'byte', 'boolean', 'double', 'var'];
class Parser {
  constructor(t) { this.t = t; this.i = 0; }
  peek(o) { return this.t[Math.min(this.i + (o || 0), this.t.length - 1)]; }
  next() { return this.t[this.i++]; }
  is(v, o) { const k = this.peek(o); return k.type === 'op' && k.value === v; }
  isId(v, o) { const k = this.peek(o); return k.type === 'id' && (v === undefined || k.value === v); }
  expect(v) {
    const k = this.next();
    if (!(k.type === 'op' && k.value === v)) throw new CompileError(`'${v}' expected`, k.line, k.col);
    return k;
  }
  expectId() { const k = this.next(); if (k.type !== 'id') throw new CompileError('<identifier> expected', k.line, k.col); return k; }
  program() { const body = []; while (this.peek().type !== 'eof') body.push(this.statement()); return { type: 'Program', body }; }
  block() { const k = this.expect('{'); const body = []; while (!this.is('}')) { if (this.peek().type === 'eof') throw new CompileError("reached end of file while parsing: '}' expected", k.line); body.push(this.statement()); } this.next(); return { type: 'Block', body, line: k.line }; }
  statement() {
    const k = this.peek();
    if (this.is('{')) return this.block();
    if (this.is(';')) { this.next(); return { type: 'Empty' }; }
    if (k.type === 'id') {
      switch (k.value) {
        case 'import': {
          this.next(); if (this.isId('static')) this.next();
          let name = this.expectId().value;
          while (this.is('.')) { this.next(); if (this.is('*')) { this.next(); name += '.*'; break; } name += '.' + this.expectId().value; }
          this.expect(';'); return { type: 'Import', name, line: k.line };
        }
        case 'try': return this.tryStmt();
        case 'if': {
          this.next(); this.expect('('); const cond = this.expr(); this.expect(')');
          const then = this.statement(); let els = null;
          if (this.isId('else')) { this.next(); els = this.statement(); }
          return { type: 'If', cond, then, else: els, line: k.line };
        }
        case 'for': case 'while': case 'do': case 'switch':
          throw new SimLimit(`Les instructions '${k.value}' ne sont pas prises en charge par le simulateur : écrivez les instructions une par une.`, k.line);
        case 'class': case 'public': case 'private': case 'protected': case 'static': case 'interface':
          throw new SimLimit("Les déclarations de classes et de méthodes ne sont pas prises en charge ici : écrivez uniquement des instructions (le corps de la méthode).", k.line);
        case 'return': this.next(); if (!this.is(';')) this.expr(); this.expect(';'); return { type: 'Return', line: k.line };
        case 'throw': { this.next(); const e = this.expr(); this.expect(';'); return { type: 'Throw', expr: e, line: k.line }; }
        case 'final': this.next(); return this.statement();
      }
      const d = this.tryVarDecl(); if (d) return d;
    }
    const e = this.expr(); this.expect(';');
    return { type: 'ExprStmt', expr: e, line: k.line };
  }
  typeAhead() { // parses a type at current position; returns string or null (restores on failure)
    const save = this.i;
    if (!this.isId()) return null;
    let type = this.next().value;
    while (this.is('.') && this.isId(undefined, 1)) { this.next(); type += '.' + this.next().value; }
    if (this.is('<')) { const g = this.skipGeneric(); if (g === null) { this.i = save; return null; } type += g; }
    while (this.is('[') && this.is(']', 1)) { this.next(); this.next(); type += '[]'; }
    return type;
  }
  tryVarDecl() {
    const save = this.i, first = this.peek();
    const type = this.typeAhead();
    if (type && this.isId() && (this.is('=', 1) || this.is(';', 1))) {
      const name = this.next(); let init = null;
      if (this.is('=')) { this.next(); init = this.expr(); }
      this.expect(';');
      return { type: 'VarDecl', jtype: type, name: name.value, init, line: first.line };
    }
    this.i = save; return null;
  }
  skipGeneric() {
    let depth = 0, s = '';
    do {
      const k = this.next();
      if (k.type === 'eof') return null;
      if (k.type === 'op' && k.value === '<') depth++;
      else if (k.type === 'op' && k.value === '>') depth--;
      else if (!(k.type === 'id' || (k.type === 'op' && [',', '?', '.', '[', ']'].includes(k.value)))) return null;
      s += k.value;
    } while (depth > 0);
    return s;
  }
  tryStmt() {
    const k = this.next(); const resources = [];
    if (this.is('(')) {
      this.next();
      while (!this.is(')')) {
        const line = this.peek().line, type = this.typeAhead(); const name = this.expectId().value; this.expect('=');
        resources.push({ jtype: type, name, init: this.expr(), line });
        if (this.is(';')) this.next();
      }
      this.expect(')');
    }
    const block = this.block(); const catches = []; let fin = null;
    while (this.isId('catch')) {
      this.next(); this.expect('('); if (this.isId('final')) this.next();
      const types = [this.typeAhead()];
      while (this.is('|')) { this.next(); types.push(this.typeAhead()); }
      const name = this.expectId().value; this.expect(')');
      catches.push({ types, name, block: this.block() });
    }
    if (this.isId('finally')) { this.next(); fin = this.block(); }
    if (!catches.length && !fin && !resources.length) throw new CompileError("'try' without 'catch', 'finally' or resource declarations", k.line);
    return { type: 'Try', resources, block, catches, fin, line: k.line };
  }
  expr() { return this.assignment(); }
  assignment() {
    const left = this.lambdaOr();
    if (this.is('=')) {
      const k = this.next(), right = this.assignment();
      if (left.type !== 'Name') throw new CompileError('unexpected type\n  required: variable', k.line);
      return { type: 'Assign', name: left.name, value: right, line: k.line };
    }
    return left;
  }
  lambdaOr() {
    if (this.isId() && this.is('->', 1)) { const p = this.next().value; const k = this.next(); return this.lambdaBody([p], k.line); }
    if (this.is('(')) {
      if (this.is(')', 1) && this.is('->', 2)) { const k = this.peek(); this.i += 3; return this.lambdaBody([], k.line); }
      const params = []; let j = 1, ok = true;
      for (;;) {
        if (!this.isId(undefined, j)) { ok = false; break; }
        params.push(this.peek(j).value); j++;
        if (this.is(',', j)) { j++; continue; }
        if (this.is(')', j) && this.is('->', j + 1)) break;
        ok = false; break;
      }
      if (ok) { const k = this.peek(); this.i += j + 2; return this.lambdaBody(params, k.line); }
    }
    return this.ternary();
  }
  lambdaBody(params, line) {
    if (this.is('{')) return { type: 'Lambda', params, body: this.block(), line };
    const e = this.expr();
    return { type: 'Lambda', params, body: { type: 'Block', body: [{ type: 'ExprStmt', expr: e, line }] }, line };
  }
  ternary() { const c = this.or(); if (this.is('?')) { this.next(); const a = this.expr(); this.expect(':'); const b = this.expr(); return { type: 'Cond', c, a, b }; } return c; }
  binLevel(next, ops) { let l = next(); while (ops.some(o => this.is(o))) { const k = this.next(); l = { type: 'Bin', op: k.value, l, r: next(), line: k.line }; } return l; }
  or() { return this.binLevel(() => this.and(), ['||']); }
  and() { return this.binLevel(() => this.eq(), ['&&']); }
  eq() { return this.binLevel(() => this.rel(), ['==', '!=']); }
  rel() { return this.binLevel(() => this.add(), ['<', '>', '<=', '>=']); }
  add() { return this.binLevel(() => this.mul(), ['+', '-']); }
  mul() { return this.binLevel(() => this.unary(), ['*', '/', '%']); }
  unary() {
    if (this.is('!') || this.is('-')) { const k = this.next(); return { type: 'Unary', op: k.value, e: this.unary(), line: k.line }; }
    if (this.is('++') || this.is('--')) throw new SimLimit("Les opérateurs ++ et -- ne sont pas pris en charge par le simulateur.", this.peek().line);
    if (this.is('(') && this.isId(undefined, 1)) {
      const first = this.peek(1).value;
      let j = 2;
      while (this.is('.', j) && this.isId(undefined, j + 1)) j += 2;
      if (this.is('<', j)) { let d = 0; do { const k = this.peek(j); if (k.type === 'eof') break; if (k.type === 'op' && k.value === '<') d++; else if (k.type === 'op' && k.value === '>') d--; j++; } while (d > 0); }
      while (this.is('[', j) && this.is(']', j + 1)) j += 2;
      if (this.is(')', j)) {
        const nk = this.peek(j + 1);
        const starts = nk.type === 'id' || nk.type === 'str' || nk.type === 'num' || (nk.type === 'op' && nk.value === '(');
        if (starts && (/^[A-Z]/.test(first) || PRIM.includes(first))) { const line = this.peek().line; this.i += j + 1; return { type: 'Cast', e: this.unary(), line }; }
      }
    }
    return this.postfix();
  }
  postfix() {
    let e = this.primary();
    for (;;) {
      if (this.is('.')) {
        this.next(); const n = this.expectId();
        if (this.is('(')) e = { type: 'Call', target: e, name: n.value, args: this.args(), line: n.line, col: n.col };
        else e = { type: 'Field', target: e, name: n.value, line: n.line };
      } else if (this.is('[')) throw new SimLimit("L'accès aux tableaux (a[i]) n'est pas pris en charge par le simulateur.", this.peek().line);
      else if (this.is('::')) throw new SimLimit("Les références de méthode (::) ne sont pas prises en charge : utilisez une lambda.", this.peek().line);
      else break;
    }
    return e;
  }
  primary() {
    const k = this.next();
    if (k.type === 'num') return { type: 'Lit', value: k.value, line: k.line };
    if (k.type === 'str') return { type: 'Lit', value: k.value, line: k.line };
    if (k.type === 'id') {
      if (k.value === 'true' || k.value === 'false') return { type: 'Lit', value: k.value === 'true', line: k.line };
      if (k.value === 'null') return { type: 'Lit', value: null, line: k.line };
      if (k.value === 'new') return this.newExpr(k);
      if (this.is('(')) return { type: 'Call', target: null, name: k.value, args: this.args(), line: k.line, col: k.col };
      return { type: 'Name', name: k.value, line: k.line, col: k.col };
    }
    if (k.type === 'op' && k.value === '(') { const e = this.expr(); this.expect(')'); return e; }
    if (k.type === 'eof') throw new CompileError('reached end of file while parsing', k.line, k.col);
    throw new CompileError(`illegal start of expression: '${k.value}'`, k.line, k.col);
  }
  newExpr(k) {
    let cls = this.expectId().value;
    while (this.is('.')) { this.next(); cls += '.' + this.expectId().value; }
    if (this.is('<')) { if (this.skipGeneric() === null) throw new CompileError('illegal start of type', k.line); }
    if (this.is('[')) throw new SimLimit("La création de tableaux (new X[]) n'est pas prise en charge par le simulateur.", k.line);
    const args = this.args();
    if (this.is('{')) throw new SimLimit("Les classes anonymes ne sont pas prises en charge : utilisez une lambda.", k.line);
    return { type: 'New', cls, args, line: k.line };
  }
  args() { this.expect('('); const a = []; if (!this.is(')')) { do { a.push(this.expr()); } while (this.is(',') && this.next()); } this.expect(')'); return a; }
}
function parse(src) { return new Parser(tokenize(src)).program(); }
RL.parse = parse;

/* ------------------------------------------------------------------ Java model */
const CLASS_PKG = {
  ConnectionFactory: 'com.rabbitmq.client', Connection: 'com.rabbitmq.client', Channel: 'com.rabbitmq.client',
  DeliverCallback: 'com.rabbitmq.client', CancelCallback: 'com.rabbitmq.client', BuiltinExchangeType: 'com.rabbitmq.client',
  MessageProperties: 'com.rabbitmq.client', Delivery: 'com.rabbitmq.client', AMQP: 'com.rabbitmq.client',
  StandardCharsets: 'java.nio.charset', Map: 'java.util', HashMap: 'java.util', List: 'java.util'
};
const P = (o) => Object.assign({ jtype: 'Props' }, o);
const STATIC_FIELDS = {
  StandardCharsets: { UTF_8: { jtype: 'Charset', name: 'UTF-8', id: 'UTF_8' }, ISO_8859_1: { jtype: 'Charset', name: 'ISO-8859-1', id: 'ISO_8859_1' }, US_ASCII: { jtype: 'Charset', name: 'US-ASCII', id: 'US_ASCII' }, UTF_16: { jtype: 'Charset', name: 'UTF-16', id: 'UTF_16' } },
  BuiltinExchangeType: { DIRECT: { jtype: 'ExType', v: 'direct' }, FANOUT: { jtype: 'ExType', v: 'fanout' }, TOPIC: { jtype: 'ExType', v: 'topic' }, HEADERS: { jtype: 'ExType', v: 'headers' } },
  MessageProperties: {
    PERSISTENT_TEXT_PLAIN: P({ deliveryMode: 2, contentType: 'text/plain', id: 'PERSISTENT_TEXT_PLAIN' }),
    TEXT_PLAIN: P({ deliveryMode: 1, contentType: 'text/plain', id: 'TEXT_PLAIN' }),
    PERSISTENT_BASIC: P({ deliveryMode: 2, contentType: 'application/octet-stream', id: 'PERSISTENT_BASIC' }),
    BASIC: P({ deliveryMode: 1, contentType: 'application/octet-stream', id: 'BASIC' }),
    MINIMAL_BASIC: P({ id: 'MINIMAL_BASIC' }),
    MINIMAL_PERSISTENT_BASIC: P({ deliveryMode: 2, id: 'MINIMAL_PERSISTENT_BASIC' })
  },
  System: { out: { jtype: 'PrintStream' }, err: { jtype: 'PrintStream', err: true } }
};
const STATIC_CLASSES = new Set(['System', 'StandardCharsets', 'BuiltinExchangeType', 'MessageProperties', 'Map', 'Thread', 'RabbitConfig', 'String', 'Integer', 'Long', 'Math']);
const REAL_METHODS = {
  Channel: new Set(['basicPublish', 'basicConsume', 'basicAck', 'basicNack', 'basicReject', 'basicQos', 'basicGet', 'basicCancel', 'basicRecover', 'queueDeclare', 'queueDeclarePassive', 'queueDelete', 'queuePurge', 'queueBind', 'queueUnbind', 'exchangeDeclare', 'exchangeDeclarePassive', 'exchangeDelete', 'exchangeBind', 'exchangeUnbind', 'confirmSelect', 'waitForConfirms', 'waitForConfirmsOrDie', 'close', 'abort', 'isOpen', 'getChannelNumber', 'getConnection', 'messageCount', 'consumerCount', 'addReturnListener', 'addConfirmListener', 'txSelect', 'txCommit', 'txRollback', 'getNextPublishSeqNo', 'addShutdownListener', 'getCloseReason']),
  Connection: new Set(['createChannel', 'close', 'abort', 'isOpen', 'getAddress', 'getPort', 'addShutdownListener', 'getClientProvidedName', 'getCloseReason']),
  ConnectionFactory: new Set(['setHost', 'setPort', 'setUsername', 'setPassword', 'setVirtualHost', 'newConnection', 'getHost', 'getPort', 'setUri', 'setAutomaticRecoveryEnabled', 'setConnectionTimeout', 'setRequestedHeartbeat', 'getUsername', 'getVirtualHost', 'useSslProtocol'])
};
const tname = v => {
  if (v === null) return '<null>'; if (v === undefined) return 'void';
  if (typeof v === 'string') return 'String'; if (typeof v === 'boolean') return 'boolean';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'double';
  if (v instanceof JavaException) return v.cls.split('.').pop();
  return ({ Bytes: 'byte[]', Lambda: 'lambda', Map: 'Map<String,Object>', Charset: 'Charset', ExType: 'BuiltinExchangeType', Props: 'AMQP.BasicProperties', PrintStream: 'PrintStream' })[v.jtype] || v.jtype;
};
const ACC = {
  String: v => v === null || typeof v === 'string', boolean: v => typeof v === 'boolean',
  int: v => typeof v === 'number' && Number.isInteger(v), long: v => typeof v === 'number' && Number.isInteger(v),
  Map: v => v === null || (!!v && v.jtype === 'Map'), 'byte[]': v => v === null || (!!v && v.jtype === 'Bytes'),
  Props: v => v === null || (!!v && v.jtype === 'Props'), ExType: v => typeof v === 'string' || (!!v && v.jtype === 'ExType'),
  DC: v => !!v && v.jtype === 'Lambda' && v.params.length === 2, CC: v => !!v && v.jtype === 'Lambda' && v.params.length === 1,
  Charset: v => !!v && v.jtype === 'Charset', Delivery: v => !!v && v.jtype === 'Delivery', any: () => true
};
const SHOW = { String: 'String', boolean: 'boolean', int: 'int', long: 'long', Map: 'Map<String,Object>', 'byte[]': 'byte[]', Props: 'BasicProperties', ExType: 'BuiltinExchangeType', DC: 'DeliverCallback', CC: 'CancelCallback', Charset: 'Charset', Delivery: 'Delivery', any: 'Object' };
function jstr(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  if (v instanceof JavaException) return v.toString();
  if (v.jtype === 'Bytes') return '[B@' + (0x1b6d3586 + v.b.length).toString(16);
  if (v.jtype === 'Map') return '{' + [...v.m.entries()].map(([k, x]) => k + '=' + jstr(x)).join(', ') + '}';
  if (v.jtype === 'Charset') return v.name;
  if (v.jtype === 'ExType') return v.v.toUpperCase();
  if (v.jtype === 'List') return '[' + v.a.map(jstr).join(', ') + ']';
  return 'com.rabbitmq.client.' + (v.jtype || 'Object') + '@' + (0x4e25154f).toString(16);
}
function toJS(v) { if (v && v.jtype === 'Map') { const o = {}; for (const [k, x] of v.m) o[k] = toJS(x); return o; } if (v && v.jtype === 'List') return v.a.map(toJS); return v; }
function fromJS(v) {
  if (Array.isArray(v)) return { jtype: 'List', a: v.map(fromJS) };
  if (v && typeof v === 'object' && !(v instanceof Uint8Array) && !v.jtype) return { jtype: 'Map', m: new Map(Object.entries(v).map(([k, x]) => [k, fromJS(x)])) };
  return v;
}

class Scope {
  constructor(p) { this.p = p; this.v = new Map(); }
  has(n) { return this.v.has(n) || (!!this.p && this.p.has(n)); }
  get(n) { return this.v.has(n) ? this.v.get(n).val : this.p.get(n); }
  type(n) { return this.v.has(n) ? this.v.get(n).t : (this.p ? this.p.type(n) : null); }
  declare(n, val, t) { this.v.set(n, { val, t }); }
  set(n, val) { if (this.v.has(n)) this.v.get(n).val = val; else this.p.set(n, val); }
}
const RETURN = { ret: true };

/* ------------------------------------------------------------------ interpreter */
class Interp {
  constructor(session, opts) {
    opts = opts || {};
    this.s = session; this.b = session.b;
    this.label = opts.label || 'main'; this.speed = opts.speed || 1000;
    this.checkImports = !!opts.checkImports; this.skipConsume = !!opts.skipConsume;
    this.consumerLabel = opts.consumerLabel || null;
    this.imports = new Set(); this.deferred = null; this.cursor = 0; this.steps = 0; this.current = null;
    this.consumerTags = [];
  }
  run(src) {
    const prog = parse(src);
    prog.body.filter(s => s.type === 'Import').forEach(s => this.imports.add(s.name));
    this.check(prog);
    this.cursor = this.b.time;
    try { this.execList(prog.body, new Scope(null)); } catch (e) { if (e !== RETURN) throw e; }
  }
  /* compile-time-like checks: undeclared names, unknown API methods, imports */
  requireType(t, line) {
    if (!t) return;
    const base = String(t).replace(/<.*$/, '').replace(/\[\]$/g, '').split('.').pop();
    if (SHORT_EXC[base] && !EXC[base] && SHORT_EXC[base].startsWith('java.lang')) return;
    if (!this.checkImports) return;
    const pkg = CLASS_PKG[base]; if (!pkg) return;
    if (this.imports.has(pkg + '.' + base) || this.imports.has(pkg + '.*')) return;
    throw new CompileError(`cannot find symbol\n  symbol:   class ${base}\n  location: class ${String(this.label || "Main").replace(/\W/g, "")}`, line);
  }
  check(prog) {
    const globals = this.s.globals;
    const st = (s, sc) => {
      switch (s.type) {
        case 'Import': case 'Empty': case 'Return': return;
        case 'VarDecl':
          this.requireType(s.jtype, s.line);
          if (s.init) ex(s.init, sc);
          if (sc.has(s.name)) throw new CompileError(`variable ${s.name} is already defined in method main(String[])`, s.line);
          sc.declare(s.name, null, s.jtype); return;
        case 'ExprStmt':
          ex(s.expr, sc);
          if (!['Call', 'Assign', 'New'].includes(s.expr.type)) throw new CompileError('not a statement', s.line);
          return;
        case 'Block': { const bs = new Scope(sc); s.body.forEach(x => st(x, bs)); return; }
        case 'If': ex(s.cond, sc); st(s.then, new Scope(sc)); if (s.else) st(s.else, new Scope(sc)); return;
        case 'Throw': ex(s.expr, sc); return;
        case 'Try': {
          const inner = new Scope(sc);
          for (const r of s.resources) { this.requireType(r.jtype, r.line); ex(r.init, inner); inner.declare(r.name, null, r.jtype); }
          const tb = new Scope(inner); s.block.body.forEach(x => st(x, tb));
          for (const c of s.catches) { const cs = new Scope(sc); cs.declare(c.name, null, c.types[0]); c.block.body.forEach(x => st(x, cs)); }
          if (s.fin) { const fs = new Scope(sc); s.fin.body.forEach(x => st(x, fs)); }
          return;
        }
      }
    };
    const ex = (e, sc) => {
      switch (e.type) {
        case 'Lit': return;
        case 'Name':
          if (sc.has(e.name)) return;
          if (STATIC_CLASSES.has(e.name)) { this.requireType(e.name, e.line); return; }
          throw new CompileError(`cannot find symbol\n  symbol:   variable ${e.name}\n  location: class ${String(this.label || "Main").replace(/\W/g, "")}`, e.line);
        case 'Field':
          if (e.target.type === 'Name' && !sc.has(e.target.name) && STATIC_FIELDS[e.target.name]) {
            this.requireType(e.target.name, e.line);
            if (!(e.name in STATIC_FIELDS[e.target.name])) throw new CompileError(`cannot find symbol\n  symbol:   variable ${e.name}\n  location: class ${e.target.name}`, e.line);
            return;
          }
          ex(e.target, sc); return;
        case 'Call':
          if (e.target === null) {
            if (!globals.has(e.name)) throw new CompileError(`cannot find symbol\n  symbol:   method ${e.name}(${e.args.length ? '...' : ''})\n  location: class ${String(this.label || "Main").replace(/\W/g, "")}`, e.line);
          } else {
            if (e.target.type === 'Name' && sc.has(e.target.name)) {
              const t = String(sc.type(e.target.name) || '').replace(/<.*$/, '');
              const real = REAL_METHODS[t];
              if (real && !real.has(e.name)) throw new CompileError(`cannot find symbol\n  symbol:   method ${e.name}(${e.args.length ? '...' : ''})\n  location: variable ${e.target.name} of type ${t}`, e.line);
            }
            ex(e.target, sc);
          }
          e.args.forEach(a => ex(a, sc)); return;
        case 'New': this.requireType(e.cls, e.line); e.args.forEach(a => ex(a, sc)); return;
        case 'Lambda': {
          const ls = new Scope(sc);
          for (const p of e.params) { if (sc.has(p)) throw new CompileError(`variable ${p} is already defined in method main(String[])`, e.line); ls.declare(p, null, '?'); }
          const bs = new Scope(ls); e.body.body.forEach(x => st(x, bs)); return;
        }
        case 'Assign': if (!sc.has(e.name)) throw new CompileError(`cannot find symbol\n  symbol:   variable ${e.name}`, e.line); ex(e.value, sc); return;
        case 'Bin': ex(e.l, sc); ex(e.r, sc); return;
        case 'Unary': case 'Cast': ex(e.e, sc); return;
        case 'Cond': ex(e.c, sc); ex(e.a, sc); ex(e.b, sc); return;
      }
    };
    const top = new Scope(null);
    prog.body.forEach(s => st(s, top));
  }
  /* execution */
  execList(list, sc) { for (const s of list) this.exec(s, sc); }
  exec(s, sc) {
    if (++this.steps > 50000) throw new SimLimit("Exécution interrompue : trop d'instructions.", s.line);
    switch (s.type) {
      case 'Import': case 'Empty': return;
      case 'VarDecl': { const v = s.init ? this.eval(s.init, sc) : undefined; this.checkAssign(s.jtype, v, s.line, s.name); sc.declare(s.name, v, s.jtype); return; }
      case 'ExprStmt': this.eval(s.expr, sc); return;
      case 'Block': this.execList(s.body, new Scope(sc)); return;
      case 'If': { const c = this.eval(s.cond, sc); if (typeof c !== 'boolean') throw new CompileError(`incompatible types: ${tname(c)} cannot be converted to boolean`, s.line); if (c) this.exec(s.then, new Scope(sc)); else if (s.else) this.exec(s.else, new Scope(sc)); return; }
      case 'Return': throw RETURN;
      case 'Throw': { const v = this.eval(s.expr, sc); if (v instanceof JavaException) { v.line = s.line; throw v; } throw new CompileError(`incompatible types: ${tname(v)} cannot be converted to Throwable`, s.line); }
      case 'Try': return this.execTry(s, sc);
    }
  }
  execTry(s, sc) {
    const inner = new Scope(sc); const res = [];
    try {
      try {
        for (const r of s.resources) { const v = this.eval(r.init, inner); inner.declare(r.name, v, r.jtype); res.push(v); }
        this.execList(s.block.body, new Scope(inner));
      } finally {
        for (const r of res.reverse()) {
          if (r && r.jtype === 'Channel' && r.ch.open) this.b.closeChannel(r.ch, null);
          if (r && r.jtype === 'Connection' && r.c.open) this.b.closeConnection(r.c, 'fermée par try-with-resources');
        }
      }
    } catch (e) {
      if (!(e instanceof JavaException)) throw e;
      const h = s.catches.find(c => c.types.some(t => isA(e.cls, t)));
      if (!h) throw e;
      const cs = new Scope(sc); cs.declare(h.name, e, h.types[0]);
      this.execList(h.block.body, cs);
    } finally {
      if (s.fin) this.execList(s.fin.body, new Scope(sc));
    }
  }
  checkAssign(jt, v, line, name) {
    if (v === undefined) return;
    const base = String(jt).replace(/<.*>/, '');
    const map = { String: 'String', boolean: 'boolean', int: 'int', long: 'long', 'byte[]': 'byte[]', DeliverCallback: 'DC', CancelCallback: 'CC', Charset: 'Charset', Map: 'Map', HashMap: 'Map' };
    const k = map[base];
    let ok = true;
    if (k) ok = ACC[k](v);
    else if (['Connection', 'Channel', 'ConnectionFactory', 'Delivery'].includes(base)) ok = v === null || (v && v.jtype === base);
    if (v && v.jtype === 'Lambda' && !['DeliverCallback', 'CancelCallback', 'var', 'Runnable'].includes(base)) ok = false;
    if (!ok) {
      if (v && v.jtype === 'Lambda') throw new CompileError(`incompatible types: incompatible parameter types in lambda expression (${name})`, line);
      throw new CompileError(`incompatible types: ${tname(v)} cannot be converted to ${jt}`, line);
    }
  }
  eval(e, sc) {
    switch (e.type) {
      case 'Lit': return e.value;
      case 'Name':
        if (sc.has(e.name)) { const v = sc.get(e.name); if (v === undefined) throw new CompileError(`variable ${e.name} might not have been initialized`, e.line); return v; }
        return { jtype: 'Class', name: e.name };
      case 'Field': {
        if (e.target.type === 'Name' && !sc.has(e.target.name) && STATIC_FIELDS[e.target.name]) return STATIC_FIELDS[e.target.name][e.name];
        const t = this.eval(e.target, sc);
        if (t === null) throw new JavaException('java.lang.NullPointerException', `Cannot read field "${e.name}" because value is null`, e.line);
        throw new SimLimit(`L'accès au champ « ${e.name} » n'est pas pris en charge par le simulateur.`, e.line);
      }
      case 'Call': return this.call(e, sc);
      case 'New': return this.newObj(e, sc);
      case 'Lambda': return { jtype: 'Lambda', params: e.params, body: e.body, scope: sc, line: e.line };
      case 'Assign': { const v = this.eval(e.value, sc); sc.set(e.name, v); return v; }
      case 'Cast': return this.eval(e.e, sc);
      case 'Cond': { const c = this.eval(e.c, sc); return c ? this.eval(e.a, sc) : this.eval(e.b, sc); }
      case 'Unary': {
        const v = this.eval(e.e, sc);
        if (e.op === '!') { if (typeof v !== 'boolean') throw new CompileError(`bad operand type ${tname(v)} for unary operator '!'`, e.line); return !v; }
        if (typeof v !== 'number') throw new CompileError(`bad operand type ${tname(v)} for unary operator '-'`, e.line); return -v;
      }
      case 'Bin': return this.bin(e, sc);
    }
    throw new SimLimit('Expression non prise en charge par le simulateur.', e.line);
  }
  bin(e, sc) {
    if (e.op === '&&' || e.op === '||') {
      const l = this.eval(e.l, sc);
      if (typeof l !== 'boolean') throw new CompileError(`bad operand types for binary operator '${e.op}'`, e.line);
      if (e.op === '&&' && !l) return false; if (e.op === '||' && l) return true;
      const r = this.eval(e.r, sc); if (typeof r !== 'boolean') throw new CompileError(`bad operand types for binary operator '${e.op}'`, e.line); return r;
    }
    const l = this.eval(e.l, sc), r = this.eval(e.r, sc);
    if (e.op === '+' && (typeof l === 'string' || typeof r === 'string')) return jstr(l) + jstr(r);
    if (e.op === '==' ) return (l && l.jtype && r && r.jtype) ? l === r : l === r;
    if (e.op === '!=') return !((l && l.jtype && r && r.jtype) ? l === r : l === r);
    if (typeof l !== 'number' || typeof r !== 'number') throw new CompileError(`bad operand types for binary operator '${e.op}'\n  first type:  ${tname(l)}\n  second type: ${tname(r)}`, e.line);
    switch (e.op) {
      case '+': return l + r; case '-': return l - r; case '*': return l * r;
      case '/': if (r === 0 && Number.isInteger(l)) throw new JavaException('java.lang.ArithmeticException', '/ by zero', e.line); return Number.isInteger(l) && Number.isInteger(r) ? Math.trunc(l / r) : l / r;
      case '%': return l % r; case '<': return l < r; case '>': return l > r; case '<=': return l <= r; case '>=': return l >= r;
    }
  }
  sig(e, owner, name, args, variants) {
    for (const v of variants) if (v.length === args.length && v.every((k, i) => ACC[k](args[i]))) return v;
    const req = variants.map(v => v.map(k => SHOW[k]).join(',') || 'no arguments').join('  ou  ');
    throw new CompileError(`method ${name} in ${owner} cannot be applied to given types;\n  required: ${req}\n  found:    ${args.map(tname).join(',') || 'no arguments'}`, e.line);
  }
  call(e, sc) {
    if (e.target === null) return this.globalFn(e.name, e.args.map(a => this.eval(a, sc)), e);
    if (e.target.type === 'Name' && !sc.has(e.target.name) && STATIC_CLASSES.has(e.target.name))
      return this.staticCall(e.target.name, e.name, e.args.map(a => this.eval(a, sc)), e);
    const o = this.eval(e.target, sc);
    const args = e.args.map(a => this.eval(a, sc));
    if (o === null || o === undefined) throw new JavaException('java.lang.NullPointerException', `Cannot invoke "${e.name}()" because the value is null`, e.line);
    return this.invoke(o, e.name, args, e);
  }
  trace(name, e) { this.s.calls.push({ label: this.label, name, line: e.line, t: this.cursor, deferred: !!this.deferred }); }
  out(text, err) {
    if (this.deferred) { const src = this.consumerLabel || this.label; this.deferred.push({ at: this.cursor, kind: 'print', fn: () => this.s.out(src, text, err ? 'err' : 'out') }); }
    else this.s.out(this.label, text, err ? 'err' : 'out');
  }
  globalFn(name, args, e) {
    const rule = this.s.rules[name];
    if (!rule) throw new CompileError(`cannot find symbol\n  symbol:   method ${name}`, e.line);
    if (args.length !== 1 || typeof args[0] !== 'string') throw new CompileError(`method ${name} cannot be applied to given types;\n  required: String\n  found:    ${args.map(tname).join(',') || 'no arguments'}`, e.line);
    const d = this.current;
    const r = rule(args[0], d, this.s) || {};
    const dur = r.duration !== undefined ? r.duration : this.speed;
    this.cursor += r.exc ? Math.round(dur / 2) : dur;
    if (r.exc) throw new JavaException(r.exc, r.msg || '', e.line);
    const label = this.consumerLabel || this.label, at = this.cursor, mid = d ? d.msg.mid : null;
    const rec = () => this.s.processed.push({ fn: name, consumer: label, text: args[0], at, mid });
    if (this.deferred) this.deferred.push({ at, kind: 'processed', fn: rec }); else rec();
    return undefined;
  }
  staticCall(cls, name, args, e) {
    this.requireType(cls, e.line);
    if (cls === 'Map' && name === 'of') {
      if (args.length % 2) throw new CompileError('no suitable method found for of(...)', e.line);
      const m = new Map(); for (let i = 0; i < args.length; i += 2) m.set(String(args[i]), args[i + 1]);
      return { jtype: 'Map', m, immutable: true };
    }
    if (cls === 'Thread' && name === 'sleep') { this.cursor += Number(args[0]) || 0; return; }
    if (cls === 'RabbitConfig' && name === 'getRetryCount') {
      if (args.length !== 1 || !ACC.Delivery(args[0])) throw new CompileError('method getRetryCount in class RabbitConfig cannot be applied to given types;\n  required: Delivery', e.line);
      const h = (args[0].d.msg.props && args[0].d.msg.props.headers) || {};
      const deaths = h['x-death'] || [];
      const q = this.s.retryQueue || args[0].d.queue;
      const x = deaths.find(d => d.queue === q && d.reason === 'rejected');
      return x ? x.count : 0;
    }
    if (cls === 'String' && name === 'valueOf') return jstr(args[0]);
    if ((cls === 'Integer' || cls === 'Long') && (name === 'parseInt' || name === 'parseLong' || name === 'valueOf')) {
      const n = Number(args[0]); if (!Number.isInteger(n)) throw new JavaException('java.lang.NumberFormatException', `For input string: "${args[0]}"`, e.line); return n;
    }
    throw new SimLimit(`${cls}.${name}() n'est pas pris en charge par le simulateur.`, e.line);
  }
  newObj(e, sc) {
    const args = e.args.map(a => this.eval(a, sc));
    const cls = e.cls.split('.').pop();
    switch (cls) {
      case 'ConnectionFactory': if (args.length) throw new CompileError('constructor ConnectionFactory cannot be applied to given types', e.line); return { jtype: 'ConnectionFactory' };
      case 'HashMap': return { jtype: 'Map', m: new Map() };
      case 'String': {
        if (args.length === 1 && typeof args[0] === 'string') return args[0];
        this.sig(e, 'class String', 'String', args, [['byte[]'], ['byte[]', 'Charset']]);
        if (args[0] === null) throw new JavaException('java.lang.NullPointerException', '', e.line);
        return decode(args[0].b, args[1] ? args[1].name : 'UTF-8');
      }
    }
    if (/Exception$/.test(cls)) return new JavaException(SHORT_EXC[cls] || cls, args.length ? jstr(args[0]) : '', e.line);
    throw new SimLimit(`new ${cls}(...) n'est pas pris en charge par le simulateur.`, e.line);
  }
  /* channel operations are executed now (main program) or scheduled (inside a consumer callback) */
  chanOp(o, name, e, fn, ret) {
    const ch = o.ch;
    if (this.deferred) {
      const label = this.consumerLabel || this.label;
      this.deferred.push({ at: this.cursor, kind: name, fn: () => { if (!ch.open) { this.b.log('skip', { consumer: label, what: name, why: 'channel fermé' }); return; } fn(); } });
      return ret;
    }
    if (!ch.open) throw new JavaException('com.rabbitmq.client.AlreadyClosedException', 'channel is already closed due to ' + (ch.closeReason ? Broker.fmt(ch.closeReason) : 'clean channel shutdown; protocol method: #method<channel.close>(reply-code=200, reply-text=OK, class-id=0, method-id=0)'), e.line);
    const r = fn();
    if (r && r.err && !r.async) throw new JavaException('java.io.IOException', '', e.line, 'com.rabbitmq.client.ShutdownSignalException: ' + Broker.fmt(r.err));
    return r;
  }
  invoke(o, name, args, e) {
    if (typeof o === 'string') return this.strMethod(o, name, args, e);
    if (o instanceof JavaException) { if (name === 'getMessage') return o.jmsg || null; if (name === 'toString') return o.toString(); if (name === 'printStackTrace') { this.out(o.full(), true); return; } }
    switch (o.jtype) {
      case 'PrintStream':
        if (name === 'println' || name === 'print') { if (args.length > 1) throw new CompileError(`no suitable method found for ${name}`, e.line); this.out(args.length ? jstr(args[0]) : '', o.err); return; }
        if (name === 'printf') { this.out(String(args[0]).replace(/%[sdn]/g, () => jstr(args.splice(1, 1)[0])), o.err); return; }
        break;
      case 'ConnectionFactory': return this.factoryMethod(o, name, args, e);
      case 'Connection': return this.connMethod(o, name, args, e);
      case 'Channel': return this.chanMethod(o, name, args, e);
      case 'Delivery':
        if (name === 'getBody') return { jtype: 'Bytes', b: o.d.msg.body };
        if (name === 'getEnvelope') return { jtype: 'Envelope', d: o.d };
        if (name === 'getProperties') return { jtype: 'MsgProps', d: o.d };
        break;
      case 'Envelope':
        if (name === 'getDeliveryTag') return o.d.tag;
        if (name === 'getRoutingKey') return o.d.msg.routingKey;
        if (name === 'getExchange') return o.d.msg.exchange;
        if (name === 'isRedeliver') return o.d.redelivered;
        break;
      case 'MsgProps': {
        const p = o.d.msg.props || {};
        if (name === 'getHeaders') return p.headers ? fromJS(p.headers) : null;
        if (name === 'getDeliveryMode') return p.deliveryMode === undefined ? null : p.deliveryMode;
        if (name === 'getContentType') return p.contentType || null;
        break;
      }
      case 'Map':
        if (name === 'put') { if (o.immutable) throw new JavaException('java.lang.UnsupportedOperationException', '', e.line); this.sig(e, 'interface Map<String,Object>', 'put', args, [['String', 'any']]); o.m.set(args[0], args[1]); return null; }
        if (name === 'get') return o.m.has(args[0]) ? o.m.get(args[0]) : null;
        if (name === 'containsKey') return o.m.has(args[0]);
        if (name === 'size') return o.m.size;
        if (name === 'isEmpty') return !o.m.size;
        break;
      case 'List':
        if (name === 'size') return o.a.length; if (name === 'get') return o.a[args[0]]; if (name === 'isEmpty') return !o.a.length;
        break;
      case 'DeclareOk':
        if (name === 'getQueue') return o.name; if (name === 'getMessageCount') return o.count; if (name === 'getConsumerCount') return o.consumers;
        break;
      case 'Class': throw new CompileError(`cannot find symbol\n  symbol:   method ${name}\n  location: class ${o.name}`, e.line);
    }
    throw new SimLimit(`La méthode ${name}() sur ${tname(o)} n'est pas prise en charge par le simulateur.`, e.line);
  }
  strMethod(o, name, args, e) {
    switch (name) {
      case 'getBytes': {
        if (args.length > 1 || (args.length && !ACC.Charset(args[0]))) {
          if (args.length && typeof args[0] === 'string') throw new SimLimit('getBytes("nom") est accepté par Java mais non simulé : utilisez StandardCharsets.UTF_8.', e.line);
          this.sig(e, 'class String', 'getBytes', args, [[], ['Charset']]);
        }
        return { jtype: 'Bytes', b: encode(o, args.length ? args[0].name : 'UTF-8') };
      }
      case 'equals': return o === args[0];
      case 'equalsIgnoreCase': return typeof args[0] === 'string' && o.toLowerCase() === args[0].toLowerCase();
      case 'contains': return o.includes(jstr(args[0]));
      case 'startsWith': return o.startsWith(args[0]);
      case 'endsWith': return o.endsWith(args[0]);
      case 'length': return o.length;
      case 'isEmpty': return !o.length;
      case 'toUpperCase': return o.toUpperCase();
      case 'toLowerCase': return o.toLowerCase();
      case 'trim': return o.trim();
      case 'toString': return o;
      case 'replace': return o.split(jstr(args[0])).join(jstr(args[1]));
      case 'substring': return args.length === 1 ? o.substring(args[0]) : o.substring(args[0], args[1]);
    }
    throw new SimLimit(`String.${name}() n'est pas prise en charge par le simulateur.`, e.line);
  }
  factoryMethod(o, name, args, e) {
    const S = ['String'];
    switch (name) {
      case 'setHost': this.sig(e, 'class ConnectionFactory', name, args, [S]); o.host = args[0]; this.trace(name, e); return;
      case 'setPort': this.sig(e, 'class ConnectionFactory', name, args, [['int']]); o.port = args[0]; this.trace(name, e); return;
      case 'setUsername': this.sig(e, 'class ConnectionFactory', name, args, [S]); o.user = args[0]; return;
      case 'setPassword': this.sig(e, 'class ConnectionFactory', name, args, [S]); o.pass = args[0]; return;
      case 'setVirtualHost': this.sig(e, 'class ConnectionFactory', name, args, [S]); o.vhost = args[0]; return;
      case 'getHost': return o.host === undefined ? 'localhost' : o.host;
      case 'newConnection': {
        this.sig(e, 'class ConnectionFactory', name, args, [[], ['String']]);
        this.trace(name, e);
        const r = this.b.openConnection({ host: o.host, port: o.port, user: o.user, pass: o.pass, vhost: o.vhost, label: this.label });
        if (r.err) throw new JavaException(r.err.cls, r.err.msg, e.line, r.err.cause);
        return { jtype: 'Connection', c: r.conn };
      }
    }
    throw new SimLimit(`ConnectionFactory.${name}() existe dans le client Java mais n'est pas simulée dans ce TP.`, e.line);
  }
  connMethod(o, name, args, e) {
    switch (name) {
      case 'createChannel':
        this.trace(name, e);
        if (!o.c.open) throw new JavaException('com.rabbitmq.client.AlreadyClosedException', 'connection is already closed', e.line);
        return { jtype: 'Channel', ch: this.b.createChannel(o.c).ch };
      case 'close': this.b.closeConnection(o.c, 'close()'); return;
      case 'isOpen': return o.c.open;
    }
    throw new SimLimit(`Connection.${name}() existe dans le client Java mais n'est pas simulée dans ce TP.`, e.line);
  }
  chanMethod(o, name, args, e) {
    const C = 'interface Channel', b = this.b, ch = o.ch;
    switch (name) {
      case 'getChannelNumber': return ch.id;
      case 'isOpen': return ch.open;
      case 'close': if (ch.open) b.closeChannel(ch, null); return;
      case 'queueDeclare': {
        const v = this.sig(e, C, name, args, [[], ['String', 'boolean', 'boolean', 'boolean', 'Map']]);
        this.trace(name, e);
        const a = v.length ? args : ['', false, true, true, null];
        const r = this.chanOp(o, name, e, () => b.queueDeclare(ch, a[0] === null ? '' : a[0], a[1], a[2], a[3], a[4] ? toJS(a[4]) : null));
        return r ? { jtype: 'DeclareOk', name: r.name, count: r.count, consumers: r.consumers } : undefined;
      }
      case 'exchangeDeclare': {
        const v = this.sig(e, C, name, args, [['String', 'ExType'], ['String', 'ExType', 'boolean'], ['String', 'ExType', 'boolean', 'boolean', 'Map'], ['String', 'ExType', 'boolean', 'boolean', 'boolean', 'Map']]);
        this.trace(name, e);
        const type = typeof args[1] === 'string' ? args[1] : args[1].v;
        this.chanOp(o, name, e, () => b.exchangeDeclare(ch, args[0], type, v.length > 2 ? args[2] : false, v.length > 3 ? args[3] : false));
        return { jtype: 'DeclareOk' };
      }
      case 'queueBind': {
        this.sig(e, C, name, args, [['String', 'String', 'String'], ['String', 'String', 'String', 'Map']]);
        this.trace(name, e);
        this.chanOp(o, name, e, () => b.queueBind(ch, args[0], args[1], args[2], args[3] ? toJS(args[3]) : {}));
        return { jtype: 'BindOk' };
      }
      case 'basicPublish': {
        const v = this.sig(e, C, name, args, [['String', 'String', 'Props', 'byte[]'], ['String', 'String', 'boolean', 'Props', 'byte[]']]);
        this.trace(name, e);
        const props = v.length === 5 ? args[3] : args[2], body = v.length === 5 ? args[4] : args[3];
        if (body === null) throw new JavaException('java.lang.NullPointerException', 'body', e.line);
        const pp = props ? { deliveryMode: props.deliveryMode, contentType: props.contentType, headers: props.headers } : {};
        const from = this.consumerLabel || this.label;
        this.chanOp(o, name, e, () => b.publish(ch, args[0], args[1], pp, body.b, { from }));
        return;
      }
      case 'basicQos': {
        this.sig(e, C, name, args, [['int'], ['int', 'boolean']]);
        this.trace(name, e);
        if (args[0] < 0 || args[0] > 65535) throw new JavaException('java.lang.IllegalArgumentException', 'prefetchCount must be between 0 and 65535', e.line);
        this.chanOp(o, name, e, () => { ch.prefetch = args[0]; b.log('qos', { label: this.label, prefetch: args[0] }); return { ok: true }; });
        return;
      }
      case 'basicConsume': {
        const v = this.sig(e, C, name, args, [['String', 'boolean', 'DC', 'CC'], ['String', 'DC', 'CC'], ['String', 'boolean', 'String', 'DC', 'CC']]);
        this.trace(name, e);
        const q = args[0], autoAck = v.length === 3 ? false : args[1], dc = v.length === 3 ? args[1] : args[v.length - 2];
        if (this.skipConsume) { b.log('consumer.skipped', { label: this.label, queue: q }); return 'amq.ctag-arrete'; }
        const label = this.consumerLabel || this.s.consumerName(q, this.label);
        const handler = this.makeHandler(dc, label);
        const r = this.chanOp(o, name, e, () => b.consume(ch, q, autoAck, { label, handler }));
        if (r && r.tag) { this.consumerTags.push(r.tag); return r.tag; }
        return undefined;
      }
      case 'basicAck': {
        this.sig(e, C, name, args, [['long', 'boolean']]); this.trace(name, e);
        this.chanOp(o, name, e, () => b.settle(ch, args[0], args[1], 'ack')); return;
      }
      case 'basicNack': {
        this.sig(e, C, name, args, [['long', 'boolean', 'boolean']]); this.trace(name, e);
        this.chanOp(o, name, e, () => b.settle(ch, args[0], args[1], 'nack', args[2])); return;
      }
      case 'basicReject': {
        this.sig(e, C, name, args, [['long', 'boolean']]); this.trace(name, e);
        this.chanOp(o, name, e, () => b.settle(ch, args[0], false, 'reject', args[1])); return;
      }
      case 'confirmSelect':
        this.sig(e, C, name, args, [[]]); this.trace(name, e);
        this.chanOp(o, name, e, () => { ch.confirm = true; b.log('confirm.select', { label: this.label }); return { ok: true }; }); return { jtype: 'SelectOk' };
      case 'waitForConfirms': case 'waitForConfirmsOrDie': {
        this.sig(e, C, name, args, [[], ['long']]); this.trace(name, e);
        if (this.deferred) throw new SimLimit(`${name}() n'est pas simulé dans un callback de consommation.`, e.line);
        if (!ch.open) return this.chanOp(o, name, e, () => ({}));
        if (!ch.confirm) throw new JavaException('java.lang.IllegalStateException', 'Confirms not selected', e.line);
        const nacked = ch.nacked; ch.nacked = false;
        if (nacked) {
          b.log('confirm.fail', { label: this.label });
          if (name === 'waitForConfirms') return false;
          b.closeChannel(ch, { code: 200, text: 'OK', cls: 0, meth: 0 });
          throw new JavaException('java.io.IOException', 'nacks received', e.line);
        }
        b.log('confirm.ok', { label: this.label, count: ch.pubSeq });
        return name === 'waitForConfirms' ? true : undefined;
      }
      case 'messageCount': { this.sig(e, C, name, args, [['String']]); const q = b.queues.get(args[0]); if (!q) { this.chanOp(o, name, e, () => b.chErr(ch, 404, `NOT_FOUND - no queue '${args[0]}' in vhost '/'`, 50, 10)); } return q ? q.ready.length : 0; }
      case 'consumerCount': { this.sig(e, C, name, args, [['String']]); const q = b.queues.get(args[0]); return q ? q.consumers.length : 0; }
      case 'queuePurge': { this.sig(e, C, name, args, [['String']]); const q = b.queues.get(args[0]); if (q) { const n = q.ready.length; q.ready = []; b.log('purge', { queue: q.name, count: n }); } return { jtype: 'PurgeOk' }; }
    }
    if (REAL_METHODS.Channel.has(name)) throw new SimLimit(`Channel.${name}() existe dans le client Java RabbitMQ mais n'est pas simulée dans ce TP.`, e.line);
    throw new CompileError(`cannot find symbol\n  symbol:   method ${name}\n  location: interface Channel`, e.line);
  }
  makeHandler(lambda, label) {
    return (d, start) => {
      const prevDef = this.deferred, prevCur = this.cursor, prevCurrent = this.current, prevLabel = this.consumerLabel;
      this.deferred = []; this.cursor = start; this.current = d; this.consumerLabel = label;
      let error = null;
      try {
        const sc = new Scope(lambda.scope);
        sc.declare(lambda.params[0], d.consumer.tag, 'String');
        sc.declare(lambda.params[1], { jtype: 'Delivery', d }, 'Delivery');
        this.execList(lambda.body.body, sc);
      } catch (err) {
        if (err === RETURN) { /* ok */ }
        else if (err instanceof JavaException) error = err;
        else { this.s.fatal = { err, label }; this.b.halted = 'fatal'; }
      }
      const res = { actions: this.deferred, end: Math.max(this.cursor, start + 200), error };
      this.deferred = prevDef; this.cursor = prevCur; this.current = prevCurrent; this.consumerLabel = prevLabel;
      return res;
    };
  }
}
RL.Interp = Interp;

/* ------------------------------------------------------------------ session */
class Session {
  constructor(cfg) {
    cfg = cfg || {};
    this.b = new Broker();
    this.rules = cfg.rules || {};
    this.globals = new Set(Object.keys(this.rules));
    this.processed = []; this.calls = []; this.fatal = null; this.harness = null;
    this.retryQueue = cfg.retryQueue || null;
    this.names = cfg.consumerNames || {};
    this.attempts = new Map();
  }
  consumerName(queue, label) { return this.names[queue] || (label + ' \u2192 ' + queue); }
  out(source, text, kind) { this.b.log('print', { source, text, kind: kind || 'out' }); }
  run(src, opts) {
    opts = opts || {};
    const it = new Interp(this, opts);
    try { it.run(src); return { ok: true, interp: it }; }
    catch (e) { return { ok: false, error: this.report(e, opts.label || 'main'), interp: it }; }
  }
  report(e, label) {
    let r;
    if (e instanceof CompileError) r = { kind: 'compile', line: e.line, msg: e.message, label };
    else if (e instanceof JavaException) r = { kind: 'runtime', line: e.line, msg: e.full(), cls: e.cls, label };
    else if (e instanceof SimLimit) r = { kind: 'limit', line: e.line, msg: e.message, label };
    else throw e;
    const text = r.kind === 'compile' ? `${label}.java:${r.line}: error: ${r.msg}` : r.kind === 'runtime' ? `Exception in thread "main" ${r.msg}` : `Limite du simulateur (ligne ${r.line}) : ${r.msg}`;
    this.b.log('error', Object.assign({ text }, r));
    return r;
  }
  advance(ms) {
    this.b.runUntil(this.b.time + (ms === undefined ? 120000 : ms));
    if (this.fatal) {
      const r = this.report(this.fatal.err, this.fatal.label); this.fatal = null; this.b.halted = null; return r;
    }
    return null;
  }
  harnessChannel() {
    if (!this.harness || !this.harness.open) { const c = this.b.openConnection({ label: 'Banc de test' }).conn; this.harness = this.b.createChannel(c).ch; }
    return this.harness;
  }
  publish(ex, key, text, opts) {
    opts = opts || {};
    return this.b.publish(this.harnessChannel(), ex, key, { deliveryMode: opts.persistent === false ? 1 : 2, headers: opts.headers, contentType: 'text/plain' }, encode(text, 'UTF-8'), { from: opts.from || 'Banc de test' });
  }
  declare(fn) { return fn(this.b, this.harnessChannel()); }
  sink(queue, label, opts) {
    opts = opts || {};
    const conn = this.b.openConnection({ label: label }).conn, ch = this.b.createChannel(conn).ch, got = [];
    const dur = opts.duration || 300;
    const handler = (d, start) => ({ actions: [{ at: start + dur, kind: 'ack', fn: () => { got.push(d.msg.label); this.b.settle(ch, d.tag, false, 'ack'); } }], end: start + dur });
    const r = this.b.consume(ch, queue, false, { label, handler });
    return { got, r, ch };
  }
}
RL.Session = Session;

/* ------------------------------------------------------------------ helpers used by tests */
RL.q = {
  events: (s, type, f) => s.b.events.filter(e => e.type === type && (!f || f(e))),
  printed: (s, src) => s.b.events.filter(e => e.type === 'print' && (!src || e.source === src)).map(e => e.text),
  errors: s => s.b.events.filter(e => e.type === 'error' || (e.type === 'ch.close' && e.error) || e.type === 'consumer.exception')
};
})(typeof window !== 'undefined' ? window : globalThis);
