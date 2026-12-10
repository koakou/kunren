// Tâches périodiques : rappels avant les cours, nettoyage des sessions, sauvegarde quotidienne.
const fs = require('fs');
const path = require('path');
const { all, run, db, DB_FILE, getSetting } = require('./db');
const { notify, discord } = require('./core');

function reminders() {
  const minutes = Number(getSetting('reminderMinutes')) || 60;
  const now = new Date();
  const limit = new Date(now.getTime() + minutes * 60000).toISOString();
  const events = all("SELECT * FROM events WHERE status = 'prevu' AND reminded = 0 AND starts_at > ? AND starts_at <= ?", now.toISOString(), limit);
  for (const e of events) {
    const users = all("SELECT user_id FROM registrations WHERE event_id = ? AND status = 'inscrit'", e.id).map((r) => r.user_id);
    notify(users, `Rappel : ${e.title}`, `Commence à ${new Date(e.starts_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: process.env.TZ_DISPLAY || 'Europe/Paris' })}${e.location ? ' – ' + e.location : ''}`, `#/evenements/${e.id}`);
    discord(null, { title: `⏰ Rappel : ${e.title}`, description: `Dans moins de ${minutes} min${e.location ? ' – ' + e.location : ''}. ${users.length} inscrit(s).` });
    run('UPDATE events SET reminded = 1 WHERE id = ?', e.id);
  }
}
function backup() {
  if (DB_FILE === ':memory:') return null;
  const dir = process.env.BACKUP_DIR || path.join(path.dirname(DB_FILE), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `kunren-${new Date().toISOString().slice(0, 10)}.db`);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.db')).sort();
  for (const f of files.slice(0, Math.max(0, files.length - 14))) fs.unlinkSync(path.join(dir, f));
  return file;
}
exports.backup = backup;
exports.reminders = reminders;
exports.start = function start() {
  if (process.env.NODE_ENV === 'test') return;
  setInterval(() => { try { reminders(); } catch (e) { console.error('rappels', e); } }, 60000).unref();
  setInterval(() => { run('DELETE FROM sessions WHERE expires_at < ?', Date.now()); }, 3600000).unref();
  let last = '';
  setInterval(() => {
    const day = new Date().toISOString().slice(0, 10);
    if (day !== last) { last = day; try { backup(); } catch (e) { console.error('sauvegarde', e); } }
  }, 3600000).unref();
};
