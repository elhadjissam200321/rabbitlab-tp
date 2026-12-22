// GET /api/health : vérifie que le stockage répond (aucune donnée personnelle).
const { configured, pipeline } = require('./_redis');
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!configured()) return res.status(503).json({ storage: 'non connecté' });
  try { const [pong, n] = await pipeline([['PING'], ['SCARD', 'rl:ids']]); res.status(200).json({ storage: pong === 'PONG' ? 'ok' : pong, students: n, profKey: Boolean(process.env.PROF_KEY) }); }
  catch (e) { res.status(502).json({ storage: 'erreur', detail: String(e.message).slice(0, 80) }); }
};
