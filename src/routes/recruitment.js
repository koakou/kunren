// Parchemin de repérage, candidatures, convocations, tests écrits, correction, décision.
const router = require('express').Router();
const { all, get, run, getSetting } = require('../db');
const core = require('../core');
const { h, needAuth, needNinja, needPerm, str, int, oneOf, HttpError } = require('../http');

const SCOUT_STATUS = ['signale', 'reetude', 'convoque', 'accepte', 'refuse'];

// ── Droits ─────────────────────────────────────────────────────────────────
function canDecide(user, battalionId) {
  if (core.can(user, 'application.decide')) {
    // Un chef qui a ce droit par réglage ne décide que pour ses propres bataillons.
    const global = user.roles.some((r) => ['admin', 'commandement'].includes(r)) || core.can(user, 'battalion.manage_all');
    return global || user.ledBattalions.includes(battalionId) || !user.roles.includes('chef');
  }
  return !!getSetting('chefsDecide') && !!user && user.ledBattalions.includes(battalionId);
}
function canGrade(user, app) {
  if (!user) return false;
  if (core.can(user, 'test.grade')) return true;
  const who = getSetting('testCorrector');
  if (who === 'chef') return user.ledBattalions.includes(app.battalion_id);
  if (who === 'instructeur') return user.roles.includes('instructeur');
  return false;
}
const canManageTest = (user, battalionId) => core.can(user, 'test.manage') || (user && user.ledBattalions.includes(Number(battalionId)));

// ── Parchemin de repérage ──────────────────────────────────────────────────
router.get('/scouting', needPerm('scouting.write', 'scouting.review'), h((req, res) => {
  const review = core.can(req.user, 'scouting.review');
  const where = review ? '1=1' : 's.author_id = ?';
  const p = review ? [] : [req.user.id];
  let rows = all(`SELECT s.*, u.char_name, u.display_name, u.avatar, u.grade, u.chakra, a.char_name AS author, c.name AS clan,
                  (SELECT GROUP_CONCAT(b.name, ' · ') FROM assignments x JOIN battalions b ON b.id = x.battalion_id WHERE x.user_id = u.id AND x.end_at IS NULL) AS battalions
                  FROM scouting s JOIN users u ON u.id = s.user_id LEFT JOIN users a ON a.id = s.author_id LEFT JOIN clans c ON c.id = u.clan_id
                  WHERE ${where} ORDER BY CASE s.status WHEN 'signale' THEN 0 WHEN 'reetude' THEN 1 WHEN 'convoque' THEN 2 ELSE 3 END, s.created_at DESC`, ...p);
  rows = rows.map((r) => ({ ...r, targets: core.parse(r.targets, []), chakra: core.parse(r.chakra, []) }));
  if (req.query.battalion) rows = rows.filter((r) => r.targets.includes(Number(req.query.battalion)));
  if (req.query.status) rows = rows.filter((r) => r.status === req.query.status);
  res.json(rows);
}));

router.post('/scouting', needPerm('scouting.write'), h((req, res) => {
  const uid = int(req.body.user_id, { required: true, name: 'Ninja' });
  const target = core.loadUser(uid);
  if (!target) throw new HttpError(404, 'Ninja introuvable');
  if (uid === req.user.id) throw new HttpError(400, 'Tu ne peux pas te signaler toi-même');
  const targets = (req.body.targets || []).map(Number).filter((id) => get("SELECT 1 AS x FROM battalions WHERE id = ? AND kind = 'special'", id));
  const r = run('INSERT INTO scouting(user_id, author_id, comment, strengths, targets) VALUES (?,?,?,?,?)', uid,
    req.user.id, str(req.body.comment, { max: 2000, required: true, name: 'Commentaire' }), str(req.body.strengths, { max: 500 }), JSON.stringify(targets));
  core.audit(req.user, 'repérage', target.char_name || target.display_name);
  const reviewers = all("SELECT DISTINCT r.user_id FROM user_roles r JOIN role_permissions p ON p.role = r.role WHERE p.perm = 'scouting.review'").map((x) => x.user_id);
  core.notify(reviewers.filter((x) => x !== req.user.id), 'Nouveau signalement sur le parchemin', target.char_name || target.display_name, '#/reperage');
  res.status(201).json({ id: r.id });
}));

router.patch('/scouting/:id', needPerm('scouting.review'), h((req, res) => {
  const s = get('SELECT * FROM scouting WHERE id = ?', Number(req.params.id));
  if (!s) throw new HttpError(404, 'Signalement introuvable');
  const status = oneOf(req.body.status, SCOUT_STATUS, 'Statut');
  run("UPDATE scouting SET status = ?, updated_at = datetime('now') WHERE id = ?", status, s.id);
  const u = get('SELECT char_name, display_name FROM users WHERE id = ?', s.user_id);
  core.audit(req.user, `repérage : ${status}`, u.char_name || u.display_name);
  let application = null;
  if (status === 'convoque') {
    const bid = int(req.body.battalion_id, { required: true, name: 'Bataillon' });
    application = convoke(s.user_id, bid, req.user, s.id, str(req.body.message, { max: 500 }));
  }
  res.json({ ok: true, application });
}));

function convoke(userId, battalionId, actor, scoutingId, message) {
  const b = get("SELECT * FROM battalions WHERE id = ? AND kind = 'special' AND status = 'actif'", battalionId);
  if (!b) throw new HttpError(400, 'Bataillon spécialisé invalide');
  if (get("SELECT 1 AS x FROM applications WHERE user_id = ? AND battalion_id = ? AND status IN ('en_attente','test','rendu')", userId, b.id)) throw new HttpError(409, 'Un dossier est déjà en cours pour ce bataillon');
  const r = run('INSERT INTO applications(user_id, battalion_id, origin, scouting_id, status, motivation) VALUES (?,?,?,?,?,?)',
    userId, b.id, 'convocation', scoutingId || null, 'en_attente', message || null);
  const test = get('SELECT * FROM tests WHERE battalion_id = ? AND active = 1', b.id);
  if (test) sendTest(r.id, test, actor);
  else core.notify(userId, `Convocation : ${b.name}`, message || 'Tu as été remarqué. Le commandement étudie ton dossier.', `#/candidatures/${r.id}`);
  core.audit(actor, 'convocation', `#${userId} → ${b.name}`);
  return r.id;
}
function sendTest(appId, test, actor) {
  const days = Number(test.deadline_days) || 7;
  const deadline = new Date(Date.now() + days * 864e5).toISOString();
  run("UPDATE applications SET status = 'test', test_id = ?, test_deadline = ?, updated_at = datetime('now') WHERE id = ?", test.id, deadline, appId);
  const a = get('SELECT a.user_id, b.name FROM applications a JOIN battalions b ON b.id = a.battalion_id WHERE a.id = ?', appId);
  core.notify(a.user_id, `Test écrit : ${a.name}`, `Tu as ${days} jour(s) pour passer « ${test.title} ».`, `#/candidatures/${appId}`);
  if (actor) core.audit(actor, 'test envoyé', `dossier #${appId}`, test.title);
}

// ── Candidatures ───────────────────────────────────────────────────────────
router.post('/applications', needNinja, h((req, res) => {
  const b = get('SELECT * FROM battalions WHERE id = ?', int(req.body.battalion_id, { required: true, name: 'Bataillon' }));
  if (!b) throw new HttpError(404, 'Bataillon introuvable');
  const el = core.eligibility(req.user, b);
  if (!el.eligible) throw new HttpError(403, el.reasons.join(' · '));
  if (!core.can(req.user, 'application.create')) throw new HttpError(403, 'Droits insuffisants');
  if (get("SELECT 1 AS x FROM applications WHERE user_id = ? AND battalion_id = ? AND status IN ('en_attente','test','rendu')", req.user.id, b.id)) throw new HttpError(409, 'Candidature déjà en cours');
  const r = run('INSERT INTO applications(user_id, battalion_id, motivation) VALUES (?,?,?)', req.user.id, b.id, str(req.body.motivation, { max: 3000 }));
  core.audit(req.user, 'candidature', b.name);
  if (b.chief_id) core.notify(b.chief_id, `Nouvelle candidature : ${b.name}`, req.user.char_name || req.user.display_name, '#/recrutement');
  const test = get('SELECT * FROM tests WHERE battalion_id = ? AND active = 1', b.id);
  if (test && getSetting('autoSendTest')) sendTest(r.id, test, null);
  res.status(201).json({ id: r.id });
}));

router.get('/applications', needAuth, h((req, res) => {
  res.json(all(`SELECT a.id, a.status, a.origin, a.created_at, a.updated_at, a.test_deadline, a.decision_reason, a.final_score, a.max_score,
                b.id AS battalion_id, b.name AS battalion, b.color FROM applications a JOIN battalions b ON b.id = a.battalion_id
                WHERE a.user_id = ? ORDER BY a.created_at DESC`, req.user.id));
}));

// Dossiers à traiter (commandement, chefs, correcteurs)
router.get('/applications/manage', needAuth, h((req, res) => {
  const rows = all(`SELECT a.*, b.name AS battalion, b.color, u.char_name, u.display_name, u.avatar, u.grade, t.title AS test_title, r.char_name AS reviewer
                    FROM applications a JOIN battalions b ON b.id = a.battalion_id JOIN users u ON u.id = a.user_id
                    LEFT JOIN tests t ON t.id = a.test_id LEFT JOIN users r ON r.id = a.reviewer_id
                    WHERE a.status IN (${req.query.closed ? "'accepte','refuse','retire'" : "'en_attente','test','rendu'"})
                    ORDER BY a.updated_at DESC LIMIT 300`);
  const out = rows.filter((a) => canDecide(req.user, a.battalion_id) || canGrade(req.user, a)).map((a) => ({
    ...a, answers: undefined, can_decide: canDecide(req.user, a.battalion_id), can_grade: canGrade(req.user, a),
  }));
  res.json(out);
}));

router.get('/applications/:id', needAuth, h((req, res) => {
  const a = get(`SELECT a.*, b.name AS battalion, b.color, u.char_name, u.display_name, u.grade, u.chakra, d.char_name AS decider, r.char_name AS reviewer
                 FROM applications a JOIN battalions b ON b.id = a.battalion_id JOIN users u ON u.id = a.user_id
                 LEFT JOIN users d ON d.id = a.decided_by LEFT JOIN users r ON r.id = a.reviewer_id WHERE a.id = ?`, Number(req.params.id));
  if (!a) throw new HttpError(404, 'Dossier introuvable');
  const owner = a.user_id === req.user.id;
  const staff = canDecide(req.user, a.battalion_id) || canGrade(req.user, a);
  if (!owner && !staff) throw new HttpError(403, 'Accès refusé');
  a.answers = core.parse(a.answers, null);
  a.chakra = core.parse(a.chakra, []);
  a.can_decide = canDecide(req.user, a.battalion_id);
  a.can_grade = canGrade(req.user, a);
  a.has_test_available = !!get('SELECT 1 AS x FROM tests WHERE battalion_id = ? AND active = 1', a.battalion_id);
  if (a.test_id) {
    const t = get('SELECT * FROM tests WHERE id = ?', a.test_id);
    t.questions = core.parse(t.questions, []);
    // Le candidat ne voit pas les bonnes réponses ; il voit les questions une fois le test commencé.
    if (!staff) {
      t.questions = a.started_at ? t.questions.map(({ answer, ...q }) => q) : []; // eslint-disable-line no-unused-vars
    }
    a.test = t;
  }
  if (staff) {
    a.scouting = a.scouting_id ? get('SELECT s.*, x.char_name AS author FROM scouting s LEFT JOIN users x ON x.id = s.author_id WHERE s.id = ?', a.scouting_id) : null;
    a.completions = all('SELECT c.title FROM course_completions cc JOIN courses c ON c.id = cc.course_id WHERE cc.user_id = ?', a.user_id).map((c) => c.title);
  }
  res.json(a);
}));

router.post('/applications/:id/withdraw', needAuth, h((req, res) => {
  const a = get('SELECT * FROM applications WHERE id = ? AND user_id = ?', Number(req.params.id), req.user.id);
  if (!a || !['en_attente', 'test'].includes(a.status)) throw new HttpError(400, 'Impossible de retirer ce dossier');
  run("UPDATE applications SET status = 'retire', updated_at = datetime('now') WHERE id = ?", a.id);
  res.json({ ok: true });
}));

// Convocation directe d'un ninja (sans passer par le parchemin)
router.post('/applications/convoke', needPerm('scouting.review', 'application.decide'), h((req, res) => {
  const id = convoke(int(req.body.user_id, { required: true, name: 'Ninja' }), int(req.body.battalion_id, { required: true, name: 'Bataillon' }), req.user, null, str(req.body.message, { max: 500 }));
  res.status(201).json({ id });
}));

router.post('/applications/:id/send-test', needAuth, h((req, res) => {
  const a = get('SELECT * FROM applications WHERE id = ?', Number(req.params.id));
  if (!a) throw new HttpError(404, 'Dossier introuvable');
  if (!canDecide(req.user, a.battalion_id)) throw new HttpError(403, 'Droits insuffisants');
  if (a.status !== 'en_attente') throw new HttpError(400, 'Le dossier n\'est pas en attente');
  const test = get('SELECT * FROM tests WHERE battalion_id = ? AND active = 1', a.battalion_id);
  if (!test) throw new HttpError(400, 'Aucun test actif pour ce bataillon : crée-le dans « Tests écrits »');
  sendTest(a.id, test, req.user);
  res.json({ ok: true });
}));

router.post('/applications/:id/start', needAuth, h((req, res) => {
  const a = get('SELECT * FROM applications WHERE id = ? AND user_id = ?', Number(req.params.id), req.user.id);
  if (!a || a.status !== 'test') throw new HttpError(400, 'Aucun test à passer');
  if (a.test_deadline && new Date(a.test_deadline) < new Date()) throw new HttpError(400, 'La date limite est dépassée');
  if (!a.started_at) run("UPDATE applications SET started_at = ? WHERE id = ?", new Date().toISOString(), a.id);
  res.json({ ok: true });
}));

router.post('/applications/:id/submit', needAuth, h((req, res) => {
  const a = get('SELECT * FROM applications WHERE id = ? AND user_id = ?', Number(req.params.id), req.user.id);
  if (!a || a.status !== 'test' || !a.started_at) throw new HttpError(400, 'Aucun test en cours');
  const t = get('SELECT * FROM tests WHERE id = ?', a.test_id);
  const questions = core.parse(t.questions, []);
  const late = (a.test_deadline && new Date(a.test_deadline) < new Date())
    || (t.duration_min && Date.now() - new Date(a.started_at).getTime() > (t.duration_min + 2) * 60000);
  const raw = Array.isArray(req.body.answers) ? req.body.answers : [];
  const answers = questions.map((q, i) => (q.type === 'qcm' ? (Number.isInteger(raw[i]) ? raw[i] : null) : String(raw[i] ?? '').slice(0, 5000)));
  let auto = 0; let max = 0; let needsReview = false;
  questions.forEach((q, i) => {
    const pts = Number(q.points) || 1; max += pts;
    if (q.type === 'qcm') { if (answers[i] === q.answer) auto += pts; } else needsReview = true;
  });
  run(`UPDATE applications SET status = 'rendu', answers = ?, submitted_at = ?, auto_score = ?, max_score = ?, final_score = ?,
       review_comment = ?, updated_at = datetime('now') WHERE id = ?`,
  JSON.stringify(answers), new Date().toISOString(), auto, max, needsReview ? null : auto, late ? 'Rendu hors délai' : null, a.id);
  const b = get('SELECT name, chief_id FROM battalions WHERE id = ?', a.battalion_id);
  if (b.chief_id) core.notify(b.chief_id, `Test rendu : ${b.name}`, req.user.char_name || req.user.display_name, `#/candidatures/${a.id}`);
  res.json({ ok: true, auto_score: auto, max_score: max, late: !!late });
}));

router.post('/applications/:id/grade', needAuth, h((req, res) => {
  const a = get('SELECT * FROM applications WHERE id = ?', Number(req.params.id));
  if (!a) throw new HttpError(404, 'Dossier introuvable');
  if (!canGrade(req.user, a)) throw new HttpError(403, 'Tu n\'es pas désigné comme correcteur');
  if (a.status !== 'rendu') throw new HttpError(400, 'Le test n\'a pas été rendu');
  const t = get('SELECT * FROM tests WHERE id = ?', a.test_id);
  const questions = core.parse(t.questions, []);
  const scores = Array.isArray(req.body.scores) ? req.body.scores : [];
  const answers = core.parse(a.answers, []);
  let total = 0;
  questions.forEach((q, i) => {
    const pts = Number(q.points) || 1;
    if (q.type === 'qcm') total += answers[i] === q.answer ? pts : 0;
    else total += Math.max(0, Math.min(pts, Number(scores[i]) || 0));
  });
  run("UPDATE applications SET final_score = ?, reviewer_id = ?, review_comment = ?, updated_at = datetime('now') WHERE id = ?",
    total, req.user.id, str(req.body.comment, { max: 2000 }), a.id);
  core.audit(req.user, 'test corrigé', `dossier #${a.id}`, `${total}/${a.max_score}`);
  res.json({ ok: true, final_score: total, max_score: a.max_score, passed: a.max_score ? (total / a.max_score) * 100 >= (t.pass_score || 0) : null });
}));

router.post('/applications/:id/decide', needAuth, h((req, res) => {
  const a = get('SELECT a.*, b.name AS battalion FROM applications a JOIN battalions b ON b.id = a.battalion_id WHERE a.id = ?', Number(req.params.id));
  if (!a) throw new HttpError(404, 'Dossier introuvable');
  if (!canDecide(req.user, a.battalion_id)) throw new HttpError(403, 'Droits insuffisants');
  if (!['en_attente', 'test', 'rendu'].includes(a.status)) throw new HttpError(400, 'Dossier déjà clôturé');
  const decision = oneOf(req.body.decision, ['accepte', 'refuse'], 'Décision');
  const reason = str(req.body.reason, { max: 1000, required: decision === 'refuse', name: 'Motif du refus' });
  if (decision === 'accepte') {
    core.assign(a.user_id, a.battalion_id, req.user, { reason: `Candidature acceptée${reason ? ' : ' + reason : ''}`, force: !!req.body.force && core.can(req.user, 'battalion.admin') });
  } else {
    core.notify(a.user_id, `Candidature refusée : ${a.battalion}`, reason, `#/candidatures/${a.id}`);
  }
  run("UPDATE applications SET status = ?, decision_reason = ?, decided_by = ?, updated_at = datetime('now') WHERE id = ?", decision, reason, req.user.id, a.id);
  if (a.scouting_id) run("UPDATE scouting SET status = ?, updated_at = datetime('now') WHERE id = ?", decision, a.scouting_id);
  core.audit(req.user, decision === 'accepte' ? 'candidature acceptée' : 'candidature refusée', `#${a.user_id} → ${a.battalion}`, reason);
  res.json({ ok: true });
}));

// ── Tests écrits (questionnaires configurables par bataillon) ──────────────
router.get('/tests', needAuth, h((req, res) => {
  const rows = all('SELECT t.*, b.name AS battalion FROM tests t JOIN battalions b ON b.id = t.battalion_id ORDER BY b.name');
  res.json(rows.filter((t) => canManageTest(req.user, t.battalion_id)).map((t) => ({ ...t, questions: core.parse(t.questions, []) })));
}));
function readTest(body) {
  const qs = Array.isArray(body.questions) ? body.questions : [];
  if (qs.length > 100) throw new HttpError(400, '100 questions maximum');
  const questions = qs.map((q, i) => {
    const type = oneOf(q.type, ['qcm', 'ouverte'], `Type de la question ${i + 1}`);
    const out = { type, text: str(q.text, { max: 2000, required: true, name: `Question ${i + 1}` }), points: int(q.points, { min: 0, max: 100 }) ?? 1 };
    if (type === 'qcm') {
      out.choices = (q.choices || []).map((c) => String(c).slice(0, 300)).filter(Boolean);
      if (out.choices.length < 2) throw new HttpError(400, `Question ${i + 1} : au moins deux choix`);
      out.answer = int(q.answer, { min: 0, max: out.choices.length - 1, required: true, name: `Bonne réponse de la question ${i + 1}` });
    }
    return out;
  });
  return {
    title: str(body.title, { max: 120, required: true, name: 'Titre' }), instructions: str(body.instructions, { max: 3000 }),
    questions: JSON.stringify(questions), duration_min: int(body.duration_min, { min: 1, max: 600 }),
    deadline_days: int(body.deadline_days, { min: 1, max: 90 }) || 7, pass_score: int(body.pass_score, { min: 0, max: 100 }) ?? 50,
    active: body.active === false ? 0 : 1,
  };
}
router.post('/tests', needAuth, h((req, res) => {
  const bid = int(req.body.battalion_id, { required: true, name: 'Bataillon' });
  if (!canManageTest(req.user, bid)) throw new HttpError(403, 'Droits insuffisants');
  const f = readTest(req.body);
  if (f.active) run('UPDATE tests SET active = 0 WHERE battalion_id = ?', bid);
  const keys = Object.keys(f);
  const r = run(`INSERT INTO tests(battalion_id, ${keys.join(',')}) VALUES (?, ${keys.map(() => '?').join(',')})`, bid, ...keys.map((k) => f[k]));
  core.audit(req.user, 'test créé', f.title);
  res.status(201).json({ id: r.id });
}));
router.put('/tests/:id', needAuth, h((req, res) => {
  const t = get('SELECT * FROM tests WHERE id = ?', Number(req.params.id));
  if (!t) throw new HttpError(404, 'Test introuvable');
  if (!canManageTest(req.user, t.battalion_id)) throw new HttpError(403, 'Droits insuffisants');
  const f = readTest(req.body);
  if (f.active) run('UPDATE tests SET active = 0 WHERE battalion_id = ? AND id != ?', t.battalion_id, t.id);
  const keys = Object.keys(f);
  run(`UPDATE tests SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => f[k]), t.id);
  core.audit(req.user, 'test modifié', f.title);
  res.json({ ok: true });
}));

module.exports = router;
