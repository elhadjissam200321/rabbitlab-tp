// Séance de l'atelier : le chrono commun à tous les étudiants.
// GET  /api/session            -> { state: 'waiting' | 'running' | 'ended', start, end, now }  (public)
// POST /api/session {action}   -> start (avec minutes), stop, reset. Réservé à l'enseignant (x-prof-key).
const crypto = require('crypto');
const { configured, pipeline, readBody } = require('./_redis');
const KEY = 'rl:session';

function allowed(req) {
  const key = process.env.PROF_KEY || '', got = String(req.headers['x-prof-key'] || '');
  if (!key || got.length !== key.length) return false;
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(key));
}
function view(s, now) {
  if (!s || !s.start) return { state: 'waiting', start: 0, end: 0, now };
  return { state: now >= s.end ? 'ended' : 'running', start: s.start, end: s.end, now };
}
async function read() { const [v] = await pipeline([['GET', KEY]]); try { return v ? JSON.parse(v) : null; } catch (e) { return null; } }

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
    if (b.action === 'start') {
      const min = Math.min(180, Math.max(1, Number(b.minutes) || 30));
      s = { start: now, end: now + min * 60000 };
    } else if (b.action === 'stop') {
      if (s && s.start && now < s.end) s.end = now;
    } else if (b.action === 'reset') {
      s = null;
    } else return res.status(400).json({ error: 'action inconnue' });
    await pipeline(s ? [['SET', KEY, JSON.stringify(s), 'EX', String(60 * 60 * 24 * 7)]] : [['DEL', KEY]]);
    return res.status(200).json(view(s, now));
  } catch (e) { return res.status(502).json({ error: 'stockage indisponible' }); }
};
