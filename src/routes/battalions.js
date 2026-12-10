// Annuaire des bataillons, gestion, affectations, fusion, rotation.
const router = require('express').Router();
const { all, get, run, tx, getSetting } = require('../db');
const core = require('../core');
const { h, needAuth, needPerm, str, int, oneOf, HttpError } = require('../http');

const isStaff = (u) => core.can(u, 'battalion.manage_all') || core.can(u, 'scouting.review') || core.can(u, 'assignment.edit') || core.can(u, 'battalion.admin');
function canSee(b, user) {
  if (b.visibility !== 'staff') return true;
  return isStaff(user) || (user && (user.battalions.includes(b.id) || user.ledBattalions.includes(b.id)));
}
function canSeeMembers(b, user) {
  if (!user || !core.can(user, 'battalion.view_full')) return false;
  if (b.visibility === 'public') return true;
  return isStaff(user) || user.battalions.includes(b.id) || user.ledBattalions.includes(b.id);
}

router.get('/battalions', h((req, res) => {
  const rows = all(`SELECT b.*, u.char_name AS chief_name, u.display_name AS chief_display,
                    (SELECT COUNT(*) FROM assignments a WHERE a.battalion_id = b.id AND a.end_at IS NULL) AS members,
                    c.title AS req_course
                    FROM battalions b LEFT JOIN users u ON u.id = b.chief_id LEFT JOIN courses c ON c.id = b.req_course_id
                    WHERE b.status = 'actif' OR ? ORDER BY b.kind, b.name`, req.query.all === '1' && core.can(req.user, 'battalion.admin'));
  res.json(rows.filter((b) => canSee(b, req.user)).map((b) => {
    const out = { ...b, chief: b.chief_name || b.chief_display || null };
    if (req.user) {
      out.is_member = req.user.battalions.includes(b.id);
      out.can_manage = core.canManageBattalion(req.user, b.id);
      if (b.kind === 'special') out.eligibility = core.eligibility(req.user, b);
      out.pending_application = !!get("SELECT 1 AS x FROM applications WHERE user_id = ? AND battalion_id = ? AND status IN ('en_attente','test','rendu')", req.user.id, b.id);
    }
    if (!core.can(req.user, 'battalion.view_full')) { delete out.members; }
    return out;
  }));
}));

router.get('/battalions/:id', h((req, res) => {
  const b = get(`SELECT b.*, u.char_name AS chief_name, u.display_name AS chief_display, c.title AS req_course
                 FROM battalions b LEFT JOIN users u ON u.id = b.chief_id LEFT JOIN courses c ON c.id = b.req_course_id WHERE b.id = ?`, Number(req.params.id));
  if (!b || !canSee(b, req.user)) throw new HttpError(404, 'Bataillon introuvable');
  const now = new Date().toISOString();
  const out = {
    ...b, chief: b.chief_name || b.chief_display || null,
    member_count: core.memberCount(b.id),
    upcoming: all("SELECT * FROM events WHERE battalion_id = ? AND status = 'prevu' AND starts_at >= ? ORDER BY starts_at LIMIT 10", b.id, now),
    courses: all('SELECT id, title, category FROM courses WHERE unlock_battalion_id = ? AND active = 1', b.id),
    test: get('SELECT id, title, duration_min FROM tests WHERE battalion_id = ? AND active = 1', b.id) || null,
  };
  if (req.user) {
    out.is_member = req.user.battalions.includes(b.id);
    out.can_manage = core.canManageBattalion(req.user, b.id);
    out.can_assign = core.can(req.user, 'assignment.edit');
    out.can_admin = core.can(req.user, 'battalion.admin');
    if (b.kind === 'special') out.eligibility = core.eligibility(req.user, b);
    out.pending_application = !!get("SELECT 1 AS x FROM applications WHERE user_id = ? AND battalion_id = ? AND status IN ('en_attente','test','rendu')", req.user.id, b.id);
  }
  if (canSeeMembers(b, req.user)) {
    out.members = all(`SELECT u.id, u.char_name, u.display_name, u.avatar, u.grade, u.xp, u.chakra, a.start_at,
                       (SELECT COUNT(*) FROM registrations r JOIN events e ON e.id = r.event_id WHERE r.user_id = u.id AND e.battalion_id = ? AND r.presence = 'present') AS presences
                       FROM assignments a JOIN users u ON u.id = a.user_id WHERE a.battalion_id = ? AND a.end_at IS NULL ORDER BY u.char_name COLLATE NOCASE`, b.id, b.id)
      .map((m) => ({ ...m, chakra: core.parse(m.chakra, []) }));
    out.announcements = all(`SELECT a.*, u.char_name AS author FROM announcements a LEFT JOIN users u ON u.id = a.author_id
                             WHERE a.battalion_id = ? ORDER BY a.pinned DESC, a.created_at DESC LIMIT 20`, b.id);
    out.squads = all('SELECT s.id, s.name, s.purpose FROM squads s WHERE s.battalion_id = ?', b.id);
    out.operations = all(`SELECT o.id, o.name, o.kind, o.status, o.starts_at FROM operation_battalions ob JOIN operations o ON o.id = ob.operation_id
                          WHERE ob.battalion_id = ? ORDER BY o.starts_at DESC LIMIT 10`, b.id);
  }
  if (out.can_manage || out.can_assign) {
    out.history = all(`SELECT a.*, u.char_name, u.display_name, au.char_name AS author FROM assignments a JOIN users u ON u.id = a.user_id
                       LEFT JOIN users au ON au.id = a.author_id WHERE a.battalion_id = ? ORDER BY COALESCE(a.end_at, a.start_at) DESC LIMIT 50`, b.id);
    out.applications = all(`SELECT a.id, a.status, a.origin, a.created_at, u.id AS user_id, u.char_name, u.display_name FROM applications a JOIN users u ON u.id = a.user_id
                            WHERE a.battalion_id = ? AND a.status IN ('en_attente','test','rendu') ORDER BY a.created_at`, b.id);
  }
  res.json(out);
}));

function readBattalion(body, partial) {
  const f = {};
  const s = (k, o) => { if (!partial || k in body) f[k] = str(body[k], o); };
  s('name', { max: 80, required: !partial, name: 'Nom' });
  s('description', { max: 4000 }); s('conditions', { max: 2000 }); s('discord_role_id', { max: 30 });
  if (!partial || 'color' in body) f.color = /^#[0-9a-f]{6}$/i.test(body.color || '') ? body.color : '#0a3f30';
  if (!partial || 'kind' in body) f.kind = oneOf(body.kind || 'special', ['base', 'special'], 'Type');
  if (!partial || 'visibility' in body) f.visibility = oneOf(body.visibility || 'public', ['public', 'members', 'staff'], 'Visibilité');
  if (!partial || 'max_members' in body) f.max_members = int(body.max_members, { min: 1, max: 10000 });
  if (!partial || 'chief_id' in body) f.chief_id = int(body.chief_id, { min: 1 });
  if (!partial || 'req_grade' in body) { f.req_grade = body.req_grade || null; if (f.req_grade && !getSetting('grades').includes(f.req_grade)) throw new HttpError(400, 'Grade inconnu'); }
  if (!partial || 'req_chakra' in body) f.req_chakra = body.req_chakra || null;
  if (!partial || 'req_course_id' in body) f.req_course_id = int(body.req_course_id, { min: 1 });
  return f;
}

router.post('/battalions', needPerm('battalion.admin'), h((req, res) => {
  const f = readBattalion(req.body, false);
  const keys = Object.keys(f);
  const r = run(`INSERT INTO battalions(${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`, ...keys.map((k) => f[k]));
  core.audit(req.user, 'bataillon créé', f.name, f.kind);
  if (f.chief_id) core.notify(f.chief_id, `Tu diriges désormais : ${f.name}`, null, `#/bataillons/${r.id}`);
  res.status(201).json({ id: r.id });
}));

router.patch('/battalions/:id', needAuth, h((req, res) => {
  const id = Number(req.params.id);
  const b = get('SELECT * FROM battalions WHERE id = ?', id);
  if (!b) throw new HttpError(404, 'Bataillon introuvable');
  const admin = core.can(req.user, 'battalion.admin');
  if (!admin && !core.canManageBattalion(req.user, id)) throw new HttpError(403, 'Droits insuffisants');
  const f = readBattalion(req.body, true);
  // Un chef ne modifie que la description, les conditions et la couleur.
  if (!admin) for (const k of Object.keys(f)) if (!['description', 'conditions', 'color'].includes(k)) delete f[k];
  const keys = Object.keys(f);
  if (keys.length) run(`UPDATE battalions SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => f[k]), id);
  core.audit(req.user, 'bataillon modifié', b.name, keys.join(', '));
  if (f.chief_id && f.chief_id !== b.chief_id) core.notify(f.chief_id, `Tu diriges désormais : ${f.name || b.name}`, null, `#/bataillons/${id}`);
  res.json({ ok: true });
}));

router.post('/battalions/:id/close', needPerm('battalion.admin'), h((req, res) => {
  const id = Number(req.params.id);
  const b = get('SELECT * FROM battalions WHERE id = ?', id);
  if (!b) throw new HttpError(404, 'Bataillon introuvable');
  const reopen = !!req.body.reopen;
  tx(() => {
    run('UPDATE battalions SET status = ? WHERE id = ?', reopen ? 'actif' : 'ferme', id);
    if (!reopen) {
      const members = core.battalionMembers(id);
      run("UPDATE assignments SET end_at = datetime('now'), end_reason = 'Fermeture du bataillon' WHERE battalion_id = ? AND end_at IS NULL", id);
      core.notify(members, `Le ${b.name} est fermé`, str(req.body.reason, { max: 300 }) || 'Ton affectation est terminée.', '#/fiche');
      // Les membres d'un bataillon de base fermé sont réaffectés automatiquement.
      if (b.kind === 'base') for (const m of members) core.autoAssignBase(m, req.user);
    }
  });
  core.audit(req.user, reopen ? 'bataillon rouvert' : 'bataillon fermé', b.name, req.body.reason);
  res.json({ ok: true });
}));

// Suppression définitive. Pour garder l'historique, préférer « Fermer ».
// Le nom exact du bataillon est exigé en confirmation. Les membres d'un bataillon
// de base sont réaffectés automatiquement avant la suppression.
router.delete('/battalions/:id', needPerm('battalion.admin'), h((req, res) => {
  const b = get('SELECT * FROM battalions WHERE id = ?', Number(req.params.id));
  if (!b) throw new HttpError(404, 'Bataillon introuvable');
  if (String(req.body.confirm || '').trim() !== b.name) throw new HttpError(400, `Pour confirmer, écris exactement le nom du bataillon : ${b.name}`);
  const members = core.battalionMembers(b.id);
  tx(() => {
    run("UPDATE assignments SET end_at = datetime('now'), end_reason = 'Suppression du bataillon' WHERE battalion_id = ? AND end_at IS NULL", b.id);
    run('UPDATE battalions SET merged_into = NULL WHERE merged_into = ?', b.id);
    run('DELETE FROM battalions WHERE id = ?', b.id);
    if (b.kind === 'base') for (const m of members) core.autoAssignBase(m, req.user);
  });
  if (members.length) core.notify(members, `Le ${b.name} a été dissous`, 'Ton affectation à ce bataillon est terminée.', '#/fiche');
  core.audit(req.user, 'bataillon supprimé', b.name, `${members.length} membre(s) au moment de la suppression`);
  res.json({ ok: true, members: members.length });
}));

router.post('/battalions/:id/merge', needPerm('battalion.admin'), h((req, res) => {
  const from = get('SELECT * FROM battalions WHERE id = ?', Number(req.params.id));
  const into = get('SELECT * FROM battalions WHERE id = ?', int(req.body.into, { required: true, name: 'Bataillon cible' }));
  if (!from || !into || from.id === into.id) throw new HttpError(400, 'Bataillons invalides');
  if (into.status !== 'actif') throw new HttpError(400, 'Le bataillon cible est fermé');
  let moved = 0;
  tx(() => {
    for (const uid of core.battalionMembers(from.id)) {
      run("UPDATE assignments SET end_at = datetime('now'), end_reason = ? WHERE user_id = ? AND battalion_id = ? AND end_at IS NULL", `Fusion dans ${into.name}`, uid, from.id);
      if (!get('SELECT 1 AS x FROM assignments WHERE user_id = ? AND battalion_id = ? AND end_at IS NULL', uid, into.id)) {
        if (into.kind === 'base') run("UPDATE assignments SET end_at = datetime('now'), end_reason = 'Fusion' WHERE user_id = ? AND end_at IS NULL AND battalion_id IN (SELECT id FROM battalions WHERE kind = 'base')", uid);
        run('INSERT INTO assignments(user_id, battalion_id, author_id, reason) VALUES (?,?,?,?)', uid, into.id, req.user.id, `Fusion de ${from.name}`);
        moved++;
      }
    }
    run("UPDATE battalions SET status = 'ferme', merged_into = ? WHERE id = ?", into.id, from.id);
    run('UPDATE events SET battalion_id = ? WHERE battalion_id = ? AND status = \'prevu\'', into.id, from.id);
    run('UPDATE squads SET battalion_id = ? WHERE battalion_id = ?', into.id, from.id);
  });
  core.notify(core.battalionMembers(into.id), `Fusion : ${from.name} rejoint ${into.name}`, null, `#/bataillons/${into.id}`);
  core.audit(req.user, 'fusion de bataillons', `${from.name} → ${into.name}`, `${moved} membre(s)`);
  res.json({ ok: true, moved });
}));

// Affectation manuelle (administrateur ou commandement selon réglage)
router.post('/battalions/:id/members', needPerm('assignment.edit'), h((req, res) => {
  const userId = int(req.body.user_id, { required: true, name: 'Ninja' });
  const reason = str(req.body.reason, { max: 300 }) || 'Affectation manuelle';
  const force = !!req.body.force && core.can(req.user, 'battalion.admin');
  const b = core.assign(userId, Number(req.params.id), req.user, { reason, force });
  res.status(201).json({ ok: true, battalion: b.name });
}));
router.delete('/battalions/:id/members/:user', needAuth, h((req, res) => {
  const id = Number(req.params.id); const uid = Number(req.params.user);
  const b = get('SELECT * FROM battalions WHERE id = ?', id);
  if (!b) throw new HttpError(404, 'Bataillon introuvable');
  const self = uid === req.user.id;
  if (self) {
    if (b.kind === 'base') throw new HttpError(400, 'On ne quitte pas son bataillon de base : demande une mutation à un administrateur');
  } else if (!core.can(req.user, 'assignment.edit')) throw new HttpError(403, 'Droits insuffisants');
  core.unassign(uid, id, req.user, str(req.body && req.body.reason, { max: 300 }) || (self ? 'Départ volontaire' : 'Retrait'));
  if (!self && b.kind === 'base' && req.body && req.body.reassign) core.autoAssignBase(uid, req.user);
  res.json({ ok: true });
}));

// Affecter automatiquement tous les ninjas sans bataillon de base.
router.post('/assignments/auto', needPerm('assignment.edit'), h((req, res) => {
  const users = all(`SELECT u.id FROM users u WHERE EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id) AND u.status = 'actif'
                     AND NOT EXISTS (SELECT 1 FROM assignments a JOIN battalions b ON b.id = a.battalion_id WHERE a.user_id = u.id AND a.end_at IS NULL AND b.kind = 'base')`);
  let done = 0;
  for (const u of users) if (core.autoAssignBase(u.id, req.user)) done++;
  res.json({ ok: true, assigned: done, remaining: users.length - done });
}));

router.get('/assignments', needPerm('assignment.edit', 'audit.view'), h((req, res) => {
  res.json(all(`SELECT a.*, u.char_name, u.display_name, b.name AS battalion, au.char_name AS author FROM assignments a
                JOIN users u ON u.id = a.user_id JOIN battalions b ON b.id = a.battalion_id LEFT JOIN users au ON au.id = a.author_id
                ORDER BY COALESCE(a.end_at, a.start_at) DESC LIMIT 300`));
}));

// Rotation : charge d'engagement de chaque bataillon (pour la mobilisation)
router.get('/rotation', needPerm('operation.manage'), h((req, res) => {
  res.json(rotation());
}));
function rotation() {
  return all(`SELECT b.id, b.name, b.kind, b.color,
              (SELECT COUNT(*) FROM assignments a WHERE a.battalion_id = b.id AND a.end_at IS NULL) AS members,
              (SELECT COUNT(*) FROM operation_battalions ob JOIN operations o ON o.id = ob.operation_id WHERE ob.battalion_id = b.id AND o.status != 'annulee') AS engagements,
              (SELECT MAX(ob.at) FROM operation_battalions ob WHERE ob.battalion_id = b.id) AS last_engaged,
              (SELECT COUNT(*) FROM operation_battalions ob JOIN operations o ON o.id = ob.operation_id WHERE ob.battalion_id = b.id AND o.status IN ('planifiee','en_cours')) AS active_ops
              FROM battalions b WHERE b.status = 'actif' ORDER BY active_ops ASC, engagements ASC, IFNULL(last_engaged, '') ASC, b.name`);
}
router.rotation = rotation;

module.exports = router;
