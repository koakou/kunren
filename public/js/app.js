// Point d'entrée : chargement de la session, menu selon les droits, routeur.
import { api, state, html, raw, mount, can, isNinja, leads, avatar, toast, loading, esc } from './lib.js';
import * as home from './pages/home.js';
import * as auth from './pages/auth.js';
import * as courses from './pages/courses.js';
import * as calendar from './pages/calendar.js';
import * as battalions from './pages/battalions.js';
import * as profile from './pages/profile.js';
import * as recruitment from './pages/recruitment.js';
import * as operations from './pages/operations.js';
import * as squads from './pages/squads.js';
import * as admin from './pages/admin.js';
import * as misc from './pages/misc.js';

const ROUTES = [
  ['', home.render],
  ['connexion', auth.login],
  ['inscription', auth.register],
  ['cours', courses.catalog],
  ['cours/:id', courses.course],
  ['evenements/:id', courses.event],
  ['studio', courses.studio],
  ['calendrier', calendar.render],
  ['bataillons', battalions.list],
  ['bataillons/:id', battalions.detail],
  ['fiche', profile.me],
  ['ninjas', profile.directory],
  ['ninjas/:id', profile.view],
  ['candidatures', recruitment.mine],
  ['candidatures/:id', recruitment.dossier],
  ['reperage', recruitment.scouting],
  ['recrutement', recruitment.manage],
  ['tests', recruitment.tests],
  ['operations', operations.list],
  ['operations/:id', operations.detail],
  ['escouades', squads.list],
  ['escouades/:id', squads.detail],
  ['classement', misc.leaderboard],
  ['notifications', misc.notifications],
  ['annonces', misc.announcements],
  ['admin', admin.render],
  ['admin/:tab', admin.render],
];

function match(path) {
  const parts = path.split('/').filter(Boolean);
  for (const [pattern, fn] of ROUTES) {
    const p = pattern.split('/').filter(Boolean);
    if (p.length !== parts.length) continue;
    const params = {};
    if (p.every((seg, i) => (seg.startsWith(':') ? ((params[seg.slice(1)] = decodeURIComponent(parts[i])), true) : seg === parts[i]))) return { fn, params };
  }
  return null;
}

// ── Menu selon les droits ────────────────────────────────────────────────
function navGroups() {
  const me = state.me;
  const g = [];
  g.push({ title: null, items: [
    { href: '#/', icon: '⛩', label: 'Accueil', key: '' },
    { href: '#/cours', icon: '巻', label: 'Cours', key: 'cours' },
    { href: '#/calendrier', icon: '暦', label: 'Calendrier', key: 'calendrier' },
    { href: '#/bataillons', icon: '旗', label: 'Bataillons', key: 'bataillons' },
    { href: '#/classement', icon: '番', label: 'Classement', key: 'classement' },
  ] });
  if (me) {
    const mine = [{ href: '#/fiche', icon: '忍', label: 'Ma fiche', key: 'fiche' }];
    if (isNinja()) {
      mine.push({ href: '#/candidatures', icon: '志', label: 'Candidatures', key: 'candidatures' });
      mine.push({ href: '#/operations', icon: '戦', label: 'Opérations', key: 'operations' });
      mine.push({ href: '#/escouades', icon: '班', label: 'Escouades', key: 'escouades' });
      mine.push({ href: '#/ninjas', icon: '名', label: 'Annuaire', key: 'ninjas' });
    }
    g.push({ title: 'Mon espace', items: mine });
    const staff = [];
    if (can('event.create') || leads().length || can('attendance.manage')) staff.push({ href: '#/studio', icon: '師', label: 'Studio instructeur', key: 'studio' });
    if (can('scouting.write') || can('scouting.review')) staff.push({ href: '#/reperage', icon: '眼', label: 'Parchemin de repérage', key: 'reperage' });
    if (can('application.decide') || can('test.grade') || leads().length || me.roles.includes('instructeur')) staff.push({ href: '#/recrutement', icon: '判', label: 'Recrutement', key: 'recrutement' });
    if (can('test.manage') || leads().length) staff.push({ href: '#/tests', icon: '試', label: 'Tests écrits', key: 'tests' });
    if (staff.length) g.push({ title: 'Encadrement', items: staff });
    const adm = [];
    if (can('stats.view') || can('user.manage') || can('admin.site') || can('audit.view') || can('assignment.edit') || can('battalion.admin')) adm.push({ href: '#/admin', icon: '令', label: me.roles.includes('admin') ? 'Administration' : 'Commandement', key: 'admin' });
    if (adm.length) g.push({ title: 'Direction', items: adm });
  }
  return g;
}

function layout() {
  const me = state.me; const s = state.meta.settings;
  const groups = navGroups();
  const current = location.hash.replace(/^#\/?/, '').split('/')[0];
  const bottom = [groups[0].items[0], groups[0].items[1], groups[0].items[3], me ? { href: '#/fiche', icon: '忍', label: 'Ma fiche', key: 'fiche' } : { href: '#/connexion', icon: '入', label: 'Connexion', key: 'connexion' }];
  return html`
  <a class="skip" href="#main">Aller au contenu</a>
  <header class="topbar">
    <button class="icon-btn menu-btn" id="menu-btn" aria-label="Menu">☰</button>
    <a class="brand" href="#/"><span class="seal">訓</span><span><b>${s.siteName.toUpperCase()}</b><small>Les bataillons de ${s.village}</small></span></a>
    <div class="top-actions">
      <button class="icon-btn" id="theme-btn" aria-label="Changer de thème" title="Clair / sombre">☾</button>
      ${me ? html`
        <a class="icon-btn bell" href="#/notifications" aria-label="Notifications">🔔${me.unread ? html`<span class="dot">${me.unread > 99 ? '99+' : me.unread}</span>` : ''}</a>
        <a class="me-chip" href="#/fiche">${avatar(me, 30)}<span>${me.char_name || me.display_name}<small>${me.grade || (isNinja() ? 'Ninja' : 'Visiteur')}</small></span></a>`
    : html`<a class="btn primary small" href="#/connexion">Se connecter</a>`}
    </div>
  </header>
  <aside class="sidebar" id="sidebar">
    ${groups.map((gr) => html`<nav class="nav-group">${gr.title ? html`<h3>${gr.title}</h3>` : ''}
      ${gr.items.map((i) => html`<a href="${i.href}" class="${i.key === current ? 'on' : ''}"><span class="ico">${i.icon}</span>${i.label}</a>`)}</nav>`)}
    ${me ? html`<button class="nav-logout" id="logout-btn">Se déconnecter</button>` : ''}
    <p class="side-foot">${s.siteName} · ${s.village}</p>
  </aside>
  ${s.maintenance ? html`<div class="maint-banner">Mode maintenance actif : ${s.maintenanceMessage}</div>` : ''}
  <main id="main" tabindex="-1"></main>
  <nav class="bottom-nav" aria-label="Navigation">
    ${bottom.map((i) => html`<a href="${i.href}" class="${i.key === current ? 'on' : ''}"><span>${i.icon}</span>${i.label}</a>`)}
  </nav>`;
}

async function loadMeta() {
  const meta = await api('/meta');
  state.meta = meta; state.me = meta.me;
  document.title = meta.settings.siteName;
}
export async function refreshMe() { await loadMeta(); renderShell(); }

function renderShell() {
  const app = document.getElementById('app');
  const oldMain = document.getElementById('main');
  mount(app, layout());
  // On garde la page en cours (et ses écouteurs) : seul le cadre (menu, profil) est redessiné.
  if (oldMain) app.querySelector('#main').replaceWith(oldMain);
  app.querySelector('#menu-btn').onclick = () => document.body.classList.toggle('nav-open');
  app.querySelector('#theme-btn').onclick = () => {
    const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = t; localStorage.setItem('kunren-theme', t);
  };
  const lo = app.querySelector('#logout-btn');
  if (lo) lo.onclick = async () => { await api('/auth/logout', { method: 'POST' }); state.me = null; location.hash = '#/'; await refreshMe(); route(); toast('À bientôt.'); };
}

let renderId = 0;
export async function route() {
  const id = ++renderId;
  document.body.classList.remove('nav-open');
  const path = location.hash.replace(/^#\/?/, '').split('?')[0];
  const query = Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] || ''));
  const current = path.split('/')[0];
  document.querySelectorAll('.sidebar a, .bottom-nav a').forEach((a) => {
    const k = a.getAttribute('href').replace(/^#\/?/, '').split('/')[0];
    a.classList.toggle('on', k === current);
  });
  const main = document.getElementById('main');
  const m = match(path);
  if (!m) { mount(main, html`<section class="page"><h1>Page introuvable</h1><p><a href="#/">Retour à l'accueil</a></p></section>`); return; }
  mount(main, loading());
  try {
    await m.fn(main, { ...m.params, query, isCurrent: () => id === renderId });
  } catch (e) {
    if (id !== renderId) return;
    if (e.status === 401) { mount(main, html`<section class="page narrow"><div class="card center"><h1>Connexion requise</h1><p>Connecte-toi pour accéder à cette page.</p><a class="btn primary" href="#/connexion?next=${encodeURIComponent(location.hash)}">Se connecter</a></div></section>`); return; }
    if (e.data && e.data.maintenance) { mount(main, html`<section class="page narrow"><div class="card center"><h1>Maintenance</h1><p>${e.message}</p></div></section>`); return; }
    mount(main, html`<section class="page narrow"><div class="card center"><h1>Oups</h1><p>${e.message}</p><a href="#/">Retour à l'accueil</a></div></section>`);
  }
  if (id === renderId) { main.focus({ preventScroll: true }); window.scrollTo(0, 0); }
}

async function pollUnread() {
  if (!state.me || document.hidden) return;
  try {
    const n = (await api('/notifications')).filter((x) => !x.read_at).length;
    if (n !== state.me.unread) {
      state.me.unread = n;
      const bell = document.querySelector('.bell');
      if (bell) bell.innerHTML = '🔔' + (n ? `<span class="dot">${n > 99 ? '99+' : n}</span>` : '');
    }
  } catch { /* hors ligne */ }
}

(async function start() {
  const t = localStorage.getItem('kunren-theme');
  if (t) document.documentElement.dataset.theme = t;
  try { await loadMeta(); } catch (e) {
    document.getElementById('app').innerHTML = `<p class="boot-error">Le serveur ne répond pas (${esc(e.message)}).</p>`; return;
  }
  renderShell();
  window.addEventListener('hashchange', route);
  route();
  setInterval(pollUnread, 60000);
}());

export { raw };
