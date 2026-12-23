// Séance de l'atelier : le chrono commun à tous les étudiants.
// GET  /api/session  -> { state: 'waiting' | 'running' | 'paused' | 'ended', start, end, left, now }  (public)
// POST /api/session  {action, seconds} (réservé à l'enseignant, en-tête x-prof-key)
//      start (durée en secondes) · add (temps en plus, aussi après la fin : rouvre l'atelier) · sub (temps en moins)
//      pause · resume · stop (terminer maintenant) · reset (retour à « en attente »)
const crypto = require('crypto');
const { configured, pipeline, readBody } = require('./_redis');
const KEY = 'rl:session';
const MAX = 4 * 3600;

function allowed(req) {
  const key = process.env.PROF_KEY || '', got = String(req.headers['x-prof-key'] || '');
  if (!key || got.length !== key.length) return false;
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(key));
}
function view(s, now) {
  if (!s || !s.start) return { state: 'waiting', start: 0, end: 0, left: 0, now };
  if (s.pausedLeft) return { state: 'paused', start: s.start, end: now + s.pausedLeft, left: s.pausedLeft, now, total: s.total || 0 };
  return { state: now >= s.end ? 'ended' : 'running', start: s.start, end: s.end, left: Math.max(0, s.end - now), now, total: s.total || 0 };
}
async function read() { const [v] = await pipeline([['GET', KEY]]); try { return v ? JSON.parse(v) : null; } catch (e) { return null; } }
const secs = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 5 && n <= MAX ? n : 0; };

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!configured()) return res.status(503).json({ error: 'stockage non connecté' });
  try {
    if (req.method === 'GET') return res.status(200).json(view(await read(), Date.now()));
    if (req.method !== 'POST') return res.status(405).end();
    if (!allowed(req)) return res.status(401).json({ error: 'code enseignant requis' });
    const b = await readBody(req).catch(() => ({}));
    const now = Date.now();
    let s = await read();
    const a = b.action;
    if (a === 'start') {
      const n = secs(b.seconds); if (!n) return res.status(400).json({ error: 'durée invalide (entre 0:05 et 4:00:00)' });
      s = { start: now, end: now + n * 1000, total: n * 1000 };
    } else if (a === 'add' || a === 'sub') {
      if (!s || !s.start) return res.status(400).json({ error: 'l’atelier n’a pas commencé' });
      const n = secs(b.seconds); if (!n) return res.status(400).json({ error: 'durée invalide' });
      const d = (a === 'add' ? 1 : -1) * n * 1000;
      if (s.pausedLeft) s.pausedLeft = Math.max(1000, s.pausedLeft + d);
      else if (a === 'add' && now >= s.end) s.end = now + n * 1000; // rouvre après la fin
      else s.end = Math.max(now, s.end + d);
      s.total = Math.max(0, (s.total || 0) + d);
    } else if (a === 'pause') {
      if (!s || !s.start || s.pausedLeft || now >= s.end) return res.status(400).json({ error: 'rien à mettre en pause' });
      s.pausedLeft = s.end - now;
    } else if (a === 'resume') {
      if (!s || !s.pausedLeft) return res.status(400).json({ error: 'l’atelier n’est pas en pause' });
      s.end = now + s.pausedLeft; delete s.pausedLeft;
    } else if (a === 'stop') {
      if (!s || !s.start) return res.status(400).json({ error: 'l’atelier n’a pas commencé' });
      delete s.pausedLeft; if (now < s.end) s.end = now;
    } else if (a === 'reset') {
      s = null;
    } else return res.status(400).json({ error: 'action inconnue' });
    await pipeline(s ? [['SET', KEY, JSON.stringify(s), 'EX', String(60 * 60 * 24 * 7)]] : [['DEL', KEY]]);
    return res.status(200).json(view(s, now));
  } catch (e) { return res.status(502).json({ error: 'stockage indisponible' }); }
};
