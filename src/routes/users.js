// Comptes, fiches ninja, rôles, remarques du staff, XP, classement.
const crypto = require('crypto');
const router = require('express').Router();
const { all, get, run, allSettings, getSetting } = require('../db');
const core = require('../core');
const { ROLES, PERMS } = require('../perms');
const { h, needAuth, needNinja, needPerm, str, int, HttpError } = require('../http');

const PUBLIC_SETTINGS = ['siteName', 'village', 'grades', 'chakraNatures', 'specialties', 'paths', 'secondNatureMinGrade', 'evalScale', 'courseCategories', 'operationKinds', 'allowSelfRegister', 'maintenance', 'maintenanceMessage', 'welcomeText', 'testCorrector', 'maxSpecialPerNinja'];

router.get('/meta', (req, res) => {
  const s = allSettings();
  const settings = Object.fromEntries(PUBLIC_SETTINGS.map((k) => [k, s[k]]));
  const me = req.user ? { ...req.user, unread: get('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', req.user.id).n } : null;
  res.json({ settings, roles: ROLES, perms: PERMS, me, clans: all('SELECT id, name, gifts FROM clans ORDER BY name') });
});

function fullProfile(id, viewer) {
  const u = core.loadUser(id);
  if (!u) throw new HttpError(404, 'Ninja introuvable');
  const staff = core.can(viewer, 'user.notes');
  const self = viewer && viewer.id === u.id;
  if (!self && !core.can(viewer, 'battalion.view_full')) throw new HttpError(403, 'Accès ninja requis');
  const clan = u.clan_id ? get('SELECT * FROM clans WHERE id = ?', u.clan_id) : null;
  const out = {
    id: u.id, display_name: u.display_name, char_name: u.char_name, avatar: u.avatar, grade: u.grade, clan,
    chakra: u.chakra, specialties: u.specialties, gifts: u.gifts, path: u.path, fiche_status: u.fiche_status, fiche_reason: u.fiche_reason, bio: u.bio, story: u.story, xp: u.xp, roles: u.roles,
    status: u.status, created_at: u.created_at, discord: !!u.discord_id,
    battalions: core.activeBattalions(u.id).filter((b) => b.visibility !== 'staff' || self || staff || core.can(viewer, 'battalion.manage_all'))
      .map((b) => ({ id: b.id, name: b.name, kind: b.kind, color: b.color, since: b.start_at })),
    badges: all('SELECT b.*, ub.at, ub.reason FROM user_badges ub JOIN badges b ON b.id = ub.badge_id WHERE ub.user_id = ? ORDER BY ub.at', u.id),
    completions: all('SELECT c.id, c.title, cc.at FROM course_completions cc JOIN courses c ON c.id = cc.course_id WHERE cc.user_id = ? ORDER BY cc.at DESC', u.id),
    stats: {
      presences: get("SELECT COUNT(*) AS n FROM registrations WHERE user_id = ? AND presence = 'present'", u.id).n,
      absences: get("SELECT COUNT(*) AS n FROM registrations WHERE user_id = ? AND presence = 'absent'", u.id).n,
      operations: get("SELECT COUNT(*) AS n FROM operation_members WHERE user_id = ? AND response = 'present'", u.id).n,
    },
    history: all(`SELECT e.id, e.title, e.kind, e.starts_at, r.presence, r.note, r.comment FROM registrations r JOIN events e ON e.id = r.event_id
                  WHERE r.user_id = ? AND r.status = 'inscrit' ORDER BY e.starts_at DESC LIMIT 50`, u.id),
    operations: all(`SELECT o.id, o.name, o.kind, o.starts_at, o.status, m.response, m.role, m.distinction FROM operation_members m
                     JOIN operations o ON o.id = m.operation_id WHERE m.user_id = ? ORDER BY o.starts_at DESC LIMIT 30`, u.id),
    assignments: all(`SELECT a.*, b.name AS battalion, b.visibility FROM assignments a JOIN battalions b ON b.id = a.battalion_id WHERE a.user_id = ? ORDER BY a.start_at DESC`, u.id)
      .filter((a) => a.visibility !== 'staff' || self || staff),
    squads: all('SELECT s.id, s.name FROM squad_members m JOIN squads s ON s.id = m.squad_id WHERE m.user_id = ?', u.id),
  };
  if (staff) {
    out.notes = all('SELECT n.*, a.char_name AS author FROM staff_notes n LEFT JOIN users a ON a.id = n.author_id WHERE n.user_id = ? ORDER BY n.created_at DESC', u.id);
    out.scouting = all('SELECT s.*, a.char_name AS author FROM scouting s LEFT JOIN users a ON a.id = s.author_id WHERE s.user_id = ? ORDER BY s.created_at DESC', u.id);
  }
  if (self) out.has_password = !!get('SELECT password_hash FROM users WHERE id = ?', u.id).password_hash;
  return out;
}

router.get('/me', needAuth, h((req, res) => res.json(fullProfile(req.user.id, req.user))));

// Le joueur modifie sa description, son histoire, son avatar ; le nom du personnage tant qu'il n'est pas ninja.
router.patch('/me', needAuth, h((req, res) => {
  const b = req.body;
  const fields = {};
  if ('bio' in b) fields.bio = str(b.bio, { max: 1000 });
  if ('story' in b) fields.story = str(b.story, { max: 8000 });
  if ('display_name' in b) fields.display_name = str(b.display_name, { max: 60, required: true, name: 'Pseudo' });
  if ('char_name' in b && (!core.isNinja(req.user) || !req.user.char_name)) fields.char_name = str(b.char_name, { max: 60 });
  // Avant validation, le joueur peut déclarer ses natures de chakra et son clan (le staff peut corriger ensuite).
  if (!core.isNinja(req.user)) {
    if ('chakra' in b) {
      const list = [...new Set((b.chakra || []).filter((c) => getSetting('chakraNatures').includes(c)))];
      if (list.length > core.maxNatures(req.user.grade)) throw new HttpError(400, `Une seule nature de chakra avant le grade ${getSetting('secondNatureMinGrade')}`);
      fields.chakra = JSON.stringify(list);
    }
    if ('clan_id' in b) fields.clan_id = int(b.clan_id, { min: 1 });
    if ('path' in b) fields.path = b.path && getSetting('paths').includes(b.path) ? b.path : null;
    if ('gifts' in b) fields.gifts = str(b.gifts, { max: 200 });
    if (req.user.fiche_status === 'refuse') fields.fiche_status = 'brouillon';
  }
  const keys = Object.keys(fields);
  if (keys.length) run(`UPDATE users SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => fields[k]), req.user.id);
  res.json(fullProfile(req.user.id, core.loadUser(req.user.id)));
}));

// Fiche personnelle : le visiteur la remplit puis la soumet ; le staff la valide (accès ninja) ou la refuse.
router.post('/me/fiche/submit', needAuth, h((req, res) => {
  const u = req.user;
  if (core.isNinja(u)) throw new HttpError(400, 'Ta fiche est déjà validée');
  if (!u.char_name || !u.chakra.length) throw new HttpError(400, 'Renseigne au moins le nom du personnage et sa nature de chakra');
  run("UPDATE users SET fiche_status = 'a_valider', fiche_reason = NULL WHERE id = ?", u.id);
  const staff = all("SELECT DISTINCT r.user_id FROM user_roles r LEFT JOIN role_permissions p ON p.role = r.role WHERE r.role = 'admin' OR p.perm = 'user.manage'").map((x) => x.user_id);
  core.notify(staff, 'Fiche à valider', u.char_name, '#/admin/fiches');
  core.audit(u, 'fiche soumise', u.char_name);
  res.json({ ok: true });
}));
router.get('/fiches', needPerm('user.manage'), h((req, res) => {
  res.json(all(`SELECT u.id, u.char_name, u.display_name, u.avatar, u.chakra, u.path, u.gifts, u.bio, u.created_at, u.discord_id IS NOT NULL AS discord, c.name AS clan
                FROM users u LEFT JOIN clans c ON c.id = u.clan_id WHERE u.fiche_status = 'a_valider' ORDER BY u.created_at`).map((u) => ({ ...u, chakra: core.parse(u.chakra, []) })));
}));
router.post('/users/:id/fiche', needPerm('user.manage'), h((req, res) => {
  const id = Number(req.params.id);
  const u = get('SELECT * FROM users WHERE id = ?', id);
  if (!u) throw new HttpError(404, 'Ninja introuvable');
  if (req.body.decision === 'valide') {
    const grade = req.body.grade && getSetting('grades').includes(req.body.grade) ? req.body.grade : null;
    if (grade) run('UPDATE users SET grade = ? WHERE id = ?', grade, id);
    const b = core.promoteToNinja(id, req.user, 'Fiche personnelle validée');
    return res.json({ ok: true, battalion: b ? b.name : null });
  }
  const reason = str(req.body.reason, { max: 500, required: true, name: 'Motif du refus' });
  run("UPDATE users SET fiche_status = 'refuse', fiche_reason = ? WHERE id = ?", reason, id);
  core.notify(id, 'Ta fiche personnelle a été refusée', reason, '#/fiche');
  core.audit(req.user, 'fiche refusée', u.char_name || u.display_name, reason);
  res.json({ ok: true });
}));

router.get('/me/calendar', needAuth, h((req, res) => {
  let t = get('SELECT ics_token FROM users WHERE id = ?', req.user.id).ics_token;
  if (!t || req.query.reset) { t = crypto.randomBytes(18).toString('hex'); run('UPDATE users SET ics_token = ? WHERE id = ?', t, req.user.id); }
  res.json({ url: `${process.env.BASE_URL || `${req.protocol}://${req.get('host')}`}/calendar/${t}.ics` });
}));

// Mon tableau de bord : prochains cours, bataillons, candidatures, mobilisations en attente.
router.get('/me/dashboard', needAuth, h((req, res) => {
  const now = new Date().toISOString();
  const uid = req.user.id;
  res.json({
    upcoming: all(`SELECT e.*, r.status AS reg_status FROM registrations r JOIN events e ON e.id = r.event_id
                   WHERE r.user_id = ? AND r.status != 'annule' AND e.status = 'prevu' AND e.starts_at >= ? ORDER BY e.starts_at LIMIT 8`, uid, now),
    battalions: core.activeBattalions(uid).map((b) => ({ id: b.id, name: b.name, kind: b.kind, color: b.color })),
    applications: all(`SELECT a.id, a.status, a.origin, a.test_deadline, b.name AS battalion FROM applications a JOIN battalions b ON b.id = a.battalion_id
                       WHERE a.user_id = ? AND a.status IN ('en_attente','test','rendu') ORDER BY a.created_at DESC`, uid),
    mobilizations: all(`SELECT o.id, o.name, o.kind, o.starts_at, m.response FROM operation_members m JOIN operations o ON o.id = m.operation_id
                        WHERE m.user_id = ? AND o.status IN ('planifiee','en_cours') ORDER BY o.starts_at`, uid),
    announcements: all(`SELECT a.*, b.name AS battalion, u.char_name AS author FROM announcements a LEFT JOIN battalions b ON b.id = a.battalion_id
                        LEFT JOIN users u ON u.id = a.author_id
                        WHERE a.battalion_id IS NULL OR a.battalion_id IN (SELECT battalion_id FROM assignments WHERE user_id = ? AND end_at IS NULL)
                        ORDER BY a.pinned DESC, a.created_at DESC LIMIT 6`, uid),
  });
}));

// Annuaire des ninjas (staff et ninjas)
router.get('/users', needNinja, h((req, res) => {
  const q = `%${String(req.query.q || '').trim()}%`;
  const staffView = core.can(req.user, 'user.manage') || core.can(req.user, 'assignment.edit');
  const where = ['(u.display_name LIKE ? OR IFNULL(u.char_name, \'\') LIKE ? OR IFNULL(u.username, \'\') LIKE ?)'];
  const params = [q, q, q];
  if (req.query.role === 'visiteur') where.push('NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id)');
  else if (req.query.role) { where.push('EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id AND r.role = ?)'); params.push(req.query.role); }
  else if (!staffView) where.push('EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id)');
  if (req.query.battalion) { where.push('EXISTS (SELECT 1 FROM assignments a WHERE a.user_id = u.id AND a.battalion_id = ? AND a.end_at IS NULL)'); params.push(Number(req.query.battalion)); }
  if (req.query.chakra) { where.push('u.chakra LIKE ?'); params.push(`%"${req.query.chakra}"%`); }
  if (req.query.unassigned) where.push("NOT EXISTS (SELECT 1 FROM assignments a JOIN battalions b ON b.id = a.battalion_id WHERE a.user_id = u.id AND a.end_at IS NULL AND b.kind = 'base') AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id)");
  const rows = all(`SELECT u.id, u.display_name, u.char_name, u.username, u.avatar, u.grade, u.xp, u.status, u.chakra, u.specialties, u.created_at, u.last_login, c.name AS clan,
                    (SELECT GROUP_CONCAT(role) FROM user_roles r WHERE r.user_id = u.id) AS roles,
                    (SELECT GROUP_CONCAT(b.name, ' · ') FROM assignments a JOIN battalions b ON b.id = a.battalion_id WHERE a.user_id = u.id AND a.end_at IS NULL AND (b.visibility != 'staff' OR ?)) AS battalions
                    FROM users u LEFT JOIN clans c ON c.id = u.clan_id WHERE ${where.join(' AND ')} ORDER BY u.char_name COLLATE NOCASE LIMIT 500`, staffView, ...params);
  res.json(rows.map((r) => ({ ...r, chakra: core.parse(r.chakra, []), specialties: core.parse(r.specialties, []), roles: r.roles ? r.roles.split(',') : [], username: staffView ? r.username : undefined })));
}));

router.get('/users/:id', needAuth, h((req, res) => res.json(fullProfile(Number(req.params.id), req.user))));

// Modification de la fiche par le staff
router.patch('/users/:id', needPerm('user.manage'), h((req, res) => {
  const id = Number(req.params.id);
  const before = core.loadUser(id);
  if (!before) throw new HttpError(404, 'Ninja introuvable');
  const b = req.body; const f = {};
  const s = allSettings();
  if ('char_name' in b) f.char_name = str(b.char_name, { max: 60 });
  if ('display_name' in b) f.display_name = str(b.display_name, { max: 60, required: true, name: 'Pseudo' });
  if ('grade' in b) { if (b.grade && !s.grades.includes(b.grade)) throw new HttpError(400, 'Grade inconnu'); f.grade = b.grade || null; }
  if ('clan_id' in b) f.clan_id = int(b.clan_id, { min: 1 });
  if ('chakra' in b) f.chakra = JSON.stringify((b.chakra || []).filter((c) => s.chakraNatures.includes(c)));
  if ('specialties' in b) f.specialties = JSON.stringify((b.specialties || []).filter((c) => s.specialties.includes(c)));
  if ('gifts' in b) f.gifts = str(b.gifts, { max: 500 });
  if ('bio' in b) f.bio = str(b.bio, { max: 1000 });
  if ('path' in b) f.path = b.path && s.paths.includes(b.path) ? b.path : null;
  if (f.chakra && JSON.parse(f.chakra).length > core.maxNatures(f.grade !== undefined ? f.grade : before.grade) && !b.force_natures) {
    throw new HttpError(400, `Deux natures seulement à partir du grade ${s.secondNatureMinGrade}`);
  }
  if ('status' in b) {
    if (!['actif', 'suspendu'].includes(b.status)) throw new HttpError(400, 'Statut invalide');
    if (id === req.user.id) throw new HttpError(400, 'Tu ne peux pas te suspendre toi-même');
    f.status = b.status;
    if (b.status === 'suspendu') run('DELETE FROM sessions WHERE user_id = ?', id);
  }
  const keys = Object.keys(f);
  if (keys.length) run(`UPDATE users SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => f[k]), id);
  const changes = keys.filter((k) => String(before[k] ?? '') !== String(f[k] ?? '') && k !== 'chakra' && k !== 'specialties');
  core.audit(req.user, 'fiche modifiée', before.char_name || before.display_name, keys.join(', '));
  if (f.grade && f.grade !== before.grade) core.notify(id, `Promotion : ${f.grade}`, 'Ton grade a été mis à jour.', '#/fiche');
  if (changes.includes('status')) core.audit(req.user, f.status === 'suspendu' ? 'suspension' : 'réactivation', before.char_name || before.display_name);
  res.json(fullProfile(id, req.user));
}));

// Rôles (administrateur)
router.put('/users/:id/roles', needPerm('user.manage'), h((req, res) => {
  const id = Number(req.params.id);
  const u = core.loadUser(id);
  if (!u) throw new HttpError(404, 'Ninja introuvable');
  const valid = ROLES.map((r) => r.key);
  const roles = [...new Set((req.body.roles || []).filter((r) => valid.includes(r)))];
  const isAdmin = req.user.roles.includes('admin');
  // Seul un admin donne ou retire les rôles admin / commandement.
  for (const r of ['admin', 'commandement']) {
    if (!isAdmin && (roles.includes(r) !== u.roles.includes(r))) throw new HttpError(403, `Seul un administrateur gère le rôle ${r}`);
  }
  if (id === req.user.id && u.roles.includes('admin') && !roles.includes('admin')) throw new HttpError(400, 'Tu ne peux pas retirer ton propre rôle admin');
  const wasNinja = u.roles.length > 0;
  run('DELETE FROM user_roles WHERE user_id = ?', id);
  for (const r of roles) run('INSERT INTO user_roles(user_id, role) VALUES (?,?)', id, r);
  core.audit(req.user, 'rôles', u.char_name || u.display_name, `${u.roles.join(', ') || 'visiteur'} → ${roles.join(', ') || 'visiteur'}`);
  if (!wasNinja && roles.includes('ninja')) core.promoteToNinja(id, req.user, 'Validation manuelle');
  else core.notify(id, 'Tes accès ont changé', `Rôles : ${roles.join(', ') || 'visiteur'}`, '#/fiche');
  res.json(fullProfile(id, req.user));
}));

// Valider un visiteur comme ninja (déclenche l'affectation automatique)
router.post('/users/:id/promote', needPerm('user.manage', 'assignment.edit', 'event.create'), h((req, res) => {
  const id = Number(req.params.id);
  if (!get('SELECT 1 AS x FROM users WHERE id = ?', id)) throw new HttpError(404, 'Ninja introuvable');
  const b = core.promoteToNinja(id, req.user, str(req.body.reason, { max: 300 }) || 'Validation');
  res.json({ ok: true, battalion: b ? b.name : null });
}));

router.post('/users/:id/notes', needPerm('user.notes'), h((req, res) => {
  const content = str(req.body.content, { max: 2000, required: true, name: 'Remarque' });
  run('INSERT INTO staff_notes(user_id, author_id, content) VALUES (?,?,?)', Number(req.params.id), req.user.id, content);
  res.status(201).json({ ok: true });
}));
router.delete('/notes/:id', needPerm('user.notes'), h((req, res) => {
  const n = get('SELECT * FROM staff_notes WHERE id = ?', Number(req.params.id));
  if (!n) throw new HttpError(404, 'Remarque introuvable');
  if (n.author_id !== req.user.id && !core.can(req.user, 'user.manage')) throw new HttpError(403, 'Seul l\'auteur peut la supprimer');
  run('DELETE FROM staff_notes WHERE id = ?', n.id);
  res.json({ ok: true });
}));

router.post('/users/:id/xp', needPerm('user.manage'), h((req, res) => {
  const amount = int(req.body.amount, { min: -100000, max: 100000, required: true, name: 'Montant' });
  core.addXp(Number(req.params.id), amount, req.user, str(req.body.reason, { max: 200 }) || 'Ajustement manuel');
  res.json({ ok: true });
}));

router.post('/users/:id/badges', needPerm('badge.award'), h((req, res) => {
  const badge = get('SELECT * FROM badges WHERE id = ?', int(req.body.badge_id, { required: true }));
  if (!badge) throw new HttpError(404, 'Distinction introuvable');
  const id = Number(req.params.id);
  run('INSERT OR IGNORE INTO user_badges(user_id, badge_id, awarded_by, reason) VALUES (?,?,?,?)', id, badge.id, req.user.id, str(req.body.reason, { max: 300 }));
  core.notify(id, `Distinction : ${badge.icon} ${badge.name}`, req.body.reason || badge.description, '#/fiche');
  core.audit(req.user, 'distinction', `#${id}`, badge.name);
  res.json({ ok: true });
}));
router.delete('/users/:id/badges/:badge', needPerm('badge.award'), h((req, res) => {
  run('DELETE FROM user_badges WHERE user_id = ? AND badge_id = ?', Number(req.params.id), Number(req.params.badge));
  core.audit(req.user, 'distinction retirée', `#${req.params.id}`, `badge ${req.params.badge}`);
  res.json({ ok: true });
}));

router.get('/badges', (req, res) => res.json(all(`SELECT b.*, (SELECT COUNT(*) FROM user_badges ub WHERE ub.badge_id = b.id) AS holders FROM badges b ORDER BY b.id`)));

router.get('/leaderboard', h((req, res) => {
  const ninjas = all(`SELECT u.id, u.char_name, u.display_name, u.avatar, u.grade, u.xp,
                      (SELECT COUNT(*) FROM registrations r WHERE r.user_id = u.id AND r.presence = 'present') AS presences,
                      (SELECT COUNT(*) FROM user_badges ub WHERE ub.user_id = u.id) AS badges
                      FROM users u WHERE u.status = 'actif' AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id)
                      ORDER BY u.xp DESC LIMIT 50`);
  const battalions = all(`SELECT b.id, b.name, b.color, COUNT(a.id) AS members, IFNULL(SUM(u.xp), 0) AS xp
                          FROM battalions b LEFT JOIN assignments a ON a.battalion_id = b.id AND a.end_at IS NULL LEFT JOIN users u ON u.id = a.user_id
                          WHERE b.status = 'actif' AND b.visibility != 'staff' GROUP BY b.id ORDER BY xp DESC`);
  const squads = all(`SELECT s.id, s.name, COUNT(m.user_id) AS members, IFNULL(SUM(u.xp), 0) AS xp FROM squads s
                      LEFT JOIN squad_members m ON m.squad_id = s.id LEFT JOIN users u ON u.id = m.user_id GROUP BY s.id ORDER BY xp DESC LIMIT 20`);
  res.json({ ninjas, battalions, squads });
}));

module.exports = router;
