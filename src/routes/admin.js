// Administration : réglages, matrice des droits, clans, distinctions, journal, statistiques,
// sauvegarde, exports CSV, vérification de configuration.
const fs = require('fs');
const router = require('express').Router();
const { all, get, run, allSettings, setSetting, DEFAULT_SETTINGS, DB_FILE } = require('../db');
const core = require('../core');
const lists = require('../lists');
const { ROLES, PERMS } = require('../perms');
const { h, needPerm, str, int, HttpError } = require('../http');

// ── Réglages ───────────────────────────────────────────────────────────────
router.get('/settings', needPerm('admin.site'), h((req, res) => res.json(allSettings())));
const LISTS = ['grades', 'chakraNatures', 'specialties', 'evalScale', 'paths'];
const BOOLS = ['allowSelfRegister', 'maintenance', 'chefsDecide', 'autoSendTest'];
const NUMS = ['xpPerPresence', 'maxSpecialPerNinja', 'reminderMinutes'];
const TEXTS = ['siteName', 'village', 'maintenanceMessage', 'discordWebhook', 'welcomeText', 'secondNatureMinGrade'];
router.put('/settings', needPerm('admin.site'), h((req, res) => {
  const b = req.body; const changed = [];
  for (const k of LISTS) if (k in b) {
    const list = (Array.isArray(b[k]) ? b[k] : String(b[k]).split(',')).map((s) => String(s).trim()).filter(Boolean).slice(0, 50);
    if (!list.length) throw new HttpError(400, `${k} : la liste ne peut pas être vide`);
    setSetting(k, list); changed.push(k);
  }
  for (const k of BOOLS) if (k in b) { setSetting(k, !!b[k]); changed.push(k); }
  for (const k of NUMS) if (k in b) { setSetting(k, int(b[k], { min: 0, max: 100000, name: k }) || 0); changed.push(k); }
  for (const k of TEXTS) if (k in b) {
    const v = str(b[k], { max: 2000 }) || '';
    if (k === 'discordWebhook' && v && !/^https:\/\/(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\//.test(v)) throw new HttpError(400, 'Lien de webhook Discord invalide');
    setSetting(k, v); changed.push(k);
  }
  if ('autoAssignRule' in b) { if (!['equilibre', 'manuel'].includes(b.autoAssignRule)) throw new HttpError(400, 'Règle inconnue'); setSetting('autoAssignRule', b.autoAssignRule); changed.push('autoAssignRule'); }
  if ('testCorrector' in b) { if (!['commandement', 'chef', 'instructeur'].includes(b.testCorrector)) throw new HttpError(400, 'Correcteur inconnu'); setSetting('testCorrector', b.testCorrector); changed.push('testCorrector'); }
  if ('xpBonusByNote' in b && typeof b.xpBonusByNote === 'object') {
    const o = {}; for (const [k, v] of Object.entries(b.xpBonusByNote)) if (Number(v)) o[String(k).slice(0, 4)] = Math.max(0, Math.min(1000, Number(v)));
    setSetting('xpBonusByNote', o); changed.push('xpBonusByNote');
  }
  core.audit(req.user, 'réglages', null, changed.join(', '));
  res.json(allSettings());
}));
router.post('/settings/reset', needPerm('admin.site'), h((req, res) => {
  const k = String(req.body.key || '');
  if (!(k in DEFAULT_SETTINGS)) throw new HttpError(400, 'Réglage inconnu');
  run('DELETE FROM settings WHERE key = ?', k);
  res.json(allSettings());
}));
router.post('/discord-test', needPerm('admin.site'), h(async (req, res) => {
  const ok = await core.discord('✅ Test du webhook Kunren', { title: 'Connexion réussie', description: 'Les annonces et mobilisations arriveront ici.' });
  res.json({ ok });
}));

// ── Listes et catégories (onglet « Catégories ») ────────────────────────────
router.get('/lists', needPerm('admin.site'), h((req, res) => res.json(lists.overview())));
const listDone = (req, res, name, action, detail) => { core.audit(req.user, `liste ${lists.DEFS[name].label}`, action, detail); res.json(lists.overview()); };
router.post('/lists/:name', needPerm('admin.site'), h((req, res) => { lists.add(req.params.name, req.body); listDone(req, res, req.params.name, 'ajout', req.body.label); }));
router.patch('/lists/:name', needPerm('admin.site'), h((req, res) => {
  const r = lists.rename(req.params.name, req.body);
  listDone(req, res, req.params.name, 'renommage', `${req.body.value} → ${req.body.label}${r.updated ? ` (${r.updated} donnée(s) mises à jour)` : ''}`);
}));
router.post('/lists/:name/delete', needPerm('admin.site'), h((req, res) => {
  const r = lists.remove(req.params.name, req.body);
  listDone(req, res, req.params.name, 'suppression', `${req.body.value}${req.body.replace ? ` remplacé par ${req.body.replace}` : ''}${r.updated ? ` (${r.updated} donnée(s))` : ''}`);
}));
router.put('/lists/:name/order', needPerm('admin.site'), h((req, res) => { lists.reorder(req.params.name, req.body.values); listDone(req, res, req.params.name, 'nouvel ordre'); }));

// ── Matrice des droits (les cellules « selon réglage » du cahier des charges) ─
router.get('/permissions', needPerm('admin.site'), h((req, res) => {
  const matrix = {};
  for (const r of ROLES) matrix[r.key] = all('SELECT perm FROM role_permissions WHERE role = ?', r.key).map((x) => x.perm);
  res.json({ roles: ROLES, perms: PERMS, matrix });
}));
router.put('/permissions', needPerm('admin.site'), h((req, res) => {
  const matrix = req.body.matrix || {};
  for (const r of ROLES) {
    if (r.key === 'admin' || !(r.key in matrix)) continue;
    run('DELETE FROM role_permissions WHERE role = ?', r.key);
    for (const p of matrix[r.key]) if (PERMS[p] && p !== 'admin.site') run('INSERT INTO role_permissions(role, perm) VALUES (?,?)', r.key, p);
  }
  core.audit(req.user, 'droits modifiés', null);
  res.json({ ok: true });
}));

// ── Clans ──────────────────────────────────────────────────────────────────
router.post('/clans', needPerm('user.manage'), h((req, res) => {
  const r = run('INSERT INTO clans(name, gifts, description) VALUES (?,?,?)', str(req.body.name, { max: 60, required: true, name: 'Nom' }), str(req.body.gifts, { max: 300 }), str(req.body.description, { max: 1000 }));
  core.audit(req.user, 'clan créé', req.body.name);
  res.status(201).json({ id: r.id });
}));
router.put('/clans/:id', needPerm('user.manage'), h((req, res) => {
  run('UPDATE clans SET name = ?, gifts = ?, description = ? WHERE id = ?', str(req.body.name, { max: 60, required: true, name: 'Nom' }), str(req.body.gifts, { max: 300 }), str(req.body.description, { max: 1000 }), Number(req.params.id));
  res.json({ ok: true });
}));
router.delete('/clans/:id', needPerm('user.manage'), h((req, res) => {
  run('DELETE FROM clans WHERE id = ?', Number(req.params.id));
  res.json({ ok: true });
}));

// ── Distinctions ───────────────────────────────────────────────────────────
function readBadge(b) {
  const rule = b.rule_type || null;
  if (rule && !['presences', 'xp', 'operations'].includes(rule)) throw new HttpError(400, 'Règle inconnue');
  return [str(b.name, { max: 60, required: true, name: 'Nom' }), str(b.description, { max: 300 }), str(b.icon, { max: 8 }) || '🎖', rule, rule ? int(b.rule_value, { min: 1, max: 1e7, required: true, name: 'Seuil' }) : null];
}
router.post('/badges', needPerm('badge.award'), h((req, res) => {
  const r = run('INSERT INTO badges(name, description, icon, rule_type, rule_value) VALUES (?,?,?,?,?)', ...readBadge(req.body));
  res.status(201).json({ id: r.id });
}));
router.put('/badges/:id', needPerm('badge.award'), h((req, res) => {
  run('UPDATE badges SET name = ?, description = ?, icon = ?, rule_type = ?, rule_value = ? WHERE id = ?', ...readBadge(req.body), Number(req.params.id));
  res.json({ ok: true });
}));
router.delete('/badges/:id', needPerm('badge.award'), h((req, res) => {
  run('DELETE FROM badges WHERE id = ?', Number(req.params.id));
  res.json({ ok: true });
}));
router.post('/badges/recheck', needPerm('badge.award'), h((req, res) => {
  const users = all('SELECT id FROM users');
  for (const u of users) core.checkBadges(u.id);
  res.json({ ok: true, checked: users.length });
}));

// ── Journal ────────────────────────────────────────────────────────────────
router.get('/audit', needPerm('audit.view'), h((req, res) => {
  const q = `%${String(req.query.q || '')}%`;
  const before = int(req.query.before, { min: 1 }) || 1e12;
  res.json(all('SELECT * FROM audit WHERE (action LIKE ? OR IFNULL(target, \'\') LIKE ? OR IFNULL(actor_name, \'\') LIKE ? OR IFNULL(details, \'\') LIKE ?) AND id < ? ORDER BY id DESC LIMIT 200', q, q, q, q, before));
}));

// ── Tableau de bord ────────────────────────────────────────────────────────
router.get('/stats', needPerm('stats.view'), h((req, res) => {
  const now = new Date().toISOString();
  const month = new Date(Date.now() - 30 * 864e5).toISOString();
  const n = (sql, ...p) => get(sql, ...p).n;
  res.json({
    users: n('SELECT COUNT(*) AS n FROM users'),
    ninjas: n('SELECT COUNT(DISTINCT user_id) AS n FROM user_roles'),
    visitors: n('SELECT COUNT(*) AS n FROM users u WHERE NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id)'),
    unassigned: n(`SELECT COUNT(*) AS n FROM users u WHERE EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id)
                   AND NOT EXISTS (SELECT 1 FROM assignments a JOIN battalions b ON b.id = a.battalion_id WHERE a.user_id = u.id AND a.end_at IS NULL AND b.kind = 'base')`),
    upcoming: n("SELECT COUNT(*) AS n FROM events WHERE status = 'prevu' AND starts_at >= ?", now),
    events_month: n("SELECT COUNT(*) AS n FROM events WHERE status != 'annule' AND starts_at >= ? AND starts_at < ?", month, now),
    presence_rate: (() => {
      const r = get("SELECT SUM(presence = 'present') AS p, SUM(presence IS NOT NULL) AS t FROM registrations r JOIN events e ON e.id = r.event_id WHERE e.starts_at >= ?", month);
      return r.t ? Math.round((r.p / r.t) * 100) : null;
    })(),
    pending_applications: n("SELECT COUNT(*) AS n FROM applications WHERE status IN ('en_attente','rendu')"),
    open_scouting: n("SELECT COUNT(*) AS n FROM scouting WHERE status IN ('signale','reetude')"),
    active_operations: n("SELECT COUNT(*) AS n FROM operations WHERE status IN ('planifiee','en_cours')"),
    battalions: all(`SELECT b.id, b.name, b.kind, b.color, b.max_members, (SELECT COUNT(*) FROM assignments a WHERE a.battalion_id = b.id AND a.end_at IS NULL) AS members
                     FROM battalions b WHERE b.status = 'actif' ORDER BY b.kind, members DESC`),
    activity: all(`SELECT substr(e.starts_at, 1, 10) AS day, COUNT(DISTINCT e.id) AS events, SUM(r.presence = 'present') AS presences
                   FROM events e LEFT JOIN registrations r ON r.event_id = e.id WHERE e.starts_at >= ? AND e.starts_at < ? AND e.status != 'annule'
                   GROUP BY day ORDER BY day`, month, now),
    top_instructors: all(`SELECT u.id, u.char_name, COUNT(*) AS n FROM events e JOIN users u ON u.id = e.instructor_id
                          WHERE e.status != 'annule' AND e.starts_at >= ? GROUP BY u.id ORDER BY n DESC LIMIT 5`, month),
  });
}));

// ── Vérification de la configuration (ce qu'il reste à remplir) ────────────
router.get('/config-check', needPerm('admin.site'), h((req, res) => {
  const s = allSettings();
  const env = (k) => !!process.env[k];
  res.json([
    { label: 'Adresse publique du site (BASE_URL)', ok: env('BASE_URL'), hint: '.env → BASE_URL=https://ton-site.fr' },
    { label: 'Application Discord (DISCORD_CLIENT_ID / SECRET)', ok: env('DISCORD_CLIENT_ID') && env('DISCORD_CLIENT_SECRET'), hint: 'https://discord.com/developers/applications' },
    { label: 'Serveur Discord obligatoire (DISCORD_GUILD_ID)', ok: env('DISCORD_GUILD_ID'), hint: 'Clic droit sur le serveur → Copier l\'identifiant' },
    { label: 'Correspondance rôles Discord → site (ROLE_MAP)', ok: env('ROLE_MAP'), hint: 'Voir .env.example' },
    { label: 'Webhook Discord pour les annonces', ok: !!(s.discordWebhook || process.env.DISCORD_WEBHOOK_URL), hint: 'Réglages → Discord' },
    { label: 'Mot de passe admin changé', ok: !!process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD !== 'change-moi', hint: '.env → ADMIN_PASSWORD' },
    { label: 'Noms définitifs des bataillons de base', ok: !all("SELECT name FROM battalions WHERE kind = 'base'").some((b) => /^\d+e?r? bataillon –/.test(b.name)), hint: 'Bataillons → Modifier (noms provisoires)' },
    { label: 'Au moins un test écrit actif', ok: !!get('SELECT 1 AS x FROM tests WHERE active = 1'), hint: 'Recrutement → Tests écrits' },
  ]);
}));

// ── Sauvegarde et exports ──────────────────────────────────────────────────
router.post('/backup', needPerm('admin.site'), h((req, res) => {
  const file = require('../jobs').backup();
  core.audit(req.user, 'sauvegarde', file);
  res.json({ ok: !!file, file });
}));
router.get('/backup/download', needPerm('admin.site'), h((req, res) => {
  const file = require('../jobs').backup();
  if (!file || !fs.existsSync(file)) throw new HttpError(500, 'Sauvegarde impossible');
  core.audit(req.user, 'téléchargement de la base', null);
  res.download(file);
}));
function csv(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = (v) => { const s = v == null ? '' : String(v); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + [cols.join(';'), ...rows.map((r) => cols.map((c) => esc(r[c])).join(';'))].join('\n');
}
const EXPORTS = {
  ninjas: () => all(`SELECT u.id, u.char_name AS personnage, u.display_name AS pseudo, c.name AS clan, u.grade, u.chakra AS natures, u.xp, u.status AS statut,
                     (SELECT GROUP_CONCAT(role) FROM user_roles r WHERE r.user_id = u.id) AS roles,
                     (SELECT GROUP_CONCAT(b.name, ' | ') FROM assignments a JOIN battalions b ON b.id = a.battalion_id WHERE a.user_id = u.id AND a.end_at IS NULL) AS bataillons
                     FROM users u LEFT JOIN clans c ON c.id = u.clan_id ORDER BY u.char_name`),
  inscriptions: () => all(`SELECT e.title AS seance, e.starts_at AS date, u.char_name AS ninja, r.status AS statut, r.presence, r.note, r.comment AS commentaire
                           FROM registrations r JOIN events e ON e.id = r.event_id JOIN users u ON u.id = r.user_id ORDER BY e.starts_at DESC`),
  affectations: () => all(`SELECT u.char_name AS ninja, b.name AS bataillon, a.start_at AS debut, a.end_at AS fin, a.reason AS motif, a.end_reason AS motif_fin
                           FROM assignments a JOIN users u ON u.id = a.user_id JOIN battalions b ON b.id = a.battalion_id ORDER BY a.start_at DESC`),
  journal: () => all('SELECT at AS date, actor_name AS auteur, action, target AS cible, details FROM audit ORDER BY id DESC'),
};
router.get('/export/:what.csv', needPerm('stats.view', 'admin.site'), h((req, res) => {
  const fn = EXPORTS[req.params.what];
  if (!fn) throw new HttpError(404, 'Export inconnu');
  res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="kunren-${req.params.what}.csv"`).send(csv(fn()));
}));

router.get('/info', needPerm('admin.site'), h((req, res) => {
  let size = null; try { size = fs.statSync(DB_FILE).size; } catch { /* mémoire */ }
  res.json({ node: process.version, db_size: size, uptime: Math.round(process.uptime()) });
}));

module.exports = router;
