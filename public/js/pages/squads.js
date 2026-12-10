// Escouades : captures de drapeau et petites missions.
import { api, state, html, mount, can, leads, empty, avatar, toast, fail, modal, confirmBox, onSubmit, options, userPicker, on, pill } from '../lib.js';

export async function list(main) {
  const [squads, bats] = await Promise.all([api('/squads'), api('/battalions')]);
  const canCreate = can('squad.manage') || can('event.create') || leads().length;
  mount(main, html`<section class="page">
    <header class="page-head"><div><h1>Escouades</h1><p class="muted">Petites unités pour les captures de drapeau et les missions. Rattachées à un bataillon ou mixtes.</p></div>
      ${canCreate ? html`<button class="btn primary" id="new">Créer une escouade</button>` : ''}</header>
    ${squads.length ? html`<div class="bat-grid">${squads.map((s) => html`<a class="bat-card big" href="#/escouades/${s.id}" style="--c:${s.color || 'var(--accent)'}">
      <span class="bat-kind">${s.battalion || 'Escouade mixte'}</span><h3>${s.name}</h3><p class="muted small">${s.purpose || ''}</p>
      <small>${s.members} membre(s) · Chef : ${s.leader || '—'} ${s.is_member ? '· ✔ membre' : ''}</small></a>`)}</div>` : empty('Aucune escouade.', '班')}
  </section>`);
  const n = main.querySelector('#new');
  if (n) n.onclick = () => {
    const m = modal('Nouvelle escouade', html`<form class="form" id="sf"><label class="field"><span>Nom</span><input name="name" required maxlength="80"></label>
      <label class="field"><span>Objet</span><input name="purpose" maxlength="500" placeholder="Captures de drapeau, pistage…"></label>
      <label class="field"><span>Bataillon (facultatif)</span><select name="battalion_id" data-num>${options(bats, '', { empty: '— Escouade mixte', value: (b) => b.id, label: (b) => b.name })}</select></label>
      <div class="field"><span>Chef (toi par défaut)</span>${userPicker('leader_id')}</div>
      <div class="actions"><button class="btn primary" type="submit">Créer</button></div></form>`);
    onSubmit(m.el.querySelector('#sf'), async (d) => { d.leader_id = d.leader_id ? Number(d.leader_id) : null; const r = await api('/squads', { method: 'POST', body: d }); m.close(); location.hash = `#/escouades/${r.id}`; });
  };
}

export async function detail(main, { id }) {
  const s = await api(`/squads/${id}`);
  const member = s.members.some((m) => m.id === state.me.id);
  mount(main, html`<section class="page">
    <a class="back" href="#/escouades">← Escouades</a>
    <header class="page-head"><div><p class="eyebrow">${s.battalion || 'Escouade mixte'}</p><h1>${s.name}</h1><p class="muted">${s.purpose || ''} · Chef : ${s.leader || '—'}</p></div>
      <div class="row">${s.can_edit ? html`<button class="btn primary small" id="add">Ajouter un membre</button><button class="btn danger small" id="del">Dissoudre</button>` : ''}
        ${member && !s.can_edit ? html`<button class="btn ghost small" id="leave">Quitter</button>` : ''}</div></header>
    <section class="card"><h2>Membres (${s.members.length})</h2>
      <div class="ninja-grid">${s.members.map((m) => html`<div class="ninja-card"><a href="#/ninjas/${m.id}" class="row">${avatar(m, 40)}<span><b>${m.char_name || m.display_name}</b><br><small>${m.grade || ''} · ${m.xp} XP</small></span></a>
        ${m.id === s.leader_id ? pill('Chef', 'accent') : s.can_edit ? html`<button class="icon-btn" data-rm="${m.id}">✕</button>` : ''}</div>`)}</div></section>
  </section>`);
  const reload = () => detail(main, { id });
  const $ = (q) => main.querySelector(q);
  if ($('#add')) $('#add').onclick = () => {
    const m = modal('Ajouter un membre', html`<form class="form" id="af">${userPicker()}<div class="actions"><button class="btn primary" type="submit">Ajouter</button></div></form>`);
    onSubmit(m.el.querySelector('#af'), async (d) => { if (!d.user_id) throw new Error('Choisis un ninja'); await api(`/squads/${id}/members`, { method: 'POST', body: { user_id: Number(d.user_id) } }); m.close(); reload(); });
  };
  if ($('#del')) $('#del').onclick = async () => { if (await confirmBox('Dissoudre cette escouade ?', { danger: true })) { await api(`/squads/${id}`, { method: 'DELETE' }).catch(fail); location.hash = '#/escouades'; } };
  if ($('#leave')) $('#leave').onclick = async () => { await api(`/squads/${id}/members/${state.me.id}`, { method: 'DELETE' }).catch(fail); location.hash = '#/escouades'; };
  on(main, 'click', '[data-rm]', async (e, b) => { await api(`/squads/${id}/members/${b.dataset.rm}`, { method: 'DELETE' }).catch(fail); toast('Retiré'); reload(); });
}
