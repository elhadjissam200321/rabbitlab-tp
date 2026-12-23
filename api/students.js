// GET    /api/students : données de tous les étudiants (tableau de bord enseignant), corrections de l'enseignant appliquées.
// POST   /api/students : action de l'enseignant sur un étudiant {sid, action, value}
//        rename (nouveau nom) · exclude / include (hors concours) · adjust (points en plus ou en moins) · helpdone (aide traitée) · delete
// DELETE /api/students : efface toutes les données et la séance.
// Toutes les requêtes exigent l'en-tête x-prof-key.
const crypto = require('crypto');
const { configured, pipeline, readBody } = require('./_redis');
const TTL = String(60 * 60 * 24 * 30);

function allowed(req) {
  const key = process.env.PROF_KEY || '';
  const got = String(req.headers['x-prof-key'] || '');
  if (!key || got.length !== key.length) return false;
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(key));
}
// Les corrections de l'enseignant sont stockées à part (rl:o:<sid>) : le navigateur de l'étudiant ne peut pas les écraser.
function merge(s, o) {
  if (!o) return s;
  if (o.name) { s.origName = s.name; s.name = o.name; }
  if (o.excluded) s.excluded = true;
  if (o.adj) s.adj = o.adj;
  if (o.helpDone && s.help && s.help.t <= o.helpDone) s.help = null;
  return s;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!allowed(req)) return res.status(401).json({ error: 'code enseignant incorrect' });
  if (!configured()) return res.status(503).json({ error: 'stockage non connecté' });
  try {
    const [ids] = await pipeline([['SMEMBERS', 'rl:ids']]);
    if (req.method === 'DELETE') {
      const cmds = [];
      for (const id of ids || []) { cmds.push(['DEL', 'rl:s:' + id]); cmds.push(['DEL', 'rl:o:' + id]); }
      cmds.push(['DEL', 'rl:ids']); cmds.push(['DEL', 'rl:session']);
      await pipeline(cmds);
      return res.status(200).json({ deleted: (ids || []).length });
    }
    if (req.method === 'POST') {
      const b = await readBody(req).catch(() => ({}));
      const sid = String(b.sid || '');
      if (!/^[\w-]{8,64}$/.test(sid)) return res.status(400).json({ error: 'identifiant invalide' });
      const [ov] = await pipeline([['GET', 'rl:o:' + sid]]);
      let o = {}; try { o = ov ? JSON.parse(ov) : {}; } catch (e) { o = {}; }
      if (b.action === 'rename') {
        const v = String(b.value || '').trim().replace(/\s+/g, ' ');
        if (v.length < 3 || v.length > 80) return res.status(400).json({ error: 'nom entre 3 et 80 caractères' });
        o.name = v;
      } else if (b.action === 'exclude') o.excluded = true;
      else if (b.action === 'include') delete o.excluded;
      else if (b.action === 'adjust') {
        const v = Math.round(Number(b.value));
        if (!Number.isFinite(v) || Math.abs(v) > 900) return res.status(400).json({ error: 'ajustement entre −900 et +900' });
        if (v) o.adj = v; else delete o.adj;
      } else if (b.action === 'helpdone') o.helpDone = Date.now();
      else if (b.action === 'delete') {
        // l'étudiant est retiré ; son navigateur ne pourra plus le réinscrire
        await pipeline([['DEL', 'rl:s:' + sid], ['SREM', 'rl:ids', sid], ['SET', 'rl:o:' + sid, JSON.stringify({ deleted: true }), 'EX', TTL]]);
        return res.status(200).json({ ok: true });
      } else return res.status(400).json({ error: 'action inconnue' });
      await pipeline([['SET', 'rl:o:' + sid, JSON.stringify(o), 'EX', TTL]]);
      return res.status(200).json({ ok: true, override: o });
    }
    if (req.method !== 'GET') return res.status(405).end();
    let students = [];
    if (ids && ids.length) {
      const [vals, ovs] = await pipeline([['MGET', ...ids.map((id) => 'rl:s:' + id)], ['MGET', ...ids.map((id) => 'rl:o:' + id)]]);
      const gone = [];
      vals.forEach((v, i) => {
        if (!v) { gone.push(ids[i]); return; }
        try { let o = null; try { o = ovs[i] ? JSON.parse(ovs[i]) : null; } catch (e) { o = null; } if (o && o.deleted) return; students.push(merge(JSON.parse(v), o)); } catch (e) { /* ignore */ }
      });
      if (gone.length) await pipeline([['SREM', 'rl:ids', ...gone]]);
    }
    res.status(200).json({ now: Date.now(), students });
  } catch (e) { res.status(502).json({ error: 'stockage indisponible' }); }
};
