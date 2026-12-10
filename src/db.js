// Base de données SQLite (module natif node:sqlite, aucune compilation nécessaire).
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const cfg = require('../config');

const DB_FILE = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'kunren.db');
if (DB_FILE !== ':memory:') fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT UNIQUE COLLATE NOCASE,
  password_hash TEXT,
  discord_id TEXT UNIQUE,
  display_name TEXT NOT NULL,
  avatar TEXT,
  status TEXT NOT NULL DEFAULT 'actif',          -- actif | suspendu
  char_name TEXT, clan_id INTEGER REFERENCES clans(id) ON DELETE SET NULL,
  grade TEXT, chakra TEXT NOT NULL DEFAULT '[]', specialties TEXT NOT NULL DEFAULT '[]',
  gifts TEXT, bio TEXT, story TEXT, path TEXT,
  fiche_status TEXT NOT NULL DEFAULT 'brouillon', -- brouillon | a_valider | valide | refuse
  fiche_reason TEXT,
  xp INTEGER NOT NULL DEFAULT 0,
  ics_token TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login TEXT
);
CREATE TABLE IF NOT EXISTS user_roles (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  PRIMARY KEY (user_id, role)
);
CREATE TABLE IF NOT EXISTS role_permissions (role TEXT NOT NULL, perm TEXT NOT NULL, PRIMARY KEY (role, perm));
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS clans (
  id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, gifts TEXT, description TEXT
);
CREATE TABLE IF NOT EXISTS staff_notes (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL, content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS battalions (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'special', -- base | special
  description TEXT, conditions TEXT, max_members INTEGER, color TEXT DEFAULT '#0a3f30',
  chief_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  visibility TEXT NOT NULL DEFAULT 'public',     -- public | members | staff
  status TEXT NOT NULL DEFAULT 'actif',          -- actif | ferme
  req_grade TEXT, req_chakra TEXT, req_course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
  discord_role_id TEXT, merged_into INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS assignments (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  battalion_id INTEGER NOT NULL REFERENCES battalions(id) ON DELETE CASCADE,
  start_at TEXT NOT NULL DEFAULT (datetime('now')), end_at TEXT,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL, reason TEXT, end_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_assign_active ON assignments(user_id, end_at);
CREATE TABLE IF NOT EXISTS courses (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT,
  category TEXT NOT NULL DEFAULT 'cours',          -- academie | cours | formation
  official INTEGER NOT NULL DEFAULT 1,             -- 1 officiel, 0 communautaire
  chakra TEXT, specialty TEXT, min_grade TEXT,
  unlock_battalion_id INTEGER REFERENCES battalions(id) ON DELETE SET NULL,
  unlock_grade TEXT, grants_ninja INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'cours',   -- cours | entrainement
  course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
  battalion_id INTEGER REFERENCES battalions(id) ON DELETE SET NULL,
  title TEXT NOT NULL, description TEXT, starts_at TEXT NOT NULL, duration_min INTEGER NOT NULL DEFAULT 60,
  location TEXT, capacity INTEGER, instructor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  series_id TEXT, status TEXT NOT NULL DEFAULT 'prevu',          -- prevu | annule | termine
  members_only INTEGER NOT NULL DEFAULT 0, reminded INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_events_start ON events(starts_at);
CREATE TABLE IF NOT EXISTS registrations (
  id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'inscrit',   -- inscrit | attente | annule
  presence TEXT, note TEXT, comment TEXT, validated INTEGER NOT NULL DEFAULT 0, xp_awarded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(event_id, user_id)
);
CREATE TABLE IF NOT EXISTS course_completions (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  validated_by INTEGER REFERENCES users(id) ON DELETE SET NULL, at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, course_id)
);
CREATE TABLE IF NOT EXISTS scouting (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  comment TEXT NOT NULL, strengths TEXT, targets TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'signale',   -- signale | reetude | convoque | accepte | refuse
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS tests (
  id INTEGER PRIMARY KEY, battalion_id INTEGER NOT NULL REFERENCES battalions(id) ON DELETE CASCADE,
  title TEXT NOT NULL, instructions TEXT, questions TEXT NOT NULL DEFAULT '[]',
  duration_min INTEGER, deadline_days INTEGER DEFAULT 7, pass_score INTEGER DEFAULT 50,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  battalion_id INTEGER NOT NULL REFERENCES battalions(id) ON DELETE CASCADE,
  origin TEXT NOT NULL DEFAULT 'candidature', scouting_id INTEGER REFERENCES scouting(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'en_attente', -- en_attente | test | rendu | accepte | refuse | retire
  motivation TEXT, decision_reason TEXT, decided_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  test_id INTEGER REFERENCES tests(id) ON DELETE SET NULL, test_deadline TEXT,
  answers TEXT, started_at TEXT, submitted_at TEXT, auto_score INTEGER, max_score INTEGER,
  final_score INTEGER, reviewer_id INTEGER REFERENCES users(id) ON DELETE SET NULL, review_comment TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS operations (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'guerre',   -- guerre | capture | mission
  name TEXT NOT NULL, starts_at TEXT, location TEXT, objectives TEXT,
  status TEXT NOT NULL DEFAULT 'planifiee',  -- planifiee | en_cours | terminee | annulee
  target_name TEXT, target_status TEXT,      -- capture : en_fuite | localisee | capturee | ramenee | perdue
  report TEXT, losses TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS operation_battalions (
  operation_id INTEGER NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
  battalion_id INTEGER NOT NULL REFERENCES battalions(id) ON DELETE CASCADE,
  at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (operation_id, battalion_id)
);
CREATE TABLE IF NOT EXISTS operation_members (
  operation_id INTEGER NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  response TEXT NOT NULL DEFAULT 'en_attente', -- en_attente | present | absent
  role TEXT, means TEXT, distinction TEXT, PRIMARY KEY (operation_id, user_id)
);
CREATE TABLE IF NOT EXISTS squads (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, purpose TEXT,
  leader_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  battalion_id INTEGER REFERENCES battalions(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS squad_members (
  squad_id INTEGER NOT NULL REFERENCES squads(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (squad_id, user_id)
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL, body TEXT, link TEXT, read_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read_at);
CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY, battalion_id INTEGER REFERENCES battalions(id) ON DELETE CASCADE,
  title TEXT NOT NULL, body TEXT, pinned INTEGER NOT NULL DEFAULT 0,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS badges (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT, icon TEXT DEFAULT '🎖',
  rule_type TEXT, rule_value INTEGER        -- presences | xp | operations | null (manuel)
);
CREATE TABLE IF NOT EXISTS user_badges (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_id INTEGER NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
  awarded_by INTEGER REFERENCES users(id) ON DELETE SET NULL, reason TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (user_id, badge_id)
);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY, actor_id INTEGER, actor_name TEXT, action TEXT NOT NULL,
  target TEXT, details TEXT, at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;
db.exec(SCHEMA);

// ── Migrations ─────────────────────────────────────────────────────────────
// Pour ajouter une colonne à une base qui existe déjà, ajoute une ligne ici.
// Elle n'est appliquée que si la colonne manque, donc on peut relancer sans risque.
// Exemple : addColumn('battalions', 'devise', 'TEXT');
function addColumn(table, column, type) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
}
void addColumn; // (aucune migration pour l'instant)

// ── Helpers ────────────────────────────────────────────────────────────────
const stmtCache = new Map();
function prep(sql) {
  let s = stmtCache.get(sql);
  if (!s) { s = db.prepare(sql); stmtCache.set(sql, s); }
  return s;
}
const clean = (params) => params.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
const all = (sql, ...p) => prep(sql).all(...clean(p)).map((r) => ({ ...r }));
const get = (sql, ...p) => { const r = prep(sql).get(...clean(p)); return r ? { ...r } : undefined; };
const run = (sql, ...p) => { const r = prep(sql).run(...clean(p)); return { changes: Number(r.changes), id: Number(r.lastInsertRowid) }; };
function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// ── Réglages ───────────────────────────────────────────────────────────────
const DEFAULT_SETTINGS = {
  siteName: cfg.siteName,
  village: cfg.village,
  grades: cfg.grades,
  chakraNatures: cfg.chakraNatures,
  specialties: cfg.specialties,
  paths: cfg.paths,
  secondNatureMinGrade: cfg.secondNatureMinGrade,
  evalScale: cfg.evalScale,
  courseCategories: cfg.courseCategories,
  operationKinds: cfg.operationKinds,
  xpPerPresence: cfg.xpPerPresence,
  xpBonusByNote: cfg.xpBonusByNote,
  autoAssignRule: 'equilibre',       // equilibre | manuel
  maxSpecialPerNinja: 2,
  testCorrector: 'commandement',     // commandement | chef | instructeur
  chefsDecide: true,                 // les chefs valident les candidatures de leur bataillon
  autoSendTest: true,                // le test part automatiquement à la candidature
  allowSelfRegister: true,
  maintenance: false,
  maintenanceMessage: 'Le site est en maintenance, revenez bientôt.',
  discordWebhook: '',
  reminderMinutes: 60,
  welcomeText: 'Bienvenue sur la plateforme des bataillons. Suis des cours, rejoins un bataillon et sers le village.',
};
function getSetting(key) {
  const r = get('SELECT value FROM settings WHERE key = ?', key);
  if (!r) return DEFAULT_SETTINGS[key];
  try { return JSON.parse(r.value); } catch { return r.value; }
}
function setSetting(key, value) {
  run('INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
}
function allSettings() {
  const out = { ...DEFAULT_SETTINGS };
  for (const r of all('SELECT key, value FROM settings')) { try { out[r.key] = JSON.parse(r.value); } catch { out[r.key] = r.value; } }
  return out;
}

// ── Seed ───────────────────────────────────────────────────────────────────
function seed() {
  const { DEFAULT_ROLE_PERMS } = require('./perms');
  if (!get('SELECT 1 AS x FROM role_permissions LIMIT 1')) {
    for (const [role, perms] of Object.entries(DEFAULT_ROLE_PERMS)) for (const p of perms) run('INSERT OR IGNORE INTO role_permissions(role, perm) VALUES (?, ?)', role, p);
  }
  if (!get('SELECT 1 AS x FROM clans LIMIT 1')) for (const c of cfg.defaultClans) run('INSERT INTO clans(name, gifts) VALUES (?, ?)', c.name, c.gifts);
  if (!get('SELECT 1 AS x FROM battalions LIMIT 1')) {
    for (const b of cfg.defaultBattalions) {
      run('INSERT INTO battalions(name, kind, description, color, visibility, req_chakra, conditions) VALUES (?,?,?,?,?,?,?)',
        b.name, b.kind, b.description, b.color, b.visibility || 'public', b.reqChakra || null,
        b.kind === 'special' ? 'Être repéré par un instructeur ou candidater, puis réussir le test écrit.' : 'Affectation automatique à la sortie de l\'académie.');
    }
  }
  if (!get('SELECT 1 AS x FROM badges LIMIT 1')) {
    const badges = [
      ['Premier pas', 'Première présence à un cours', '🌱', 'presences', 1],
      ['Assidu', '10 présences', '📜', 'presences', 10],
      ['Vétéran de l\'entraînement', '50 présences', '🏯', 'presences', 50],
      ['Ninja confirmé', '500 XP', '🔥', 'xp', 500],
      ['Feu de la volonté', '2 000 XP', '🍃', 'xp', 2000],
      ['Baptême du feu', 'Première opération', '⚔', 'operations', 1],
      ['Distinction du Hokage', 'Remise manuelle par le commandement', '🏅', null, null],
    ];
    for (const b of badges) run('INSERT INTO badges(name, description, icon, rule_type, rule_value) VALUES (?,?,?,?,?)', ...b);
  }
  // Cours de base
  if (!get('SELECT 1 AS x FROM courses LIMIT 1')) {
    const med = get("SELECT id FROM battalions WHERE name = 'Bataillon médical'");
    const cap = get("SELECT id FROM battalions WHERE name = 'Bataillon de capture'");
    const courses = [
      ['Fin d\'académie : examen pratique', 'Valide la sortie de l\'académie : le ninja obtient son accès et rejoint un bataillon de base.', 'academie', 1, null, null, null, 1],
      ['Premiers soins sur le terrain', 'Bandages, points vitaux, stabiliser un blessé sous la pression.', 'formation', 1, null, 'Guérisseur', med && med.id, 0],
      ['Ninjutsu médical : Shôsen', 'Initiation à la paume mystique. Contrôle fin du chakra requis.', 'formation', 1, null, 'Guérisseur', med && med.id, 0],
      ['Contrôle du chakra', 'Marche sur les arbres et sur l\'eau. Cours ouvert à tous.', 'cours', 1, null, null, null, 0],
      ['Immobilisation et capture', 'Techniques de contention, sceaux, travail en binôme.', 'formation', 1, null, 'Capture', cap && cap.id, 0],
      ['Katon : maîtrise du souffle', 'Puissance et précision des techniques de feu.', 'cours', 1, 'Katon', null, null, 0],
      ['Doton : murs et repli', 'Construire un mur de terre rapidement pour couvrir une retraite.', 'cours', 1, 'Doton', 'Fumigènes', null, 0],
      ['Taijutsu du matin', 'Séance communautaire, ouverte à tous les niveaux.', 'cours', 0, null, null, null, 0],
    ];
    for (const c of courses) run('INSERT INTO courses(title, description, category, official, chakra, specialty, unlock_battalion_id, grants_ninja) VALUES (?,?,?,?,?,?,?,?)', ...c);
    if (med) {
      const q = [
        { type: 'qcm', text: 'Un allié saigne abondamment à la cuisse. Que fais-tu en premier ?', choices: ['Je continue le combat', 'Je comprime la plaie et je le mets à couvert', 'Je lui donne une pilule du soldat'], answer: 1, points: 2 },
        { type: 'qcm', text: 'Quelle technique sert à refermer une plaie ?', choices: ['Shôsen no jutsu', 'Kage bunshin', 'Kawarimi'], answer: 0, points: 2 },
        { type: 'ouverte', text: 'Décris comment tu organiserais un poste de soins pendant une bataille.', points: 6 },
      ];
      run('INSERT INTO tests(battalion_id, title, instructions, questions, duration_min, deadline_days, pass_score) VALUES (?,?,?,?,?,?,?)',
        med.id, 'Test d\'entrée du bataillon médical', 'Réponds seul, sans aide. Les questions ouvertes sont corrigées à la main.', JSON.stringify(q), 30, 7, 50);
    }
  }
}

module.exports = { db, all, get, run, tx, getSetting, setSetting, allSettings, DEFAULT_SETTINGS, seed, DB_FILE };
