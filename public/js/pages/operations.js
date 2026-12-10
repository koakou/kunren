// Opérations : guerre, capture, missions. Mobilisation en un clic, rotations, présences, compte rendu.
import {
  api, state, html, raw, mount, can, fmtDateTime, toLocalInput, status, pill, empty, nl2br, avatar, toast, fail, modal, confirmBox,
  onSubmit, options, checks, userPicker, on, STATUS_LABEL, opKinds, opKind, opLabel,
} from '../lib.js';


export async function list(main) {
  const ops = await api('/operations');
  const manage = can('operation.manage');
  const active = ops.filter((o) => ['planifiee', 'en_cours'].includes(o.status));
  const past = ops.filter((o) => !['planifiee', 'en_cours'].includes(o.status));
  const row = (o) => html`<a class="op-card op-${o.kind} st-${o.status}" href="#/operations/${o.id}">
    <div class="row between"><span class="pill">${opLabel(o.kind)}</span>${status(o.status)}</div>
    <h3>${o.name}</h3><p class="muted small">${fmtDateTime(o.starts_at)}${o.location ? ' · ' + o.location : ''}</p>
    ${opKind(o.kind).target && o.target_name ? html`<p class="small">Cible : <b>${o.target_name}</b> ${o.target_status ? status(o.target_status) : ''}</p>` : ''}
    <div class="tags">${o.battalions.map((b) => html`<span class="bat-tag" style="--c:${b.color}">${b.name}</span>`)}</div>
    <p class="small">${o.counts.total || 0} mobilisé(s) · ✔ ${o.counts.present || 0} · ✕ ${o.counts.absent || 0} · ? ${o.counts.pending || 0}${o.my_response ? html` · moi : ${status(o.my_response)}` : ''}</p></a>`;
  mount(main, html`<section class="page">
    <header class="page-head"><div><h1>Opérations</h1><p class="muted">${manage ? 'Déclare une guerre, une capture ou une mission, puis mobilise des bataillons entiers.' : 'Les opérations pour lesquelles tu es mobilisé.'}</p></div>
      ${manage ? html`<button class="btn primary" id="new">Déclarer une opération</button>` : ''}</header>
    <h2 class="section-title">En cours et à venir</h2>
    ${active.length ? html`<div class="op-grid">${active.map(row)}</div>` : empty('Aucune opération active.', '戦')}
    ${past.length ? html`<h2 class="section-title">Archives</h2><div class="op-grid">${past.map(row)}</div>` : ''}
  </section>`);
  const n = main.querySelector('#new');
  if (n) n.onclick = () => opForm(null);
}

async function opForm(o, done) {
  const rot = o ? [] : await api('/rotation');
  const m = modal(o ? 'Modifier l\'opération' : 'Déclarer une opération', html`<form class="form" id="of">
    <div class="grid-2">
      <label class="field"><span>Type</span><select name="kind" id="of-kind">${options(opKinds().map((k) => k.key), o ? o.kind : (opKinds()[0] || {}).key, { label: opLabel })}</select></label>
      <label class="field"><span>Nom</span><input name="name" required maxlength="120" value="${o ? o.name : ''}"></label>
      <label class="field"><span>Date et heure</span><input type="datetime-local" name="starts_at" value="${toLocalInput(o ? o.starts_at : Date.now() + 864e5)}"></label>
      <label class="field"><span>Lieu</span><input name="location" maxlength="120" value="${o ? o.location || '' : ''}"></label>
    </div>
    <label class="field"><span>Objectifs</span><textarea name="objectives" rows="3">${o ? o.objectives || '' : ''}</textarea></label>
    <label class="field cap-only" ${opKind(o ? o.kind : (opKinds()[0] || {}).key).target ? '' : raw('style="display:none"')}><span>Cible à suivre</span><input name="target_name" maxlength="120" value="${o ? o.target_name || '' : ''}"></label>
    ${!o ? html`<fieldset class="field"><legend>Bataillons à mobiliser maintenant (triés du moins engagé au plus engagé)</legend>
      ${checks('battalion_ids', rot, [], { value: (b) => b.id, label: (b) => `${b.name} · ${b.members} membres · ${b.engagements} engagement(s)${b.active_ops ? ' · déjà engagé' : ''}` })}</fieldset>` : ''}
    <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn ${o ? 'primary' : 'danger'}" type="submit">${o ? 'Enregistrer' : 'Déclarer et mobiliser'}</button></div></form>`, { wide: true });
  const kindSel = m.el.querySelector('#of-kind'); const cap = m.el.querySelector('.cap-only');
  kindSel.addEventListener('change', () => { cap.style.display = opKind(kindSel.value).target ? '' : 'none'; });
  onSubmit(m.el.querySelector('#of'), async (d) => {
    if (d.battalion_ids) d.battalion_ids = d.battalion_ids.map(Number);
    if (o) { await api(`/operations/${o.id}`, { method: 'PATCH', body: d }); m.close(); toast('Opération mise à jour'); done && done(); return; }
    const r = await api('/operations', { method: 'POST', body: d });
    m.close(); toast(r.mobilized ? `${r.mobilized} ninja(s) mobilisé(s) et prévenu(s)` : 'Opération déclarée'); location.hash = `#/operations/${r.id}`;
  });
}

export async function detail(main, { id }) {
  const o = await api(`/operations/${id}`);
  const manage = o.can_manage;
  const c = { present: 0, absent: 0, en_attente: 0 };
  for (const m of o.members) c[m.response]++;
  const engaged = new Set(o.battalions.map((b) => b.id));
  const suggestion = manage ? o.rotation.filter((b) => !engaged.has(b.id) && b.members > 0).slice(0, 4) : [];
  const open = ['planifiee', 'en_cours'].includes(o.status);
  mount(main, html`<section class="page">
    <a class="back" href="#/operations">← Opérations</a>
    <header class="page-head op-head op-${o.kind}"><div><p class="eyebrow">${opLabel(o.kind)} · déclarée par ${o.author || '—'}</p><h1>${o.name}</h1>
      <p class="muted">${fmtDateTime(o.starts_at)}${o.location ? ' · ' + o.location : ''}</p><div class="row">${status(o.status)}${opKind(o.kind).target && o.target_status ? status(o.target_status) : ''}</div></div>
      <div class="row wrap">
        ${o.my && open ? html`<button class="btn ${o.my.response === 'present' ? 'primary' : 'ghost'}" data-respond="present">Je serai présent</button><button class="btn ${o.my.response === 'absent' ? 'danger' : 'ghost'}" data-respond="absent">Absent</button>` : ''}
        ${manage ? html`<button class="btn ghost small" id="edit">Modifier</button>
          ${o.status === 'planifiee' ? html`<button class="btn primary small" data-status="en_cours">Lancer</button>` : ''}
          ${open ? html`<button class="btn small" data-status="terminee">Terminer</button><button class="btn danger small" data-status="annulee">Annuler</button>` : ''}` : ''}
      </div></header>
    <div class="stats-row"><div class="stat"><b>${o.members.length}</b><small>mobilisés</small></div><div class="stat ok"><b>${c.present}</b><small>présents</small></div>
      <div class="stat bad"><b>${c.absent}</b><small>absents</small></div><div class="stat"><b>${c.en_attente}</b><small>sans réponse</small></div></div>
    <div class="grid-2">
      <section class="card"><h2>Objectifs</h2><p>${nl2br(o.objectives || '—')}</p>
        ${opKind(o.kind).target ? html`<h3>Cible</h3><p><b>${o.target_name || '—'}</b></p>${manage ? html`<div class="row wrap">${['en_fuite', 'localisee', 'capturee', 'ramenee', 'perdue'].map((s) => html`<button class="btn small ${o.target_status === s ? 'primary' : 'ghost'}" data-target="${s}">${STATUS_LABEL[s]}</button>`)}</div>` : ''}` : ''}
      </section>
      <section class="card"><header class="card-head"><h2>Bataillons engagés</h2></header>
        ${o.battalions.length ? html`<ul class="list">${o.battalions.map((b) => html`<li><a href="#/bataillons/${b.id}" class="bat-tag" style="--c:${b.color}">${b.name}</a>${manage && open ? html`<button class="icon-btn" title="Démobiliser" data-unmob="${b.id}">✕</button>` : ''}</li>`)}</ul>` : empty('Aucun bataillon mobilisé.')}
        ${manage && open ? html`<h3>Rotation suggérée</h3><p class="muted small">Les bataillons les moins sollicités en premier.</p>
          <div class="stack">${suggestion.map((b) => html`<div class="row between"><span class="bat-tag" style="--c:${b.color}">${b.name}</span><small class="muted">${b.members} membres · ${b.engagements} engagement(s)</small><button class="btn small danger" data-mob="${b.id}">Mobiliser</button></div>`)}</div>
          <div class="row mt"><button class="btn small ghost" id="mob-more">Choisir d'autres bataillons</button><button class="btn small ghost" id="add-one">Ajouter un renfort</button></div>` : ''}
      </section>
    </div>
    <section class="card mt-l"><h2>Effectif</h2>
      ${o.members.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Ninja</th><th>Via</th><th>Clan / dons</th><th>Réponse</th><th>Rôle</th><th>Moyens</th><th>Distinction</th>${manage ? html`<th></th>` : ''}</tr></thead>
      <tbody>${o.members.map((m) => html`<tr data-uid="${m.user_id}"><td>${avatar(m, 24)} <a href="#/ninjas/${m.user_id}">${m.char_name || m.display_name}</a> <small class="muted">${m.grade || ''}</small></td>
        <td class="small">${m.via || 'renfort'}</td><td class="small">${m.clan || ''}${m.gifts ? ' · ' + m.gifts : m.clan_gifts ? ' · ' + m.clan_gifts : ''}</td>
        <td>${manage ? html`<select data-f="response">${options(['en_attente', 'present', 'absent'], m.response, { label: (s) => STATUS_LABEL[s] })}</select>` : status(m.response)}</td>
        <td>${manage ? html`<input data-f="role" value="${m.role || ''}" placeholder="ex : Barrière">` : m.role || ''}</td>
        <td>${manage ? html`<input data-f="means" value="${m.means || ''}" placeholder="Techniques, dons…">` : m.means || ''}</td>
        <td>${manage ? html`<input data-f="distinction" value="${m.distinction || ''}" placeholder="—">` : m.distinction ? '🏅 ' + m.distinction : ''}</td>
        ${manage ? html`<td><button class="icon-btn" data-rm="${m.user_id}" title="Retirer">✕</button></td>` : ''}</tr>`)}</tbody></table></div>` : empty('Personne n\'est mobilisé.')}
    </section>
    <section class="card mt-l"><h2>Compte rendu</h2>
      ${manage ? html`<form class="form" id="rf"><label class="field"><span>Déroulé et résultat</span><textarea name="report" rows="5">${o.report || ''}</textarea></label>
        <label class="field"><span>Pertes et blessés</span><textarea name="losses" rows="2">${o.losses || ''}</textarea></label><div class="actions"><button class="btn primary" type="submit">Enregistrer</button></div></form>`
    : html`${o.report ? html`<p>${nl2br(o.report)}</p>` : html`<p class="muted">Pas encore de compte rendu.</p>`}${o.losses ? html`<h3>Pertes</h3><p>${nl2br(o.losses)}</p>` : ''}`}
    </section>
  </section>`);
  const reload = () => detail(main, { id });
  on(main, 'click', '[data-respond]', async (e, b) => { await api(`/operations/${id}/respond`, { method: 'POST', body: { response: b.dataset.respond } }).catch(fail); toast('Réponse enregistrée'); reload(); });
  if (!manage) return;
  main.querySelector('#edit').onclick = () => opForm(o, reload);
  on(main, 'click', '[data-status]', async (e, b) => {
    const labels = { en_cours: 'Lancer l\'opération ?', terminee: 'Terminer l\'opération ? Les présents gagnent de l\'XP.', annulee: 'Annuler l\'opération ?' };
    if (await confirmBox(labels[b.dataset.status], { danger: b.dataset.status === 'annulee' })) { await api(`/operations/${id}`, { method: 'PATCH', body: { status: b.dataset.status } }).catch(fail); reload(); }
  });
  on(main, 'click', '[data-target]', async (e, b) => { await api(`/operations/${id}`, { method: 'PATCH', body: { target_status: b.dataset.target } }).catch(fail); reload(); });
  on(main, 'click', '[data-mob]', async (e, b) => {
    if (!(await confirmBox('Mobiliser tout ce bataillon ? Chaque membre est prévenu immédiatement.', { danger: true, ok: 'Mobiliser' }))) return;
    const r = await api(`/operations/${id}/mobilize`, { method: 'POST', body: { battalion_ids: [Number(b.dataset.mob)] } }).catch(fail);
    if (r) { toast(`${r.added} ninja(s) mobilisé(s)`); reload(); }
  });
  on(main, 'click', '[data-unmob]', async (e, b) => { if (await confirmBox('Démobiliser ce bataillon ? Les membres qui n\'ont pas répondu sont retirés.')) { await api(`/operations/${id}/battalions/${b.dataset.unmob}`, { method: 'DELETE' }).catch(fail); reload(); } });
  on(main, 'click', '[data-rm]', async (e, b) => { await api(`/operations/${id}/members/${b.dataset.rm}`, { method: 'DELETE' }).catch(fail); reload(); });
  on(main, 'change', 'tr[data-uid] [data-f]', async (e, el) => {
    try { await api(`/operations/${id}/members/${el.closest('tr').dataset.uid}`, { method: 'PUT', body: { [el.dataset.f]: el.value } }); toast('Enregistré'); } catch (err) { fail(err); }
  });
  const more = main.querySelector('#mob-more');
  if (more) more.onclick = () => {
    const m = modal('Mobiliser des bataillons', html`<form class="form" id="mf">${checks('ids', o.rotation.filter((b) => !engaged.has(b.id)), [], { value: (b) => b.id, label: (b) => `${b.name} · ${b.members} membres · ${b.engagements} engagement(s)` })}
      <div class="actions"><button class="btn danger" type="submit">Mobiliser</button></div></form>`);
    onSubmit(m.el.querySelector('#mf'), async (d) => { const r = await api(`/operations/${id}/mobilize`, { method: 'POST', body: { battalion_ids: (d.ids || []).map(Number) } }); m.close(); toast(`${r.added} ninja(s) mobilisé(s)`); reload(); });
  };
  const add = main.querySelector('#add-one');
  if (add) add.onclick = () => {
    const m = modal('Ajouter un renfort', html`<form class="form" id="af">${userPicker()}<label class="field"><span>Rôle</span><input name="role" maxlength="120"></label>
      <label class="field"><span>Moyens (techniques, dons héréditaires)</span><input name="means" maxlength="500"></label><div class="actions"><button class="btn primary" type="submit">Ajouter</button></div></form>`);
    onSubmit(m.el.querySelector('#af'), async (d) => { if (!d.user_id) throw new Error('Choisis un ninja'); await api(`/operations/${id}/members`, { method: 'POST', body: { ...d, user_id: Number(d.user_id) } }); m.close(); reload(); });
  };
  const rf = main.querySelector('#rf');
  if (rf) onSubmit(rf, async (d) => { await api(`/operations/${id}`, { method: 'PATCH', body: d }); toast('Compte rendu enregistré'); });
}
export { state, pill };
