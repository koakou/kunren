// Logique métier partagée : sessions, droits, journal, notifications, affectations, XP.
const crypto = require('crypto');
const { all, get, run, getSetting } = require('./db');
const { PERMS } = require('./perms');

// ── Mots de passe (scrypt, intégré à Node) ─────────────────────────────────
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
function checkPassword(pw, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const [, s, h] = stored.split('$');
  const hash = crypto.scryptSync(pw, Buffer.from(s, 'hex'), 64);
  return crypto.timingSafeEqual(hash, Buffer.from(h, 'hex'));
}

// ── Sessions ───────────────────────────────────────────────────────────────
const SESSION_DAYS = 30;
function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  run('INSERT INTO sessions(token, user_id, expires_at) VALUES (?,?,?)', token, userId, Date.now() + SESSION_DAYS * 864e5);
  run("UPDATE users SET last_login = datetime('now') WHERE id = ?", userId);
  return token;
}
function destroySession(token) { run('DELETE FROM sessions WHERE token = ?', token); }
function sessionUser(token) {
  if (!token) return null;
  const s = get('SELECT user_id, expires_at FROM sessions WHERE token = ?', token);
  if (!s || s.expires_at < Date.now()) { if (s) destroySession(token); return null; }
  return loadUser(s.user_id);
}

// ── Utilisateur + droits ───────────────────────────────────────────────────
function rolesOf(userId) { return all('SELECT role FROM user_roles WHERE user_id = ?', userId).map((r) => r.role); }
function permsOfRoles(roles) {
  if (roles.includes('admin')) return Object.keys(PERMS);
  if (!roles.length) return [];
  const ph = roles.map(() => '?').join(',');
  return all(`SELECT DISTINCT perm FROM role_permissions WHERE role IN (${ph})`, ...roles).map((r) => r.perm);
}
function loadUser(id) {
  const u = get('SELECT * FROM users WHERE id = ?', id);
  if (!u) return null;
  u.roles = rolesOf(id);
  u.perms = permsOfRoles(u.roles);
  u.chakra = parse(u.chakra, []);
  u.specialties = parse(u.specialties, []);
  u.ledBattalions = all("SELECT id FROM battalions WHERE chief_id = ? AND status = 'actif'", id).map((b) => b.id);
  u.battalions = activeBattalions(id).map((b) => b.id);
  delete u.password_hash;
  return u;
}
function parse(s, d) { try { return JSON.parse(s); } catch { return d; } }
function can(user, perm) { return !!user && user.status === 'actif' && (user.roles.includes('admin') || user.perms.includes(perm)); }
function isNinja(user) { return !!user && user.roles.length > 0; }
function canManageBattalion(user, battalionId) {
  return can(user, 'battalion.manage_all') || (!!user && user.ledBattalions.includes(Number(battalionId)));
}
function publicUser(u) {
  if (!u) return null;
  const clan = u.clan_id ? get('SELECT name FROM clans WHERE id = ?', u.clan_id) : null;
  return { id: u.id, display_name: u.display_name, char_name: u.char_name, avatar: u.avatar, grade: u.grade, clan: clan && clan.name, xp: u.xp };
}

// ── Journal ────────────────────────────────────────────────────────────────
function audit(actor, action, target, details) {
  run('INSERT INTO audit(actor_id, actor_name, action, target, details) VALUES (?,?,?,?,?)',
    actor ? actor.id : null, actor ? (actor.char_name || actor.display_name) : 'système', action, target || null,
    details == null ? null : typeof details === 'string' ? details : JSON.stringify(details));
}

// ── Notifications (site + Discord) ─────────────────────────────────────────
function notify(userIds, title, body, link) {
  const ids = [...new Set([].concat(userIds).filter(Boolean))];
  for (const id of ids) run('INSERT INTO notifications(user_id, title, body, link) VALUES (?,?,?,?)', id, title, body || null, link || null);
  return ids.length;
}
async function discord(content, embed) {
  const url = getSetting('discordWebhook') || process.env.DISCORD_WEBHOOK_URL;
  if (!url || process.env.NODE_ENV === 'test') return false;
  try {
    const r = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: content || undefined, embeds: embed ? [{ color: 0x0a3f30, ...embed }] : undefined }),
    });
    return r.ok;
  } catch { return false; }
}
function battalionMembers(battalionId) {
  return all('SELECT DISTINCT user_id FROM assignments WHERE battalion_id = ? AND end_at IS NULL', battalionId).map((r) => r.user_id);
}

// ── Affectations ───────────────────────────────────────────────────────────
function activeBattalions(userId) {
  return all(`SELECT b.*, a.id AS assignment_id, a.start_at FROM assignments a JOIN battalions b ON b.id = a.battalion_id
              WHERE a.user_id = ? AND a.end_at IS NULL ORDER BY b.kind, b.name`, userId);
}
function memberCount(battalionId) { return get('SELECT COUNT(*) AS n FROM assignments WHERE battalion_id = ? AND end_at IS NULL', battalionId).n; }

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

/** Affecte un ninja. Règles : un seul bataillon de base actif, plafond spécialisés, effectif max (dérogation possible). */
function assign(userId, battalionId, actor, { reason, force = false } = {}) {
  const b = get('SELECT * FROM battalions WHERE id = ?', battalionId);
  if (!b) throw new HttpError(404, 'Bataillon introuvable');
  if (b.status !== 'actif') throw new HttpError(400, 'Ce bataillon est fermé');
  if (get('SELECT 1 AS x FROM assignments WHERE user_id = ? AND battalion_id = ? AND end_at IS NULL', userId, battalionId)) throw new HttpError(409, 'Déjà membre de ce bataillon');
  if (b.max_members && memberCount(b.id) >= b.max_members && !force) throw new HttpError(409, `Effectif maximum atteint (${b.max_members})`);
  if (b.kind === 'base') {
    const cur = get(`SELECT a.id, b.name FROM assignments a JOIN battalions b ON b.id = a.battalion_id
                     WHERE a.user_id = ? AND a.end_at IS NULL AND b.kind = 'base'`, userId);
    if (cur) run("UPDATE assignments SET end_at = datetime('now'), end_reason = ? WHERE id = ?", 'Mutation vers ' + b.name, cur.id);
  } else if (!force) {
    const max = Number(getSetting('maxSpecialPerNinja')) || 0;
    const n = get(`SELECT COUNT(*) AS n FROM assignments a JOIN battalions b ON b.id = a.battalion_id
                   WHERE a.user_id = ? AND a.end_at IS NULL AND b.kind = 'special'`, userId).n;
    if (max && n >= max) throw new HttpError(409, `Limite de ${max} bataillon(s) spécialisé(s) atteinte`);
  }
  run('INSERT INTO assignments(user_id, battalion_id, author_id, reason) VALUES (?,?,?,?)', userId, b.id, actor ? actor.id : null, reason || null);
  const u = get('SELECT display_name, char_name FROM users WHERE id = ?', userId);
  audit(actor, 'affectation', `${u.char_name || u.display_name} → ${b.name}`, reason);
  notify(userId, `Affectation : ${b.name}`, reason || 'Tu as été affecté à un nouveau bataillon.', `#/bataillons/${b.id}`);
  return b;
}
function unassign(userId, battalionId, actor, reason) {
  const a = get('SELECT id FROM assignments WHERE user_id = ? AND battalion_id = ? AND end_at IS NULL', userId, battalionId);
  if (!a) throw new HttpError(404, 'Pas d\'affectation active');
  run("UPDATE assignments SET end_at = datetime('now'), end_reason = ? WHERE id = ?", reason || null, a.id);
  const b = get('SELECT name FROM battalions WHERE id = ?', battalionId);
  const u = get('SELECT display_name, char_name FROM users WHERE id = ?', userId);
  audit(actor, 'retrait bataillon', `${u.char_name || u.display_name} ✕ ${b.name}`, reason);
  notify(userId, `Retrait : ${b.name}`, reason || 'Tu ne fais plus partie de ce bataillon.', '#/fiche');
}
/** Affectation automatique au bataillon de base le moins rempli. */
function autoAssignBase(userId, actor) {
  if (getSetting('autoAssignRule') === 'manuel') return null;
  if (get(`SELECT 1 AS x FROM assignments a JOIN battalions b ON b.id = a.battalion_id WHERE a.user_id = ? AND a.end_at IS NULL AND b.kind = 'base'`, userId)) return null;
  const b = get(`SELECT b.id, b.max_members, (SELECT COUNT(*) FROM assignments a WHERE a.battalion_id = b.id AND a.end_at IS NULL) AS n
                 FROM battalions b WHERE b.kind = 'base' AND b.status = 'actif'
                 AND (b.max_members IS NULL OR (SELECT COUNT(*) FROM assignments a WHERE a.battalion_id = b.id AND a.end_at IS NULL) < b.max_members)
                 ORDER BY n ASC, b.id ASC LIMIT 1`);
  if (!b) return null;
  return assign(userId, b.id, actor, { reason: 'Affectation automatique (répartition équilibrée)' });
}
/** Donne le rôle ninja (sortie d'académie) et déclenche l'affectation automatique. */
function promoteToNinja(userId, actor, reason) {
  if (!get("SELECT 1 AS x FROM user_roles WHERE user_id = ? AND role = 'ninja'", userId)) {
    run("INSERT INTO user_roles(user_id, role) VALUES (?, 'ninja')", userId);
    run("UPDATE users SET fiche_status = 'valide', fiche_reason = NULL WHERE id = ?", userId);
    const grades = getSetting('grades');
    const u = get('SELECT grade FROM users WHERE id = ?', userId);
    if (!u.grade && grades.length > 1) run('UPDATE users SET grade = ? WHERE id = ?', grades[1], userId);
    audit(actor, 'accès ninja', `#${userId}`, reason);
    notify(userId, 'Bienvenue dans l\'armée', 'Ton accès ninja est validé. Ta fiche est maintenant disponible.', '#/fiche');
  }
  return autoAssignBase(userId, actor);
}

/** Règle Zenkai : une seule nature de chakra, sauf à partir du grade réglé (TKJ par défaut). */
function maxNatures(grade) {
  const g = getSetting('grades'); const min = getSetting('secondNatureMinGrade');
  return min && g.indexOf(grade) >= g.indexOf(min) && g.indexOf(min) >= 0 ? 2 : 1;
}

// ── XP et distinctions ─────────────────────────────────────────────────────
function addXp(userId, amount, actor, reason) {
  if (!amount) return;
  run('UPDATE users SET xp = MAX(0, xp + ?) WHERE id = ?', amount, userId);
  if (actor && reason) audit(actor, 'XP', `#${userId}`, `${amount > 0 ? '+' : ''}${amount} (${reason})`);
  checkBadges(userId);
}
function checkBadges(userId) {
  const stats = {
    presences: get("SELECT COUNT(*) AS n FROM registrations WHERE user_id = ? AND presence = 'present'", userId).n,
    xp: get('SELECT xp FROM users WHERE id = ?', userId).xp,
    operations: get("SELECT COUNT(*) AS n FROM operation_members m JOIN operations o ON o.id = m.operation_id WHERE m.user_id = ? AND m.response = 'present' AND o.status = 'terminee'", userId).n,
  };
  for (const b of all('SELECT * FROM badges WHERE rule_type IS NOT NULL')) {
    if (stats[b.rule_type] >= b.rule_value && !get('SELECT 1 AS x FROM user_badges WHERE user_id = ? AND badge_id = ?', userId, b.id)) {
      run('INSERT INTO user_badges(user_id, badge_id, reason) VALUES (?,?,?)', userId, b.id, 'Automatique');
      notify(userId, `Distinction obtenue : ${b.icon} ${b.name}`, b.description, '#/fiche');
    }
  }
}

// ── Conditions d'entrée d'un bataillon spécialisé ──────────────────────────
function eligibility(user, b) {
  const reasons = [];
  if (!isNinja(user)) reasons.push('Il faut un accès ninja');
  if (b.kind !== 'special') reasons.push('On ne candidate qu\'aux bataillons spécialisés');
  if (b.status !== 'actif') reasons.push('Bataillon fermé');
  const grades = getSetting('grades');
  if (b.req_grade && grades.indexOf(user.grade) < grades.indexOf(b.req_grade)) reasons.push(`Grade minimum : ${b.req_grade}`);
  if (b.req_chakra && !(user.chakra || []).includes(b.req_chakra)) reasons.push(`Nature de chakra requise : ${b.req_chakra}`);
  if (b.req_course_id && !get('SELECT 1 AS x FROM course_completions WHERE user_id = ? AND course_id = ?', user.id, b.req_course_id)) {
    const c = get('SELECT title FROM courses WHERE id = ?', b.req_course_id);
    reasons.push(`Cours à valider : ${c ? c.title : '?'}`);
  }
  if (user.battalions.includes(b.id)) reasons.push('Déjà membre');
  return { eligible: reasons.length === 0, reasons };
}

module.exports = {
  hashPassword, checkPassword, createSession, destroySession, sessionUser, loadUser, rolesOf, can, isNinja,
  canManageBattalion, publicUser, audit, notify, discord, battalionMembers, activeBattalions, memberCount,
  assign, unassign, autoAssignBase, promoteToNinja, maxNatures, addXp, checkBadges, eligibility, HttpError, parse,
};
