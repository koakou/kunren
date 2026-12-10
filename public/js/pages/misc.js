// Classement, notifications, annonces.
import { api, state, html, mount, can, avatar, empty, ago, nl2br, toast, fail, on, tabs } from '../lib.js';
import { announceForm } from './battalions.js';

export async function leaderboard(main, { query }) {
  const d = await api('/leaderboard');
  const v = query.vue || 'ninjas';
  const medal = (i) => ['🥇', '🥈', '🥉'][i] || `${i + 1}`;
  mount(main, html`<section class="page">
    <header class="page-head"><div><h1>Classement</h1><p class="muted">L'XP se gagne en participant aux cours (bonus selon la note), aux opérations, et par les distinctions.</p></div></header>
    ${tabs([{ key: 'ninjas', label: 'Ninjas', href: '#/classement' }, { key: 'bataillons', label: 'Bataillons', href: '#/classement?vue=bataillons' }, { key: 'escouades', label: 'Escouades', href: '#/classement?vue=escouades' }], v)}
    ${v === 'ninjas' ? html`<ol class="leader">${d.ninjas.map((n, i) => html`<li class="${i < 3 ? 'top' : ''}"><span class="rank-n">${medal(i)}</span>${avatar(n, 36)}
      <a href="#/ninjas/${n.id}"><b>${n.char_name || n.display_name}</b><small>${n.grade || ''}</small></a><span class="muted small">${n.presences} présences · ${n.badges} 🎖</span><b class="xp">${n.xp} XP</b></li>`)}</ol>` : ''}
    ${v === 'bataillons' ? html`<ol class="leader">${d.battalions.map((b, i) => html`<li><span class="rank-n">${medal(i)}</span><span class="dot-c" style="--c:${b.color}"></span><a href="#/bataillons/${b.id}"><b>${b.name}</b><small>${b.members} membres</small></a><span class="muted small">${b.members ? Math.round(b.xp / b.members) : 0} XP/membre</span><b class="xp">${b.xp} XP</b></li>`)}</ol>` : ''}
    ${v === 'escouades' ? (d.squads.length ? html`<ol class="leader">${d.squads.map((s, i) => html`<li><span class="rank-n">${medal(i)}</span><a href="#/escouades/${s.id}"><b>${s.name}</b><small>${s.members} membres</small></a><b class="xp">${s.xp} XP</b></li>`)}</ol>` : empty('Aucune escouade.')) : ''}
  </section>`);
}

export async function notifications(main) {
  if (!state.me) { const e = new Error('Connexion requise'); e.status = 401; throw e; }
  const list = await api('/notifications');
  mount(main, html`<section class="page narrow">
    <header class="page-head"><h1>Notifications</h1>${list.some((n) => !n.read_at) ? html`<button class="btn ghost small" id="all">Tout marquer comme lu</button>` : ''}</header>
    ${list.length ? html`<ul class="notif-list">${list.map((n) => html`<li class="${n.read_at ? '' : 'unread'}"><a href="${n.link || '#/'}" data-id="${n.id}"><b>${n.title}</b>${n.body ? html`<span>${n.body}</span>` : ''}<small>${ago(n.created_at)}</small></a></li>`)}</ul>` : empty('Aucune notification.', '🔔')}
  </section>`);
  const all = main.querySelector('#all');
  if (all) all.onclick = async () => { await api('/notifications/read', { method: 'POST', body: {} }).catch(fail); state.me.unread = 0; document.querySelector('.bell .dot')?.remove(); notifications(main); };
  on(main, 'click', 'a[data-id]', (e, a) => { api('/notifications/read', { method: 'POST', body: { id: Number(a.dataset.id) } }).catch(() => {}); });
}

export async function announcements(main) {
  const list = await api('/announcements');
  mount(main, html`<section class="page narrow">
    <header class="page-head"><h1>Annonces</h1>${can('announcement.general') ? html`<button class="btn primary" id="new">Annonce générale</button>` : ''}</header>
    ${list.length ? list.map((a) => html`<article class="card announce ${a.pinned ? 'pinned' : ''}"><h2>${a.pinned ? '📌 ' : ''}${a.title}</h2>
      <p class="muted small">${a.battalion || 'Annonce générale'} · ${a.author || ''} · ${ago(a.created_at)}${!a.battalion_id && can('announcement.general') ? html` · <button class="link" data-del="${a.id}">supprimer</button>` : ''}</p>${a.body ? html`<p>${nl2br(a.body)}</p>` : ''}</article>`) : empty('Aucune annonce.')}
  </section>`);
  const n = main.querySelector('#new');
  if (n) n.onclick = () => announceForm(null, () => announcements(main));
  on(main, 'click', '[data-del]', async (e, b) => { await api(`/announcements/${b.dataset.del}`, { method: 'DELETE' }).catch(fail); toast('Annonce supprimée'); announcements(main); });
}
