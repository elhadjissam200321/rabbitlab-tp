// POST /api/track : chaque navigateur d'étudiant envoie l'état de sa progression.
const { configured, pipeline, readBody } = require('./_redis');
const TTL = 60 * 60 * 24 * 30; // 30 jours

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST uniquement' });
  if (!configured()) return res.status(503).json({ error: 'stockage non connecté' });
  let b;
  try { b = await readBody(req); } catch (e) { return res.status(400).json({ error: 'JSON invalide' }); }
  if (!b || typeof b !== 'object' || !/^[\w-]{8,64}$/.test(String(b.sid || ''))) return res.status(400).json({ error: 'identifiant invalide' });
  if (!Number(b.started) || String(b.name || '').trim().length < 2) return res.status(400).json({ error: 'atelier non commencé' });
  const doc = {
    sid: b.sid,
    name: String(b.name || '').slice(0, 80),
    started: Number(b.started) || 0,
    clientNow: Number(b.now) || 0,
    seen: Date.now(),
    current: String(b.current || '').slice(0, 8),
    page: String(b.page || '').slice(0, 40),
    visible: !!b.visible,
    mandatoryDone: Number(b.mandatoryDone) || 0, mandatoryTotal: Number(b.mandatoryTotal) || 0,
    extDone: Number(b.extDone) || 0, extTotal: Number(b.extTotal) || 0,
    errors: Number(b.errors) || 0,
    help: b.help && typeof b.help === 'object' ? { t: Number(b.help.t) || 0, part: String(b.help.part || '').slice(0, 8) } : null,
    trophies: Array.isArray(b.trophies) ? b.trophies.slice(0, 3).map(String) : [],
    parts: b.parts && typeof b.parts === 'object' ? b.parts : {},
    activity: Array.isArray(b.activity) ? b.activity.slice(-150).map((a) => ({ t: Number(a.t) || 0, type: String(a.type || '').slice(0, 20), part: a.part ? String(a.part).slice(0, 8) : null, detail: String(a.detail || '').slice(0, 200) })) : [],
  };
  // Séance et corrections de l'enseignant
  let ses = null, o = null;
  try {
    const [sv, ov] = await pipeline([['GET', 'rl:session'], ['GET', 'rl:o:' + doc.sid]]);
    ses = sv ? JSON.parse(sv) : null; o = ov ? JSON.parse(ov) : null;
  } catch (e) { /* on enregistre normalement */ }
  const reply = { name: o && o.name || null, helpDone: o && o.helpDone || 0, deleted: !!(o && o.deleted) };
  if (o && o.deleted) return res.status(200).json(reply);
  // Après la fin du chrono (10 s de marge), les scores sont figés : on n'accepte plus de nouvelles réponses.
  if (ses && ses.end && !ses.pausedLeft && Date.now() > ses.end + 10000) return res.status(200).json(reply);
  const json = JSON.stringify(doc);
  if (json.length > 80000) return res.status(413).json({ error: 'trop volumineux' });
  try {
    await pipeline([['SET', 'rl:s:' + doc.sid, json, 'EX', String(TTL)], ['SADD', 'rl:ids', doc.sid], ['EXPIRE', 'rl:ids', String(TTL)]]);
  } catch (e) { return res.status(502).json({ error: 'stockage indisponible' }); }
  res.status(200).json(reply);
};
