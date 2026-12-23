// GET /api/students : données de tous les étudiants (tableau de bord enseignant).
// DELETE /api/students : efface toutes les données. Les deux exigent l'en-tête x-prof-key.
const crypto = require('crypto');
const { configured, pipeline } = require('./_redis');

function allowed(req) {
  const key = process.env.PROF_KEY || '';
  const got = String(req.headers['x-prof-key'] || '');
  if (!key || got.length !== key.length) return false;
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(key));
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!allowed(req)) return res.status(401).json({ error: 'code enseignant incorrect' });
  if (!configured()) return res.status(503).json({ error: 'stockage non connecté' });
  try {
    const [ids] = await pipeline([['SMEMBERS', 'rl:ids']]);
    if (req.method === 'DELETE') {
      const cmds = (ids || []).map((id) => ['DEL', 'rl:s:' + id]); cmds.push(['DEL', 'rl:ids']); cmds.push(['DEL', 'rl:session']);
      await pipeline(cmds);
      return res.status(200).json({ deleted: (ids || []).length });
    }
    if (req.method !== 'GET') return res.status(405).end();
    let students = [];
    if (ids && ids.length) {
      const [vals] = await pipeline([['MGET', ...ids.map((id) => 'rl:s:' + id)]]);
      const gone = [];
      vals.forEach((v, i) => { if (v) { try { students.push(JSON.parse(v)); } catch (e) { /* ignore */ } } else gone.push(ids[i]); });
      if (gone.length) await pipeline([['SREM', 'rl:ids', ...gone]]);
    }
    res.status(200).json({ now: Date.now(), students });
  } catch (e) { res.status(502).json({ error: 'stockage indisponible' }); }
};
