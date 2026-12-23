// local test: fake Upstash REST + static files + /api routes
const http = require('http'), fs = require('fs'), path = require('path');
const store = new Map(), sets = new Map();
const fake = http.createServer((req, res) => { let b = ''; req.on('data', c => b += c); req.on('end', () => {
  const out = JSON.parse(b).map(([c, ...a]) => { c = c.toUpperCase();
    if (c === 'SET') { store.set(a[0], a[1]); return { result: 'OK' }; }
    if (c === 'SADD') { const s = sets.get(a[0]) || new Set(); a.slice(1).forEach(x => s.add(x)); sets.set(a[0], s); return { result: 1 }; }
    if (c === 'GET') return { result: store.has(a[0]) ? store.get(a[0]) : null };
    if (c === 'EXPIRE') return { result: 1 };
    if (c === 'SMEMBERS') return { result: [...(sets.get(a[0]) || [])] };
    if (c === 'MGET') return { result: a.map(k => store.has(k) ? store.get(k) : null) };
    if (c === 'SREM') { const s = sets.get(a[0]); if (s) a.slice(1).forEach(x => s.delete(x)); return { result: 1 }; }
    if (c === 'DEL') { store.delete(a[0]); sets.delete(a[0]); return { result: 1 }; }
    return { error: 'unknown ' + c }; });
  res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(out)); }); });
fake.listen(8788);
process.env.KV_REST_API_URL = 'http://127.0.0.1:8788'; process.env.KV_REST_API_TOKEN = 'x'; process.env.PROF_KEY = 'test-key-123';
const root = '/home/claude/rabbitlab-tp';
const track = require(root + '/api/track.js'), students = require(root + '/api/students.js'), ranking = require(root + '/api/ranking.js'), session = require(root + '/api/session.js');
http.createServer((req, res) => {
  res.status = (c) => { res.statusCode = c; return res; }; res.json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
  const u = req.url.split('?')[0];
  if (u === '/api/track') return track(req, res);
  if (u === '/api/students') return students(req, res);
  if (u === '/api/session') return session(req, res);
  if (u === '/api/ranking') { req.query = Object.fromEntries(new URLSearchParams(req.url.split('?')[1] || '')); return ranking(req, res); }
  let f = u === '/' ? '/index.html' : u === '/prof' ? '/prof.html' : u;
  fs.readFile(path.join(root, f), (e, d) => { if (e) { res.statusCode = 404; return res.end('nf'); } res.setHeader('content-type', f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream'); res.end(d); });
}).listen(8787, () => console.log('up'));
