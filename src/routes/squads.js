// Escouades : captures de drapeau, petites missions. Rattachement optionnel à un bataillon.
const router = require('express').Router();
const { all, get, run } = require('../db');
const core = require('../core');
const { h, needNinja, str, int, HttpError } = require('../http');

const canEdit = (user, s) => core.can(user, 'squad.manage') || s.leader_id === user.id || (s.battalion_id && core.canManageBattalion(user, s.battalion_id));
const canCreate = (user, bid) => core.can(user, 'squad.manage') || core.can(user, 'event.create') || (bid && core.canManageBattalion(user, bid));

router.get('/squads', needNinja, h((req, res) => {
  const rows = all(`SELECT s.*, u.char_name AS leader, b.name AS battalion, b.color,
                    (SELECT COUNT(*) FROM squad_members m WHERE m.squad_id = s.id) AS members,
                    EXISTS (SELECT 1 FROM squad_members m WHERE m.squad_id = s.id AND m.user_id = ?) AS is_member
                    FROM squads s LEFT JOIN users u ON u.id = s.leader_id LEFT JOIN battalions b ON b.id = s.battalion_id ORDER BY s.name`, req.user.id);
  res.json(rows.map((s) => ({ ...s, can_edit: canEdit(req.user, s) })));
}));
router.get('/squads/:id', needNinja, h((req, res) => {
  const s = get('SELECT s.*, u.char_name AS leader, b.name AS battalion FROM squads s LEFT JOIN users u ON u.id = s.leader_id LEFT JOIN battalions b ON b.id = s.battalion_id WHERE s.id = ?', Number(req.params.id));
  if (!s) throw new HttpError(404, 'Escouade introuvable');
  s.members = all(`SELECT u.id, u.char_name, u.display_name, u.avatar, u.grade, u.xp FROM squad_members m JOIN users u ON u.id = m.user_id WHERE m.squad_id = ? ORDER BY u.char_name`, s.id);
  s.can_edit = canEdit(req.user, s);
  res.json(s);
}));
router.post('/squads', needNinja, h((req, res) => {
  const bid = int(req.body.battalion_id, { min: 1 });
  if (!canCreate(req.user, bid)) throw new HttpError(403, 'Droits insuffisants');
  const leader = int(req.body.leader_id, { min: 1 }) || req.user.id;
  const r = run('INSERT INTO squads(name, purpose, leader_id, battalion_id) VALUES (?,?,?,?)', str(req.body.name, { max: 80, required: true, name: 'Nom' }), str(req.body.purpose, { max: 500 }), leader, bid);
  run('INSERT OR IGNORE INTO squad_members(squad_id, user_id) VALUES (?,?)', r.id, leader);
  core.audit(req.user, 'escouade créée', req.body.name);
  res.status(201).json({ id: r.id });
}));
router.patch('/squads/:id', needNinja, h((req, res) => {
  const s = get('SELECT * FROM squads WHERE id = ?', Number(req.params.id));
  if (!s) throw new HttpError(404, 'Escouade introuvable');
  if (!canEdit(req.user, s)) throw new HttpError(403, 'Droits insuffisants');
  const f = {};
  if ('name' in req.body) f.name = str(req.body.name, { max: 80, required: true, name: 'Nom' });
  if ('purpose' in req.body) f.purpose = str(req.body.purpose, { max: 500 });
  if ('leader_id' in req.body) f.leader_id = int(req.body.leader_id, { min: 1 });
  if ('battalion_id' in req.body) f.battalion_id = int(req.body.battalion_id, { min: 1 });
  const keys = Object.keys(f);
  if (keys.length) run(`UPDATE squads SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => f[k]), s.id);
  if (f.leader_id) run('INSERT OR IGNORE INTO squad_members(squad_id, user_id) VALUES (?,?)', s.id, f.leader_id);
  res.json({ ok: true });
}));
router.delete('/squads/:id', needNinja, h((req, res) => {
  const s = get('SELECT * FROM squads WHERE id = ?', Number(req.params.id));
  if (!s) throw new HttpError(404, 'Escouade introuvable');
  if (!canEdit(req.user, s)) throw new HttpError(403, 'Droits insuffisants');
  run('DELETE FROM squads WHERE id = ?', s.id);
  core.audit(req.user, 'escouade dissoute', s.name);
  res.json({ ok: true });
}));
router.post('/squads/:id/members', needNinja, h((req, res) => {
  const s = get('SELECT * FROM squads WHERE id = ?', Number(req.params.id));
  if (!s) throw new HttpError(404, 'Escouade introuvable');
  if (!canEdit(req.user, s)) throw new HttpError(403, 'Droits insuffisants');
  const uid = int(req.body.user_id, { required: true, name: 'Ninja' });
  if (!get('SELECT 1 AS x FROM users WHERE id = ?', uid)) throw new HttpError(404, 'Ninja introuvable');
  run('INSERT OR IGNORE INTO squad_members(squad_id, user_id) VALUES (?,?)', s.id, uid);
  core.notify(uid, `Escouade : ${s.name}`, 'Tu as été ajouté à une escouade.', '#/escouades');
  res.status(201).json({ ok: true });
}));
router.delete('/squads/:id/members/:user', needNinja, h((req, res) => {
  const s = get('SELECT * FROM squads WHERE id = ?', Number(req.params.id));
  if (!s) throw new HttpError(404, 'Escouade introuvable');
  const uid = Number(req.params.user);
  if (uid !== req.user.id && !canEdit(req.user, s)) throw new HttpError(403, 'Droits insuffisants');
  run('DELETE FROM squad_members WHERE squad_id = ? AND user_id = ?', s.id, uid);
  res.json({ ok: true });
}));
module.exports = router;
