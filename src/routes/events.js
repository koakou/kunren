// Catalogue de cours, cours et entraînements datés, inscriptions, liste d'attente,
// présences, notes (F → SS), validation, calendrier .ics.
const crypto = require('crypto');
const router = require('express').Router();
const { all, get, run, tx, getSetting } = require('../db');
const core = require('../core');
const lists = require('../lists');
const { h, needAuth, needPerm, str, int, oneOf, date, HttpError } = require('../http');

// ── Catalogue de cours ─────────────────────────────────────────────────────
router.get('/courses', h((req, res) => {
  const rows = all(`SELECT c.*, b.name AS unlock_battalion, u.char_name AS author,
                    (SELECT COUNT(*) FROM events e WHERE e.course_id = c.id AND e.status = 'prevu' AND e.starts_at >= ?) AS upcoming,
                    (SELECT COUNT(*) FROM course_completions cc WHERE cc.course_id = c.id) AS graduates
                    FROM courses c LEFT JOIN battalions b ON b.id = c.unlock_battalion_id LEFT JOIN users u ON u.id = c.created_by
                    WHERE c.active = 1 OR ? ORDER BY c.category, c.title`, new Date().toISOString(), req.query.all === '1' && core.can(req.user, 'event.create'));
  if (req.user) {
    const done = new Set(all('SELECT course_id FROM course_completions WHERE user_id = ?', req.user.id).map((r) => r.course_id));
    for (const c of rows) {
      c.completed = done.has(c.id);
      c.recommended = !c.completed && ((c.chakra && req.user.chakra.includes(c.chakra)) || (c.specialty && req.user.specialties.includes(c.specialty))
        || (c.unlock_battalion_id && req.user.battalions.includes(c.unlock_battalion_id)) || (c.grants_ninja && !core.isNinja(req.user)));
    }
  }
  res.json(rows);
}));

function readCourse(body, user) {
  const s = getSetting('grades');
  const f = {
    title: str(body.title, { max: 120, required: true, name: 'Titre' }),
    description: str(body.description, { max: 4000 }),
    category: oneOf(body.category || lists.keys('courseCategories')[0], lists.keys('courseCategories'), 'Catégorie'),
    official: core.can(user, 'event.official') ? (body.official === false || body.official === 0 ? 0 : 1) : 0,
    chakra: body.chakra || null, specialty: body.specialty || null,
    min_grade: body.min_grade || null, unlock_grade: body.unlock_grade || null,
    unlock_battalion_id: int(body.unlock_battalion_id, { min: 1 }),
    grants_ninja: body.grants_ninja && core.can(user, 'user.manage') ? 1 : 0,
  };
  if (f.min_grade && !s.includes(f.min_grade)) throw new HttpError(400, 'Grade inconnu');
  if (f.unlock_grade && !s.includes(f.unlock_grade)) throw new HttpError(400, 'Grade inconnu');
  return f;
}
const canEditCourse = (user, c) => core.can(user, 'attendance.manage') || core.can(user, 'battalion.admin') || c.created_by === user.id;

router.post('/courses', needPerm('event.create'), h((req, res) => {
  const f = readCourse(req.body, req.user);
  const keys = Object.keys(f);
  const r = run(`INSERT INTO courses(${keys.join(',')}, created_by) VALUES (${keys.map(() => '?').join(',')}, ?)`, ...keys.map((k) => f[k]), req.user.id);
  core.audit(req.user, 'cours créé', f.title, f.official ? 'officiel' : 'communautaire');
  res.status(201).json({ id: r.id });
}));
router.patch('/courses/:id', needPerm('event.create'), h((req, res) => {
  const c = get('SELECT * FROM courses WHERE id = ?', Number(req.params.id));
  if (!c) throw new HttpError(404, 'Cours introuvable');
  if (!canEditCourse(req.user, c)) throw new HttpError(403, 'Seul l\'auteur ou le staff peut le modifier');
  const f = readCourse({ ...c, ...req.body }, req.user);
  if ('active' in req.body) f.active = req.body.active ? 1 : 0;
  if (!core.can(req.user, 'user.manage')) f.grants_ninja = c.grants_ninja;
  const keys = Object.keys(f);
  run(`UPDATE courses SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => f[k]), c.id);
  core.audit(req.user, 'cours modifié', f.title);
  res.json({ ok: true });
}));

router.delete('/courses/:id', needPerm('event.create'), h((req, res) => {
  const c = get('SELECT * FROM courses WHERE id = ?', Number(req.params.id));
  if (!c) throw new HttpError(404, 'Cours introuvable');
  if (!canEditCourse(req.user, c)) throw new HttpError(403, 'Seul l\'auteur ou le staff peut le supprimer');
  tx(() => {
    run("UPDATE events SET status = 'annule' WHERE course_id = ? AND status = 'prevu' AND starts_at > ?", c.id, new Date().toISOString());
    run('DELETE FROM courses WHERE id = ?', c.id);
  });
  core.audit(req.user, 'cours supprimé', c.title);
  res.json({ ok: true });
}));

// ── Cours et entraînements datés ───────────────────────────────────────────
function eventVisible(e, user) {
  if (!e.battalion_id || !e.members_only) return true;
  if (!user) return false;
  return user.battalions.includes(e.battalion_id) || core.canManageBattalion(user, e.battalion_id) || core.can(user, 'attendance.manage');
}
function canManageEvent(user, e) {
  if (!user) return false;
  return core.can(user, 'attendance.manage') || e.instructor_id === user.id || e.created_by === user.id
    || (e.battalion_id != null && core.canManageBattalion(user, e.battalion_id));
}

router.get('/events', h((req, res) => {
  const where = ['1=1']; const p = [];
  const from = req.query.from ? new Date(req.query.from).toISOString() : new Date(Date.now() - 864e5 * (req.query.past ? 365 : 0.1)).toISOString();
  where.push('e.starts_at >= ?'); p.push(from);
  if (req.query.to) { where.push('e.starts_at < ?'); p.push(new Date(req.query.to).toISOString()); }
  if (req.query.battalion) { where.push('e.battalion_id = ?'); p.push(Number(req.query.battalion)); }
  if (req.query.kind) { where.push('e.kind = ?'); p.push(req.query.kind); }
  if (req.query.course) { where.push('e.course_id = ?'); p.push(Number(req.query.course)); }
  if (req.query.mine && req.user) { where.push('(e.instructor_id = ? OR e.created_by = ?)'); p.push(req.user.id, req.user.id); }
  if (!req.query.cancelled) where.push("e.status != 'annule'");
  const rows = all(`SELECT e.*, b.name AS battalion, b.color AS battalion_color, u.char_name AS instructor, c.official, c.category, c.chakra, c.specialty,
                    (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status = 'inscrit') AS registered,
                    (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.id AND r.status = 'attente') AS waiting
                    FROM events e LEFT JOIN battalions b ON b.id = e.battalion_id LEFT JOIN users u ON u.id = e.instructor_id
                    LEFT JOIN courses c ON c.id = e.course_id WHERE ${where.join(' AND ')} ORDER BY e.starts_at LIMIT 500`, ...p);
  const mine = req.user ? new Map(all('SELECT event_id, status FROM registrations WHERE user_id = ?', req.user.id).map((r) => [r.event_id, r.status])) : new Map();
  res.json(rows.filter((e) => eventVisible(e, req.user)).map((e) => ({ ...e, my_status: mine.get(e.id) || null, can_manage: canManageEvent(req.user, e) })));
}));

router.get('/events/:id', h((req, res) => {
  const e = get(`SELECT e.*, b.name AS battalion, b.color AS battalion_color, u.char_name AS instructor, c.title AS course_title, c.official, c.category,
                 c.grants_ninja, c.unlock_battalion_id, ub.name AS unlock_battalion
                 FROM events e LEFT JOIN battalions b ON b.id = e.battalion_id LEFT JOIN users u ON u.id = e.instructor_id
                 LEFT JOIN courses c ON c.id = e.course_id LEFT JOIN battalions ub ON ub.id = c.unlock_battalion_id WHERE e.id = ?`, Number(req.params.id));
  if (!e || !eventVisible(e, req.user)) throw new HttpError(404, 'Événement introuvable');
  e.registered = get("SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND status = 'inscrit'", e.id).n;
  e.waiting = get("SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND status = 'attente'", e.id).n;
  e.can_manage = canManageEvent(req.user, e);
  if (req.user) {
    const r = get('SELECT * FROM registrations WHERE event_id = ? AND user_id = ?', e.id, req.user.id);
    e.my_status = r ? r.status : null; e.my_registration = r || null;
  }
  if (e.can_manage) {
    e.participants = all(`SELECT r.*, u.char_name, u.display_name, u.avatar, u.grade, u.chakra, u.specialties, u.xp,
                          (SELECT GROUP_CONCAT(b.name, ' · ') FROM assignments a JOIN battalions b ON b.id = a.battalion_id WHERE a.user_id = u.id AND a.end_at IS NULL) AS battalions
                          FROM registrations r JOIN users u ON u.id = r.user_id WHERE r.event_id = ? AND r.status != 'annule'
                          ORDER BY r.status, r.created_at`, e.id).map((p) => ({ ...p, chakra: core.parse(p.chakra, []), specialties: core.parse(p.specialties, []) }));
  } else if (core.can(req.user, 'battalion.view_full')) {
    e.participants = all(`SELECT u.id AS user_id, u.char_name, u.display_name, u.avatar, r.status FROM registrations r JOIN users u ON u.id = r.user_id
                          WHERE r.event_id = ? AND r.status = 'inscrit' ORDER BY r.created_at`, e.id);
  }
  res.json(e);
}));

function readEvent(body, user, partial) {
  const f = {};
  if (!partial || 'title' in body) f.title = str(body.title, { max: 120, required: true, name: 'Titre' });
  if (!partial || 'description' in body) f.description = str(body.description, { max: 4000 });
  if (!partial || 'starts_at' in body) f.starts_at = date(body.starts_at, 'Date');
  if (!partial || 'duration_min' in body) f.duration_min = int(body.duration_min, { min: 5, max: 1440, name: 'Durée' }) || 60;
  if (!partial || 'location' in body) f.location = str(body.location, { max: 120 });
  if (!partial || 'capacity' in body) f.capacity = int(body.capacity, { min: 1, max: 1000, name: 'Places' });
  if (!partial || 'members_only' in body) f.members_only = body.members_only ? 1 : 0;
  if (!partial || 'kind' in body) f.kind = oneOf(body.kind || 'cours', ['cours', 'entrainement'], 'Type');
  if (!partial || 'course_id' in body) f.course_id = int(body.course_id, { min: 1 });
  if (!partial || 'battalion_id' in body) f.battalion_id = int(body.battalion_id, { min: 1 });
  if (!partial || 'instructor_id' in body) f.instructor_id = int(body.instructor_id, { min: 1 }) || (partial ? undefined : user.id);
  if (f.instructor_id === undefined) delete f.instructor_id;
  return f;
}

router.post('/events', needAuth, h((req, res) => {
  const f = readEvent(req.body, req.user, false);
  const allowed = core.can(req.user, 'event.create') || (f.battalion_id && core.canManageBattalion(req.user, f.battalion_id));
  if (!allowed) throw new HttpError(403, 'Tu ne peux pas programmer d\'entraînement');
  if (f.battalion_id && !core.canManageBattalion(req.user, f.battalion_id) && !core.can(req.user, 'event.create')) throw new HttpError(403, 'Ce bataillon n\'est pas le tien');
  if (f.course_id) {
    const c = get('SELECT * FROM courses WHERE id = ?', f.course_id);
    if (!c) throw new HttpError(400, 'Cours inconnu');
    if (!f.title) f.title = c.title;
  }
  const repeat = int(req.body.repeat_weeks, { min: 0, max: 26, name: 'Répétition' }) || 0;
  const series = repeat ? crypto.randomBytes(6).toString('hex') : null;
  const ids = tx(() => {
    const out = [];
    for (let i = 0; i <= repeat; i++) {
      const start = new Date(new Date(f.starts_at).getTime() + i * 7 * 864e5).toISOString();
      const vals = { ...f, starts_at: start, series_id: series, created_by: req.user.id };
      const keys = Object.keys(vals);
      out.push(run(`INSERT INTO events(${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`, ...keys.map((k) => vals[k])).id);
    }
    return out;
  });
  core.audit(req.user, f.kind === 'cours' ? 'cours programmé' : 'entraînement programmé', f.title, repeat ? `${repeat + 1} séances` : f.starts_at);
  if (f.battalion_id) {
    core.notify(core.battalionMembers(f.battalion_id).filter((u) => u !== req.user.id), `Nouvel entraînement : ${f.title}`,
      new Date(f.starts_at).toLocaleString('fr-FR', { timeZone: process.env.TZ_DISPLAY || 'Europe/Paris' }), `#/evenements/${ids[0]}`);
  }
  core.discord(null, { title: `📜 ${f.kind === 'cours' ? 'Nouveau cours' : 'Nouvel entraînement'} : ${f.title}`, description: `${f.description || ''}\n🗓 ${new Date(f.starts_at).toLocaleString('fr-FR', { timeZone: process.env.TZ_DISPLAY || 'Europe/Paris' })}${f.location ? '\n📍 ' + f.location : ''}${repeat ? `\n🔁 ${repeat + 1} séances hebdomadaires` : ''}`, url: process.env.BASE_URL ? `${process.env.BASE_URL}/#/evenements/${ids[0]}` : undefined });
  res.status(201).json({ id: ids[0], ids });
}));

function loadManaged(req) {
  const e = get('SELECT * FROM events WHERE id = ?', Number(req.params.id));
  if (!e) throw new HttpError(404, 'Événement introuvable');
  if (!canManageEvent(req.user, e)) throw new HttpError(403, 'Droits insuffisants');
  return e;
}

router.patch('/events/:id', needAuth, h((req, res) => {
  const e = loadManaged(req);
  const f = readEvent(req.body, req.user, true);
  const keys = Object.keys(f);
  const series = req.body.whole_series && e.series_id;
  if (keys.length) {
    if (series) {
      const g = { ...f }; delete g.starts_at;
      const k2 = Object.keys(g);
      if (k2.length) run(`UPDATE events SET ${k2.map((k) => `${k} = ?`).join(', ')} WHERE series_id = ? AND status = 'prevu' AND starts_at >= ?`, ...k2.map((k) => g[k]), e.series_id, e.starts_at);
      if (f.starts_at) run('UPDATE events SET starts_at = ?, reminded = 0 WHERE id = ?', f.starts_at, e.id);
    } else run(`UPDATE events SET ${keys.map((k) => `${k} = ?`).join(', ')}${f.starts_at ? ', reminded = 0' : ''} WHERE id = ?`, ...keys.map((k) => f[k]), e.id);
  }
  if (f.starts_at && f.starts_at !== e.starts_at) {
    const users = all("SELECT user_id FROM registrations WHERE event_id = ? AND status != 'annule'", e.id).map((r) => r.user_id);
    core.notify(users, `Changement d'horaire : ${e.title}`, new Date(f.starts_at).toLocaleString('fr-FR', { timeZone: process.env.TZ_DISPLAY || 'Europe/Paris' }), `#/evenements/${e.id}`);
  }
  core.audit(req.user, 'événement modifié', e.title, keys.join(', '));
  res.json({ ok: true });
}));

router.post('/events/:id/cancel', needAuth, h((req, res) => {
  const e = loadManaged(req);
  const ids = req.body.whole_series && e.series_id
    ? all("SELECT id FROM events WHERE series_id = ? AND status = 'prevu' AND starts_at >= ?", e.series_id, e.starts_at).map((r) => r.id) : [e.id];
  for (const id of ids) {
    run("UPDATE events SET status = 'annule' WHERE id = ?", id);
    const users = all("SELECT user_id FROM registrations WHERE event_id = ? AND status != 'annule'", id).map((r) => r.user_id);
    core.notify(users, `Annulé : ${e.title}`, str(req.body.reason, { max: 300 }) || 'L\'instructeur a annulé la séance.', `#/evenements/${id}`);
  }
  core.audit(req.user, 'événement annulé', e.title, `${ids.length} séance(s)`);
  res.json({ ok: true, cancelled: ids.length });
}));

router.post('/events/:id/close', needAuth, h((req, res) => {
  const e = loadManaged(req);
  run("UPDATE events SET status = 'termine' WHERE id = ?", e.id);
  if (req.body.mark_absent) run("UPDATE registrations SET presence = 'absent' WHERE event_id = ? AND status = 'inscrit' AND presence IS NULL", e.id);
  core.audit(req.user, 'séance clôturée', e.title);
  res.json({ ok: true });
}));

// ── Inscriptions ───────────────────────────────────────────────────────────
router.post('/events/:id/register', needAuth, h((req, res) => {
  const e = get('SELECT e.*, c.min_grade FROM events e LEFT JOIN courses c ON c.id = e.course_id WHERE e.id = ?', Number(req.params.id));
  if (!e || !eventVisible(e, req.user)) throw new HttpError(404, 'Événement introuvable');
  if (e.status !== 'prevu') throw new HttpError(400, 'Inscriptions closes');
  if (new Date(e.starts_at).getTime() + e.duration_min * 60000 < Date.now()) throw new HttpError(400, 'Cette séance est passée');
  if (e.kind === 'entrainement' && e.battalion_id && e.members_only && !req.user.battalions.includes(e.battalion_id)) throw new HttpError(403, 'Réservé aux membres du bataillon');
  if (e.min_grade) {
    const g = getSetting('grades');
    if (g.indexOf(req.user.grade) < g.indexOf(e.min_grade)) throw new HttpError(403, `Grade minimum : ${e.min_grade}`);
  }
  const existing = get('SELECT * FROM registrations WHERE event_id = ? AND user_id = ?', e.id, req.user.id);
  if (existing && existing.status !== 'annule') throw new HttpError(409, 'Déjà inscrit');
  const count = get("SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND status = 'inscrit'", e.id).n;
  const status = e.capacity && count >= e.capacity ? 'attente' : 'inscrit';
  if (existing) run("UPDATE registrations SET status = ?, created_at = datetime('now') WHERE id = ?", status, existing.id);
  else run('INSERT INTO registrations(event_id, user_id, status) VALUES (?,?,?)', e.id, req.user.id, status);
  res.status(201).json({ status });
}));

function promoteWaitlist(e) {
  if (!e.capacity) return;
  const count = get("SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND status = 'inscrit'", e.id).n;
  if (count >= e.capacity) return;
  const next = all("SELECT * FROM registrations WHERE event_id = ? AND status = 'attente' ORDER BY created_at LIMIT ?", e.id, e.capacity - count);
  for (const r of next) {
    run("UPDATE registrations SET status = 'inscrit' WHERE id = ?", r.id);
    core.notify(r.user_id, `Une place s'est libérée : ${e.title}`, 'Tu passes de la liste d\'attente aux inscrits.', `#/evenements/${e.id}`);
  }
}
router.delete('/events/:id/register', needAuth, h((req, res) => {
  const e = get('SELECT * FROM events WHERE id = ?', Number(req.params.id));
  if (!e) throw new HttpError(404, 'Événement introuvable');
  const r = get("SELECT * FROM registrations WHERE event_id = ? AND user_id = ? AND status != 'annule'", e.id, req.user.id);
  if (!r) throw new HttpError(404, 'Pas inscrit');
  if (r.presence) throw new HttpError(400, 'Ta présence a déjà été pointée');
  run("UPDATE registrations SET status = 'annule' WHERE id = ?", r.id);
  promoteWaitlist(e);
  res.json({ ok: true });
}));

// Le gestionnaire ajoute directement un participant (ex : ninja présent sans inscription).
router.post('/events/:id/participants', needAuth, h((req, res) => {
  const e = loadManaged(req);
  const uid = int(req.body.user_id, { required: true, name: 'Ninja' });
  if (!get('SELECT 1 AS x FROM users WHERE id = ?', uid)) throw new HttpError(404, 'Ninja introuvable');
  run(`INSERT INTO registrations(event_id, user_id, status) VALUES (?,?, 'inscrit')
       ON CONFLICT(event_id, user_id) DO UPDATE SET status = 'inscrit'`, e.id, uid);
  res.status(201).json({ ok: true });
}));

// ── Présences et notes ─────────────────────────────────────────────────────
router.put('/events/:id/participants/:user', needAuth, h((req, res) => {
  const e = loadManaged(req);
  const uid = Number(req.params.user);
  const r = get("SELECT * FROM registrations WHERE event_id = ? AND user_id = ? AND status != 'annule'", e.id, uid);
  if (!r) throw new HttpError(404, 'Participant introuvable');
  const scale = getSetting('evalScale');
  const f = {};
  if ('presence' in req.body) f.presence = req.body.presence ? oneOf(req.body.presence, ['present', 'absent'], 'Présence') : null;
  if ('note' in req.body) f.note = req.body.note ? oneOf(req.body.note, scale, 'Note') : null;
  if ('comment' in req.body) f.comment = str(req.body.comment, { max: 1000 });
  if (f.presence === 'present' && r.status === 'attente') f.status = 'inscrit';
  const merged = { ...r, ...f };
  if (merged.note && merged.presence !== 'present') { merged.presence = 'present'; f.presence = 'present'; }
  const bonus = getSetting('xpBonusByNote') || {};
  const target = merged.presence === 'present' ? (Number(getSetting('xpPerPresence')) || 0) + (Number(bonus[merged.note]) || 0) : 0;
  f.xp_awarded = target;
  const keys = Object.keys(f);
  run(`UPDATE registrations SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => f[k]), r.id);
  if (target !== r.xp_awarded) core.addXp(uid, target - r.xp_awarded);
  if (f.note && f.note !== r.note) core.notify(uid, `Évaluation : ${f.note}`, `${e.title}${f.comment ? ' – ' + f.comment : ''}`, `#/evenements/${e.id}`);
  res.json({ ok: true, xp: target });
}));

// Validation du cours → complétion, accès ninja éventuel, éligibilité à un bataillon.
router.post('/events/:id/validate', needAuth, h((req, res) => {
  const e = loadManaged(req);
  if (!e.course_id) throw new HttpError(400, 'Cette séance n\'est liée à aucun cours du catalogue');
  const c = get('SELECT c.*, b.name AS unlock_battalion FROM courses c LEFT JOIN battalions b ON b.id = c.unlock_battalion_id WHERE c.id = ?', e.course_id);
  const ids = (req.body.user_ids || []).map(Number).filter(Boolean);
  const results = [];
  for (const uid of ids) {
    const r = get("SELECT * FROM registrations WHERE event_id = ? AND user_id = ? AND status = 'inscrit'", e.id, uid);
    if (!r) continue;
    if (r.presence !== 'present') { results.push({ user_id: uid, ok: false, reason: 'non présent' }); continue; }
    run('UPDATE registrations SET validated = 1 WHERE id = ?', r.id);
    run('INSERT OR IGNORE INTO course_completions(user_id, course_id, validated_by) VALUES (?,?,?)', uid, c.id, req.user.id);
    let msg = `Tu as validé : ${c.title}.`;
    if (c.grants_ninja) {
      const b = core.promoteToNinja(uid, req.user, `Cours validé : ${c.title}`);
      if (b) msg += ` Affectation : ${b.name}.`;
    }
    if (c.unlock_grade) {
      const g = getSetting('grades'); const u = get('SELECT grade FROM users WHERE id = ?', uid);
      if (g.indexOf(u.grade) < g.indexOf(c.unlock_grade)) { run('UPDATE users SET grade = ? WHERE id = ?', c.unlock_grade, uid); msg += ` Nouveau grade : ${c.unlock_grade}.`; }
    }
    if (c.unlock_battalion) msg += ` Tu peux maintenant candidater au ${c.unlock_battalion}.`;
    core.notify(uid, `Cours validé : ${c.title}`, msg, c.unlock_battalion_id ? `#/bataillons/${c.unlock_battalion_id}` : '#/fiche');
    results.push({ user_id: uid, ok: true });
  }
  core.audit(req.user, 'cours validé', c.title, `${results.filter((r) => r.ok).length} ninja(s)`);
  res.json({ results });
}));

// ── Calendrier .ics (abonnement depuis Google Agenda, Outlook, téléphone…) ─
function icsDate(iso) { return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
function icsText(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (m) => '\\' + m); }
function ics(req, res) {
  const u = get('SELECT id FROM users WHERE ics_token = ?', String(req.params.token));
  if (!u) return res.status(404).send('Calendrier introuvable');
  const events = all(`SELECT DISTINCT e.* FROM events e LEFT JOIN registrations r ON r.event_id = e.id AND r.user_id = ?
                      WHERE e.status = 'prevu' AND e.starts_at >= ? AND (r.status IN ('inscrit','attente')
                      OR e.battalion_id IN (SELECT battalion_id FROM assignments WHERE user_id = ? AND end_at IS NULL))
                      ORDER BY e.starts_at`, u.id, new Date(Date.now() - 30 * 864e5).toISOString(), u.id);
  const ops = all(`SELECT o.* FROM operation_members m JOIN operations o ON o.id = m.operation_id WHERE m.user_id = ? AND o.status IN ('planifiee','en_cours') AND o.starts_at IS NOT NULL`, u.id);
  const host = req.get('host') || 'kunren';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kunren//FR', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${icsText(getSetting('siteName'))}`];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:event-${e.id}@${host}`, `DTSTAMP:${icsDate(new Date().toISOString())}`, `DTSTART:${icsDate(e.starts_at)}`,
      `DTEND:${icsDate(new Date(new Date(e.starts_at).getTime() + e.duration_min * 60000).toISOString())}`, `SUMMARY:${icsText(e.title)}`,
      `DESCRIPTION:${icsText(e.description)}`, `LOCATION:${icsText(e.location)}`, 'END:VEVENT');
  }
  for (const o of ops) {
    lines.push('BEGIN:VEVENT', `UID:op-${o.id}@${host}`, `DTSTAMP:${icsDate(new Date().toISOString())}`, `DTSTART:${icsDate(o.starts_at)}`,
      `DTEND:${icsDate(new Date(new Date(o.starts_at).getTime() + 2 * 3600000).toISOString())}`, `SUMMARY:${icsText('⚔ ' + o.name)}`,
      `DESCRIPTION:${icsText(o.objectives)}`, `LOCATION:${icsText(o.location)}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  res.set('Content-Type', 'text/calendar; charset=utf-8').send(lines.join('\r\n'));
}

module.exports = router;
module.exports.ics = ics;
