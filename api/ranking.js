// GET /api/ranking?sid=… : classement (nom, score, parties). Réservé à l'enseignant (en-tête x-prof-key) :
// le classement reste caché aux étudiants jusqu'à la fin de l'atelier.
const crypto = require('crypto');
function authorized(req) { const key = process.env.PROF_KEY || ''; const got = String(req.headers['x-prof-key'] || ''); if (!key || got.length !== key.length) return false; return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(key)); }
const { configured, pipeline } = require('./_redis');
const PTS = { p01: 100, p02: 100, p03: 100, p04: 100, p05: 100, p06: 100, b1: 100, b2: 100, b3: 100 };
function score(s) { let t = 0; for (const id in PTS) { const p = (s.parts || {})[id]; if (p && p.s === 'done') t += Math.round(PTS[id] * Math.max(0.3, 1 - 0.1 * (p.f || 0) - 0.15 * (p.h || 0))); } return t; }
function elapsed(s) { let m = 0; for (const k in s.parts || {}) m = Math.max(m, s.parts[k].d || 0); return m && s.started ? m - s.started : Infinity; }
const STAFF = /\s*-\s*test\s*$/i;
function done(s) { return Object.values(s.parts || {}).filter(p => p && p.s === 'done').length; }

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).end();
  if (!authorized(req)) return res.status(401).json({ error: 'réservé à l’enseignant' });
  if (!configured()) return res.status(503).json({ error: 'stockage non connecté' });
  try {
    const [ids] = await pipeline([['SMEMBERS', 'rl:ids']]);
    let list = []; const staff = new Set();
    if (ids && ids.length) {
      const [vals] = await pipeline([['MGET', ...ids.map((id) => 'rl:s:' + id)]]);
      for (const v of vals) { if (!v) continue; try { const s = JSON.parse(v); if (STAFF.test(String(s.name || ''))) { staff.add(s.sid); continue; } list.push({ sid: s.sid, name: s.name, score: score(s), done: done(s), el: elapsed(s) }); } catch (e) { /* ignore */ } }
    }
    list.sort((a, b) => b.score - a.score || a.el - b.el || String(a.name).localeCompare(String(b.name)));
    const sid = String(req.query && req.query.sid || '');
    const mine = list.findIndex((x) => x.sid === sid);
    const row = (x, i) => ({ rank: i + 1, name: x.name, score: x.score, done: x.done });
    res.status(200).json({ total: list.length, top: list.slice(0, 5).map(row), me: mine >= 0 ? row(list[mine], mine) : staff.has(sid) ? { staff: true } : null });
  } catch (e) { res.status(502).json({ error: 'stockage indisponible' }); }
};
