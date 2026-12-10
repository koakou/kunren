// Notifications du site et annonces (générales ou par bataillon).
const router = require('express').Router();
const { all, get, run } = require('../db');
const core = require('../core');
const { h, needAuth, str, int, HttpError } = require('../http');

router.get('/notifications', needAuth, h((req, res) => {
  res.json(all('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 100', req.user.id));
}));
router.post('/notifications/read', needAuth, h((req, res) => {
  if (req.body.id) run("UPDATE notifications SET read_at = datetime('now') WHERE id = ? AND user_id = ?", Number(req.body.id), req.user.id);
  else run("UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL", req.user.id);
  res.json({ ok: true });
}));

router.get('/announcements', h((req, res) => {
  const uid = req.user ? req.user.id : 0;
  res.json(all(`SELECT a.*, b.name AS battalion, b.color, u.char_name AS author FROM announcements a LEFT JOIN battalions b ON b.id = a.battalion_id
                LEFT JOIN users u ON u.id = a.author_id
                WHERE a.battalion_id IS NULL OR a.battalion_id IN (SELECT battalion_id FROM assignments WHERE user_id = ? AND end_at IS NULL)
                ORDER BY a.pinned DESC, a.created_at DESC LIMIT 50`, uid));
}));
router.post('/announcements', needAuth, h((req, res) => {
  const bid = int(req.body.battalion_id, { min: 1 });
  if (bid ? !core.canManageBattalion(req.user, bid) : !core.can(req.user, 'announcement.general')) throw new HttpError(403, 'Droits insuffisants');
  const title = str(req.body.title, { max: 140, required: true, name: 'Titre' });
  const body = str(req.body.body, { max: 5000 });
  const r = run('INSERT INTO announcements(battalion_id, title, body, pinned, author_id) VALUES (?,?,?,?,?)', bid, title, body, req.body.pinned ? 1 : 0, req.user.id);
  const b = bid ? get('SELECT name FROM battalions WHERE id = ?', bid) : null;
  if (req.body.notify !== false) {
    const users = bid ? core.battalionMembers(bid) : all("SELECT id FROM users WHERE status = 'actif' AND EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = users.id)").map((u) => u.id);
    core.notify(users.filter((u) => u !== req.user.id), `📣 ${b ? b.name + ' : ' : ''}${title}`, body ? body.slice(0, 200) : null, bid ? `#/bataillons/${bid}` : '#/');
  }
  if (req.body.discord) core.discord(null, { title: `📣 ${title}`, description: body || '', footer: { text: b ? b.name : 'Annonce générale' } });
  core.audit(req.user, 'annonce', title, b ? b.name : 'générale');
  res.status(201).json({ id: r.id });
}));
router.delete('/announcements/:id', needAuth, h((req, res) => {
  const a = get('SELECT * FROM announcements WHERE id = ?', Number(req.params.id));
  if (!a) throw new HttpError(404, 'Annonce introuvable');
  if (a.battalion_id ? !core.canManageBattalion(req.user, a.battalion_id) : !core.can(req.user, 'announcement.general')) throw new HttpError(403, 'Droits insuffisants');
  run('DELETE FROM announcements WHERE id = ?', a.id);
  res.json({ ok: true });
}));
module.exports = router;
