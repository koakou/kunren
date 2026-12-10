// Opérations : guerre, capture, missions. Mobilisation de bataillons entiers, rotations,
// confirmations de présence, compte rendu, distinctions.
const router = require('express').Router();
const { all, get, run, tx, getSetting } = require('../db');
const core = require('../core');
const lists = require('../lists');
const { rotation } = require('./battalions');
const { h, needNinja, needPerm, str, int, oneOf, date, HttpError } = require('../http');

const STATUS = ['planifiee', 'en_cours', 'terminee', 'annulee'];
const hasTarget = (kind) => (getSetting('operationKinds') || []).some((k) => k.key === kind && k.target);
const TARGET = ['en_fuite', 'localisee', 'capturee', 'ramenee', 'perdue'];
const staff = (u) => core.can(u, 'operation.manage');

function visibleOps(user) {
  if (staff(user)) return all('SELECT * FROM operations ORDER BY CASE status WHEN \'en_cours\' THEN 0 WHEN \'planifiee\' THEN 1 ELSE 2 END, starts_at DESC');
  return all(`SELECT o.* FROM operations o WHERE EXISTS (SELECT 1 FROM operation_members m WHERE m.operation_id = o.id AND m.user_id = ?)
              ORDER BY o.starts_at DESC`, user.id);
}

router.get('/operations', needNinja, h((req, res) => {
  const ops = visibleOps(req.user).map((o) => ({
    ...o,
    battalions: all('SELECT b.id, b.name, b.color FROM operation_battalions ob JOIN battalions b ON b.id = ob.battalion_id WHERE ob.operation_id = ?', o.id),
    counts: get(`SELECT COUNT(*) AS total, SUM(response = 'present') AS present, SUM(response = 'absent') AS absent, SUM(response = 'en_attente') AS pending
                 FROM operation_members WHERE operation_id = ?`, o.id),
    my_response: (get('SELECT response FROM operation_members WHERE operation_id = ? AND user_id = ?', o.id, req.user.id) || {}).response || null,
  }));
  res.json(ops);
}));

router.get('/operations/:id', needNinja, h((req, res) => {
  const o = get('SELECT o.*, u.char_name AS author FROM operations o LEFT JOIN users u ON u.id = o.created_by WHERE o.id = ?', Number(req.params.id));
  if (!o) throw new HttpError(404, 'Opération introuvable');
  const mine = get('SELECT * FROM operation_members WHERE operation_id = ? AND user_id = ?', o.id, req.user.id);
  if (!staff(req.user) && !mine) throw new HttpError(404, 'Opération introuvable');
  o.can_manage = staff(req.user);
  o.my = mine || null;
  o.battalions = all('SELECT b.id, b.name, b.color, ob.at FROM operation_battalions ob JOIN battalions b ON b.id = ob.battalion_id WHERE ob.operation_id = ?', o.id);
  o.members = all(`SELECT m.*, u.char_name, u.display_name, u.avatar, u.grade, c.name AS clan, c.gifts AS clan_gifts, u.gifts,
                   (SELECT GROUP_CONCAT(b.name, ' · ') FROM assignments a JOIN battalions b ON b.id = a.battalion_id JOIN operation_battalions ob ON ob.battalion_id = b.id AND ob.operation_id = m.operation_id
                    WHERE a.user_id = u.id AND a.end_at IS NULL) AS via
                   FROM operation_members m JOIN users u ON u.id = m.user_id LEFT JOIN clans c ON c.id = u.clan_id
                   WHERE m.operation_id = ? ORDER BY m.response, u.char_name COLLATE NOCASE`, o.id);
  if (o.can_manage) o.rotation = rotation();
  res.json(o);
}));

function readOp(body, partial) {
  const f = {};
  if (!partial || 'kind' in body) f.kind = oneOf(body.kind || lists.keys('operationKinds')[0], lists.keys('operationKinds'), 'Type');
  if (!partial || 'name' in body) f.name = str(body.name, { max: 120, required: true, name: 'Nom' });
  if (!partial || 'starts_at' in body) f.starts_at = date(body.starts_at, 'Date', false);
  if (!partial || 'location' in body) f.location = str(body.location, { max: 120 });
  if (!partial || 'objectives' in body) f.objectives = str(body.objectives, { max: 4000 });
  if (!partial || 'target_name' in body) f.target_name = str(body.target_name, { max: 120 });
  if ('target_status' in body) f.target_status = body.target_status ? oneOf(body.target_status, TARGET, 'Statut de la cible') : null;
  if ('report' in body) f.report = str(body.report, { max: 10000 });
  if ('losses' in body) f.losses = str(body.losses, { max: 2000 });
  if ('status' in body) f.status = oneOf(body.status, STATUS, 'Statut');
  return f;
}

router.post('/operations', needPerm('operation.manage'), h((req, res) => {
  const f = readOp(req.body, false);
  if (hasTarget(f.kind) && !f.target_status) f.target_status = 'en_fuite';
  const keys = Object.keys(f);
  const r = run(`INSERT INTO operations(${keys.join(',')}, created_by) VALUES (${keys.map(() => '?').join(',')}, ?)`, ...keys.map((k) => f[k]), req.user.id);
  core.audit(req.user, 'opération déclarée', f.name, f.kind);
  let mobilized = 0;
  if (Array.isArray(req.body.battalion_ids) && req.body.battalion_ids.length) mobilized = mobilize(r.id, req.body.battalion_ids.map(Number), req.user);
  res.status(201).json({ id: r.id, mobilized });
}));

router.patch('/operations/:id', needPerm('operation.manage'), h((req, res) => {
  const o = get('SELECT * FROM operations WHERE id = ?', Number(req.params.id));
  if (!o) throw new HttpError(404, 'Opération introuvable');
  const f = readOp(req.body, true);
  const keys = Object.keys(f);
  if (keys.length) run(`UPDATE operations SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => f[k]), o.id);
  const members = all('SELECT user_id FROM operation_members WHERE operation_id = ?', o.id).map((m) => m.user_id);
  if (f.status && f.status !== o.status) {
    const labels = { en_cours: 'a commencé', terminee: 'est terminée', annulee: 'est annulée', planifiee: 'est replanifiée' };
    core.notify(members, `${o.name} ${labels[f.status]}`, f.status === 'terminee' ? 'Merci pour ton engagement.' : null, `#/operations/${o.id}`);
    if (f.status === 'terminee') for (const m of all("SELECT user_id FROM operation_members WHERE operation_id = ? AND response = 'present'", o.id)) core.addXp(m.user_id, 30);
    core.discord(null, { title: `⚔ ${o.name} ${labels[f.status]}` });
  }
  if (f.target_status && f.target_status !== o.target_status) core.notify(members, `Cible : ${f.target_status.replace('_', ' ')}`, o.target_name, `#/operations/${o.id}`);
  core.audit(req.user, 'opération modifiée', o.name, keys.join(', '));
  res.json({ ok: true });
}));

/** Mobilise des bataillons entiers en un clic : tous leurs membres sont ajoutés et prévenus. */
function mobilize(opId, battalionIds, actor) {
  const o = get('SELECT * FROM operations WHERE id = ?', opId);
  let added = 0;
  const names = [];
  tx(() => {
    for (const bid of battalionIds) {
      const b = get("SELECT * FROM battalions WHERE id = ? AND status = 'actif'", bid);
      if (!b) continue;
      names.push(b.name);
      run('INSERT OR IGNORE INTO operation_battalions(operation_id, battalion_id) VALUES (?,?)', opId, bid);
      for (const uid of core.battalionMembers(bid)) {
        const r = run('INSERT OR IGNORE INTO operation_members(operation_id, user_id) VALUES (?,?)', opId, uid);
        if (r.changes) added++;
      }
    }
  });
  const members = all("SELECT user_id FROM operation_members WHERE operation_id = ? AND response = 'en_attente'", opId).map((m) => m.user_id);
  core.notify(members, `🔴 Mobilisation : ${o.name}`, `${names.join(', ')}${o.starts_at ? ' – ' + new Date(o.starts_at).toLocaleString('fr-FR', { timeZone: process.env.TZ_DISPLAY || 'Europe/Paris' }) : ''}${o.location ? ' – ' + o.location : ''}. Confirme ta présence.`, `#/operations/${opId}`);
  core.discord(`@here Mobilisation : **${o.name}**`, { title: `🔴 Mobilisation – ${o.name}`, description: `Bataillons : ${names.join(', ')}\n${o.objectives || ''}`, color: 0xb03a2e });
  core.audit(actor, 'mobilisation', o.name, names.join(', '));
  return added;
}
router.post('/operations/:id/mobilize', needPerm('operation.manage'), h((req, res) => {
  if (!get('SELECT 1 AS x FROM operations WHERE id = ?', Number(req.params.id))) throw new HttpError(404, 'Opération introuvable');
  let ids = (req.body.battalion_ids || []).map(Number);
  if (req.body.suggest) {
    const n = int(req.body.suggest, { min: 1, max: 20 }) || 1;
    const already = all('SELECT battalion_id FROM operation_battalions WHERE operation_id = ?', Number(req.params.id)).map((r) => r.battalion_id);
    ids = rotation().filter((b) => !already.includes(b.id) && b.members > 0 && (!req.body.kind || b.kind === req.body.kind)).slice(0, n).map((b) => b.id);
  }
  if (!ids.length) throw new HttpError(400, 'Aucun bataillon à mobiliser');
  res.json({ ok: true, added: mobilize(Number(req.params.id), ids, req.user), battalions: ids });
}));
router.delete('/operations/:id/battalions/:bid', needPerm('operation.manage'), h((req, res) => {
  const opId = Number(req.params.id); const bid = Number(req.params.bid);
  run('DELETE FROM operation_battalions WHERE operation_id = ? AND battalion_id = ?', opId, bid);
  run(`DELETE FROM operation_members WHERE operation_id = ? AND user_id IN (SELECT user_id FROM assignments WHERE battalion_id = ? AND end_at IS NULL)
       AND user_id NOT IN (SELECT a.user_id FROM assignments a JOIN operation_battalions ob ON ob.battalion_id = a.battalion_id WHERE ob.operation_id = ? AND a.end_at IS NULL)
       AND response = 'en_attente'`, opId, bid, opId);
  core.audit(req.user, 'démobilisation', `opération #${opId}`, `bataillon #${bid}`);
  res.json({ ok: true });
}));

// Ajout individuel (renfort, membre de clan particulier pour une capture…)
router.post('/operations/:id/members', needPerm('operation.manage'), h((req, res) => {
  const uid = int(req.body.user_id, { required: true, name: 'Ninja' });
  const o = get('SELECT * FROM operations WHERE id = ?', Number(req.params.id));
  if (!o) throw new HttpError(404, 'Opération introuvable');
  run('INSERT OR IGNORE INTO operation_members(operation_id, user_id, role, means) VALUES (?,?,?,?)', o.id, uid, str(req.body.role, { max: 120 }), str(req.body.means, { max: 500 }));
  core.notify(uid, `Mobilisation : ${o.name}`, 'Tu es appelé en renfort. Confirme ta présence.', `#/operations/${o.id}`);
  res.status(201).json({ ok: true });
}));
router.put('/operations/:id/members/:user', needPerm('operation.manage'), h((req, res) => {
  const f = {};
  if ('role' in req.body) f.role = str(req.body.role, { max: 120 });
  if ('means' in req.body) f.means = str(req.body.means, { max: 500 });
  if ('distinction' in req.body) f.distinction = str(req.body.distinction, { max: 200 });
  if ('response' in req.body) f.response = oneOf(req.body.response, ['en_attente', 'present', 'absent'], 'Réponse');
  const keys = Object.keys(f);
  if (keys.length) run(`UPDATE operation_members SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE operation_id = ? AND user_id = ?`, ...keys.map((k) => f[k]), Number(req.params.id), Number(req.params.user));
  if (f.distinction) core.notify(Number(req.params.user), 'Distinction au combat', f.distinction, `#/operations/${req.params.id}`);
  res.json({ ok: true });
}));
router.delete('/operations/:id/members/:user', needPerm('operation.manage'), h((req, res) => {
  run('DELETE FROM operation_members WHERE operation_id = ? AND user_id = ?', Number(req.params.id), Number(req.params.user));
  res.json({ ok: true });
}));

// Confirmation de présence par le ninja mobilisé
router.post('/operations/:id/respond', needNinja, h((req, res) => {
  const response = oneOf(req.body.response, ['present', 'absent'], 'Réponse');
  const r = run('UPDATE operation_members SET response = ? WHERE operation_id = ? AND user_id = ?', response, Number(req.params.id), req.user.id);
  if (!r.changes) throw new HttpError(404, 'Tu n\'es pas mobilisé sur cette opération');
  res.json({ ok: true });
}));

module.exports = router;
