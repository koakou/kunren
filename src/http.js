// Petits outils HTTP : gestion d'erreurs, garde des routes, validation.
const { can, isNinja, HttpError } = require('./core');

const h = (fn) => (req, res, next) => {
  try {
    const r = fn(req, res, next);
    if (r && typeof r.then === 'function') r.catch(next);
  } catch (e) { next(e); }
};
const needAuth = (req, res, next) => (req.user ? next() : res.status(401).json({ error: 'Connexion requise' }));
const needNinja = (req, res, next) => (!req.user ? res.status(401).json({ error: 'Connexion requise' })
  : isNinja(req.user) ? next() : res.status(403).json({ error: 'Accès ninja requis' }));
const needPerm = (...perms) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Connexion requise' });
  if (perms.some((p) => can(req.user, p))) return next();
  return res.status(403).json({ error: 'Droits insuffisants' });
};
function str(v, { max = 2000, required = false, name = 'champ' } = {}) {
  if (v == null || v === '') { if (required) throw new HttpError(400, `${name} requis`); return null; }
  const s = String(v).trim();
  if (required && !s) throw new HttpError(400, `${name} requis`);
  if (s.length > max) throw new HttpError(400, `${name} trop long (${max} max)`);
  return s;
}
function int(v, { min = -1e12, max = 1e12, name = 'nombre', required = false } = {}) {
  if (v == null || v === '') { if (required) throw new HttpError(400, `${name} requis`); return null; }
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${name} invalide`);
  return n;
}
function oneOf(v, list, name = 'valeur') {
  if (!list.includes(v)) throw new HttpError(400, `${name} invalide`);
  return v;
}
function date(v, name = 'date', required = true) {
  if (!v) { if (required) throw new HttpError(400, `${name} requise`); return null; }
  const d = new Date(v);
  if (isNaN(d)) throw new HttpError(400, `${name} invalide`);
  return d.toISOString();
}
module.exports = { h, needAuth, needNinja, needPerm, str, int, oneOf, date, HttpError };
