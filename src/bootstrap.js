// Crée le premier compte administrateur à partir du .env (ADMIN_USERNAME / ADMIN_PASSWORD).
const { get, run } = require('./db');
const { hashPassword, audit } = require('./core');
exports.ensureAdmin = function ensureAdmin() {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) return;
  let u = get('SELECT id FROM users WHERE username = ?', username);
  if (!u) {
    const r = run('INSERT INTO users(username, password_hash, display_name, char_name) VALUES (?,?,?,?)', username, hashPassword(password), username, username);
    u = { id: r.id };
    audit(null, 'création admin', username);
  }
  for (const role of ['admin', 'ninja']) run('INSERT OR IGNORE INTO user_roles(user_id, role) VALUES (?, ?)', u.id, role);
  // Les identifiants Discord listés dans ADMIN_DISCORD_IDS deviennent admin à leur connexion (voir auth.js).
};
