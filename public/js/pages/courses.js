// Cours, séances, inscriptions, présences, évaluations et studio instructeur.
import {
  api, state, html, raw, mount, can, isNinja, leads, fmtDate, fmtTime, fmtDateTime, toLocalInput, status, pill, empty, nl2br,
  natures, noteChip, catLabel, courseCats, avatar, userLink, batTag, toast, fail, modal, confirmBox, onSubmit, options, checks, userPicker, on, tabs,
} from '../lib.js';


function eventCard(e) {
  const full = e.capacity && e.registered >= e.capacity;
  return html`<a class="event-card" href="#/evenements/${e.id}" style="--c:${e.battalion_color || 'var(--accent)'}">
    <div class="event-date"><b>${new Date(e.starts_at).getDate()}</b><span>${fmtDate(e.starts_at, { weekday: undefined, day: undefined, month: 'short' })}</span><small>${fmtTime(e.starts_at)}</small></div>
    <div class="event-body">
      <h3>${e.title}</h3>
      <p class="muted small">${e.kind === 'entrainement' ? 'Entraînement' : catLabel(e.category)}${e.official === 0 ? ' communautaire' : ''} · ${e.instructor || '—'}${e.location ? ' · ' + e.location : ''}</p>
      <div class="row wrap">${e.battalion ? pill(e.battalion) : ''}${e.chakra ? natures([e.chakra]) : ''}${e.specialty ? pill(e.specialty) : ''}
        ${e.my_status ? status(e.my_status) : full ? pill('Complet · liste d\'attente', 'warn') : ''}
        ${e.status !== 'prevu' ? status(e.status) : ''}</div>
    </div>
    <div class="event-cap">${e.capacity ? html`<b>${e.registered}/${e.capacity}</b><small>places</small>` : html`<b>${e.registered}</b><small>inscrits</small>`}</div>
  </a>`;
}

export async function catalog(main, { query }) {
  const tab = query.vue || 'seances';
  const [events, courses, bats] = await Promise.all([api('/events'), api('/courses'), api('/battalions')]);
  const canCreate = can('event.create') || leads().length;
  const filters = html`<div class="filters">
    <select id="f-kind"><option value="">Tout</option><option value="cours">Cours</option><option value="entrainement">Entraînements</option></select>
    <select id="f-bat"><option value="">Tous les bataillons</option>${options(bats, '', { value: (b) => b.id, label: (b) => b.name })}</select>
    <select id="f-off"><option value="">Officiels et communautaires</option><option value="1">Officiels</option><option value="0">Communautaires</option></select>
    <input id="f-q" type="search" placeholder="Rechercher…"></div>`;
  mount(main, html`<section class="page">
    <header class="page-head"><div><h1>Cours et entraînements</h1><p class="muted">Ouverts à tous : inscris-toi pour progresser et débloquer l'accès aux bataillons spécialisés.</p></div>
      ${canCreate ? html`<a class="btn primary" href="#/studio">Programmer une séance</a>` : ''}</header>
    ${tabs([{ key: 'seances', label: 'Séances à venir', href: '#/cours?vue=seances', count: events.length }, { key: 'catalogue', label: 'Catalogue', href: '#/cours?vue=catalogue', count: courses.length }], tab)}
    ${tab === 'seances' ? html`${filters}<div id="ev-list" class="event-list"></div>` : html`
      <div class="filters"><select id="f-cat"><option value="">Toutes les catégories</option>${options(courseCats().map((x) => x.key), '', { label: catLabel })}</select><label class="check"><input type="checkbox" id="f-rec"><span>Recommandés pour moi</span></label></div>
      <div class="course-grid" id="c-list"></div>`}
  </section>`);
  if (tab === 'seances') {
    const draw = () => {
      const k = main.querySelector('#f-kind').value; const b = main.querySelector('#f-bat').value; const o = main.querySelector('#f-off').value;
      const q = main.querySelector('#f-q').value.toLowerCase();
      const list = events.filter((e) => (!k || e.kind === k) && (!b || String(e.battalion_id) === b) && (o === '' || String(e.official ?? 1) === o) && (!q || e.title.toLowerCase().includes(q)));
      mount(main.querySelector('#ev-list'), list.length ? html`${list.map(eventCard)}` : empty('Aucune séance ne correspond.'));
    };
    main.querySelectorAll('.filters select, .filters input').forEach((el) => el.addEventListener('input', draw));
    draw();
  } else {
    const draw = () => {
      const rec = main.querySelector('#f-rec').checked;
      const cat = main.querySelector('#f-cat').value;
      const list = courses.filter((c) => (!rec || c.recommended) && (!cat || c.category === cat));
      mount(main.querySelector('#c-list'), list.length ? html`${list.map((c) => html`<a class="course-card ${c.recommended ? 'rec' : ''}" href="#/cours/${c.id}">
        <div class="row between"><span class="pill">${catLabel(c.category)}</span>${c.official ? pill('Officiel', 'ok') : pill('Communautaire')}</div>
        <h3>${c.title}</h3><p class="muted small clamp">${c.description || ''}</p>
        <div class="row wrap">${c.chakra ? natures([c.chakra]) : ''}${c.specialty ? pill(c.specialty) : ''}${c.unlock_battalion ? pill('→ ' + c.unlock_battalion, 'accent') : ''}${c.grants_ninja ? pill('Donne l\'accès ninja', 'accent') : ''}</div>
        <p class="small muted">${c.upcoming} séance(s) à venir · ${c.graduates} diplômé(s)${c.completed ? ' · ✔ validé' : ''}${c.recommended ? ' · ★ recommandé' : ''}</p></a>`)}` : empty('Aucun cours.'));
    };
    main.querySelector('#f-rec').addEventListener('change', draw);
    main.querySelector('#f-cat').addEventListener('change', draw);
    draw();
  }
}

export async function course(main, { id }) {
  const [courses, events] = await Promise.all([api('/courses?all=1'), api(`/events?course=${id}&past=1`)]);
  const c = courses.find((x) => String(x.id) === String(id));
  if (!c) throw new Error('Cours introuvable');
  const now = Date.now();
  const up = events.filter((e) => new Date(e.starts_at).getTime() >= now - 3600000);
  const past = events.filter((e) => new Date(e.starts_at).getTime() < now - 3600000).reverse();
  const canEdit = can('attendance.manage') || can('battalion.admin') || (state.me && c.created_by === state.me.id);
  mount(main, html`<section class="page">
    <a class="back" href="#/cours?vue=catalogue">← Catalogue</a>
    <header class="page-head"><div><p class="eyebrow">${catLabel(c.category)} · ${c.official ? 'Officiel' : 'Communautaire'}</p><h1>${c.title}</h1></div>
      <div class="row">${canEdit ? html`<button class="btn ghost" id="edit">Modifier</button><button class="btn ghost danger-text" id="del">Supprimer</button>` : ''}${can('event.create') ? html`<a class="btn primary" href="#/studio?cours=${c.id}">Programmer une séance</a>` : ''}</div></header>
    <div class="grid-2">
      <section class="card"><h2>Présentation</h2><p>${nl2br(c.description || 'Pas de description.')}</p>
        <dl class="dl">${c.chakra ? html`<dt>Nature</dt><dd>${natures([c.chakra])}</dd>` : ''}${c.specialty ? html`<dt>Spécialité</dt><dd>${c.specialty}</dd>` : ''}
        ${c.min_grade ? html`<dt>Grade minimum</dt><dd>${c.min_grade}</dd>` : ''}
        ${c.unlock_battalion ? html`<dt>Débloque</dt><dd>L'éligibilité au ${c.unlock_battalion}</dd>` : ''}${c.unlock_grade ? html`<dt>Promotion</dt><dd>${c.unlock_grade}</dd>` : ''}
        ${c.grants_ninja ? html`<dt>Accès</dt><dd>Donne l'accès ninja et une affectation automatique</dd>` : ''}
        <dt>Diplômés</dt><dd>${c.graduates}</dd></dl>
        ${c.completed ? html`<p class="ok-text">✔ Tu as validé ce cours.</p>` : ''}</section>
      <section class="card"><h2>Prochaines séances</h2>${up.length ? html`<div class="event-list compact">${up.map(eventCard)}</div>` : empty('Aucune séance programmée.')}
        ${past.length ? html`<details class="mt"><summary>Séances passées (${past.length})</summary><div class="event-list compact">${past.map(eventCard)}</div></details>` : ''}</section>
    </div></section>`);
  const ed = main.querySelector('#edit');
  if (ed) ed.onclick = () => courseForm(c, () => course(main, { id }));
  const del = main.querySelector('#del');
  if (del) del.onclick = async () => {
    if (!(await confirmBox(`Supprimer « ${c.title} » du catalogue ? Les séances à venir sont annulées et les diplômes de ce cours sont effacés. Pour simplement le cacher, utilise plutôt « Modifier » et décoche « Visible dans le catalogue ».`, { danger: true, ok: 'Supprimer' }))) return;
    if (await api(`/courses/${c.id}`, { method: 'DELETE' }).catch(fail)) { toast('Cours supprimé'); location.hash = '#/cours?vue=catalogue'; }
  };
}

async function courseForm(c, done) {
  const s = state.meta.settings;
  const bats = (await api('/battalions')).filter((b) => b.kind === 'special');
  const m = modal(c ? 'Modifier le cours' : 'Nouveau cours au catalogue', html`<form class="form" id="cf">
    <label class="field"><span>Titre</span><input name="title" required maxlength="120" value="${c ? c.title : ''}"></label>
    <label class="field"><span>Description</span><textarea name="description" rows="4">${c ? c.description || '' : ''}</textarea></label>
    <div class="grid-3">
      <label class="field"><span>Catégorie</span><select name="category">${options(courseCats().map((x) => x.key), c ? c.category : (courseCats()[0] || {}).key, { label: catLabel })}</select></label>
      <label class="field"><span>Nature liée</span><select name="chakra">${options(s.chakraNatures, c && c.chakra, { empty: '—' })}</select></label>
      <label class="field"><span>Spécialité liée</span><select name="specialty">${options(s.specialties, c && c.specialty, { empty: '—' })}</select></label>
      <label class="field"><span>Grade minimum</span><select name="min_grade">${options(s.grades, c && c.min_grade, { empty: '—' })}</select></label>
      <label class="field"><span>Débloque le bataillon</span><select name="unlock_battalion_id" data-num>${options(bats, c && c.unlock_battalion_id, { empty: '—', value: (b) => b.id, label: (b) => b.name })}</select></label>
      <label class="field"><span>Promeut au grade</span><select name="unlock_grade">${options(s.grades, c && c.unlock_grade, { empty: '—' })}</select></label>
    </div>
    ${can('event.official') ? html`<label class="check"><input type="checkbox" name="official" ${!c || c.official ? raw('checked') : ''}><span>Cours officiel (sinon communautaire)</span></label>` : html`<p class="muted small">Ton cours sera publié comme cours communautaire.</p>`}
    ${can('user.manage') ? html`<label class="check"><input type="checkbox" name="grants_ninja" ${c && c.grants_ninja ? raw('checked') : ''}><span>Valider ce cours donne l'accès ninja (fin d'académie)</span></label>` : ''}
    ${c ? html`<label class="check"><input type="checkbox" name="active" ${c.active ? raw('checked') : ''}><span>Visible dans le catalogue</span></label>` : ''}
    <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn primary" type="submit">Enregistrer</button></div></form>`, { wide: true });
  onSubmit(m.el.querySelector('#cf'), async (d) => {
    if (c) await api(`/courses/${c.id}`, { method: 'PATCH', body: d }); else await api('/courses', { method: 'POST', body: d });
    m.close(); toast('Cours enregistré'); done && done();
  });
}

// ── Détail d'une séance ──────────────────────────────────────────────────
export async function event(main, { id }) {
  const e = await api(`/events/${id}`);
  const s = state.meta.settings;
  const past = new Date(e.starts_at).getTime() < Date.now();
  const end = new Date(new Date(e.starts_at).getTime() + e.duration_min * 60000);
  let action = '';
  if (e.status === 'prevu' && end > new Date()) {
    if (!state.me) action = html`<a class="btn primary" href="#/connexion?next=${encodeURIComponent(location.hash)}">Se connecter pour s'inscrire</a>`;
    else if (e.my_status && e.my_status !== 'annule') action = html`<button class="btn ghost" id="unreg">Me désinscrire</button>`;
    else action = html`<button class="btn primary" id="reg">${e.capacity && e.registered >= e.capacity ? 'Rejoindre la liste d\'attente' : 'M\'inscrire'}</button>`;
  }
  const scale = s.evalScale;
  const parts = e.participants || [];
  const managed = e.can_manage;
  const ranked = [...parts].filter((p) => p.note).sort((a, b) => scale.indexOf(b.note) - scale.indexOf(a.note));

  mount(main, html`<section class="page">
    <a class="back" href="#/cours">← Cours</a>
    <header class="page-head"><div>
      <p class="eyebrow">${e.kind === 'entrainement' ? 'Entraînement' : catLabel(e.category)}${e.official === 0 ? ' communautaire' : ''}${e.battalion ? ' · ' + e.battalion : ''}</p>
      <h1>${e.title}</h1>
      <p class="muted">${fmtDateTime(e.starts_at)} · ${e.duration_min} min${e.location ? ' · ' + e.location : ''} · Instructeur : ${e.instructor || '—'}</p>
      <div class="row wrap">${status(e.status)}${e.my_status ? status(e.my_status) : ''}${e.course_id ? html`<a class="pill accent" href="#/cours/${e.course_id}">Fiche du cours</a>` : ''}${e.unlock_battalion ? pill('Débloque : ' + e.unlock_battalion, 'accent') : ''}</div>
    </div><div class="row">${action}</div></header>
    <div class="grid-2">
      <section class="card"><h2>Description</h2><p>${nl2br(e.description || 'Pas de description.')}</p>
        <dl class="dl"><dt>Places</dt><dd>${e.capacity ? `${e.registered} / ${e.capacity}` : `${e.registered} inscrit(s), sans limite`}${e.waiting ? ` · ${e.waiting} en attente` : ''}</dd>
        ${e.members_only ? html`<dt>Accès</dt><dd>Réservé aux membres du bataillon</dd>` : ''}
        ${e.my_registration && e.my_registration.note ? html`<dt>Ma note</dt><dd>${noteChip(e.my_registration.note)} ${e.my_registration.comment || ''}</dd>` : ''}</dl>
      </section>
      ${!managed && parts.length ? html`<section class="card"><h2>Inscrits</h2><div class="tags">${parts.map((p) => userLink(p))}</div></section>` : ''}
      ${managed ? html`<section class="card"><h2>Gestion</h2><div class="row wrap">
        <button class="btn ghost small" id="edit">Modifier</button>
        <button class="btn ghost small" id="add">Ajouter un participant</button>
        ${e.status === 'prevu' && past ? html`<button class="btn small" id="close">Clôturer la séance</button>` : ''}
        ${e.status === 'prevu' ? html`<button class="btn danger small" id="cancel">Annuler</button>` : ''}
        ${e.course_id ? html`<button class="btn primary small" id="validate">Valider les présents</button>` : ''}
      </div><p class="muted small mt">Pointe la présence, note de ${scale[0]} à ${scale[scale.length - 1]}, puis valide le cours pour les présents. L'XP est attribuée automatiquement.</p></section>` : ''}
    </div>
    ${managed ? html`<section class="card mt-l">
      <header class="card-head"><h2>Participants (${parts.filter((p) => p.status === 'inscrit').length})</h2>
        <div class="row"><button class="btn ghost small" data-all="present">Tous présents</button></div></header>
      ${parts.length ? html`<div class="table-wrap"><table class="table">
        <thead><tr><th>Ninja</th><th>Profil</th><th>Présence</th><th>Note</th><th>Commentaire</th><th></th></tr></thead>
        <tbody>${parts.map((p) => html`<tr data-uid="${p.user_id}" class="${p.status === 'attente' ? 'dim' : ''}">
          <td>${userLink(p)}${p.status === 'attente' ? html` ${pill('attente', 'warn')}` : ''}${p.validated ? html` ${pill('validé', 'ok')}` : ''}</td>
          <td class="small">${p.grade || ''} ${natures(p.chakra)}<br><span class="muted">${p.battalions || ''}</span></td>
          <td><div class="seg"><button class="${p.presence === 'present' ? 'on ok' : ''}" data-presence="present">Présent</button><button class="${p.presence === 'absent' ? 'on bad' : ''}" data-presence="absent">Absent</button></div></td>
          <td><select data-note>${options(scale, p.note, { empty: '—' })}</select></td>
          <td><input data-comment value="${p.comment || ''}" placeholder="Remarque…" maxlength="1000"></td>
          <td class="row nowrap">${can('scouting.write') ? html`<button class="icon-btn" title="Signaler sur le parchemin" data-scout="${p.user_id}">眼</button>` : ''}
            ${can('assignment.edit') ? html`<button class="icon-btn" title="Placer dans un bataillon" data-place="${p.user_id}">旗</button>` : ''}</td>
        </tr>`)}</tbody></table></div>` : empty('Personne n\'est inscrit pour l\'instant.')}
    </section>
    ${ranked.length ? html`<section class="card mt-l"><h2>Classement de la séance</h2>
      <p class="muted small">Les meilleurs éléments, triés par note. Signale-les sur le parchemin ou place-les directement dans un bataillon.</p>
      <ol class="rank">${ranked.map((p) => html`<li>${noteChip(p.note)} ${userLink(p)} <span class="muted small">${p.comment || ''}</span></li>`)}</ol></section>` : ''}` : ''}
  </section>`);

  const reload = () => event(main, { id });
  const reg = main.querySelector('#reg');
  if (reg) reg.onclick = async () => { try { const r = await api(`/events/${id}/register`, { method: 'POST' }); toast(r.status === 'attente' ? 'Tu es sur la liste d\'attente' : 'Inscription confirmée'); reload(); } catch (err) { fail(err); } };
  const unreg = main.querySelector('#unreg');
  if (unreg) unreg.onclick = async () => { try { await api(`/events/${id}/register`, { method: 'DELETE' }); toast('Désinscription faite'); reload(); } catch (err) { fail(err); } };
  if (!managed) return;

  const save = async (uid, body) => { try { await api(`/events/${id}/participants/${uid}`, { method: 'PUT', body }); } catch (err) { fail(err); throw err; } };
  on(main, 'click', '[data-presence]', async (ev, b) => {
    const tr = b.closest('tr'); const uid = tr.dataset.uid; const val = b.classList.contains('on') ? null : b.dataset.presence;
    await save(uid, { presence: val });
    tr.querySelectorAll('[data-presence]').forEach((x) => { x.classList.remove('on', 'ok', 'bad'); });
    if (val) b.classList.add('on', val === 'present' ? 'ok' : 'bad');
  });
  on(main, 'change', '[data-note]', async (ev, sel) => { const tr = sel.closest('tr'); await save(tr.dataset.uid, { note: sel.value || null }); toast('Note enregistrée'); if (sel.value) tr.querySelector('[data-presence="present"]').classList.add('on', 'ok'); });
  on(main, 'change', '[data-comment]', async (ev, inp) => { await save(inp.closest('tr').dataset.uid, { comment: inp.value }); toast('Commentaire enregistré'); });
  on(main, 'click', '[data-all]', async () => { for (const p of parts.filter((x) => x.status === 'inscrit' && !x.presence)) await save(p.user_id, { presence: 'present' }); reload(); });
  on(main, 'click', '[data-scout]', (ev, b) => scoutForm(b.dataset.scout, parts.find((p) => String(p.user_id) === b.dataset.scout)));
  on(main, 'click', '[data-place]', (ev, b) => placeForm(b.dataset.place, parts.find((p) => String(p.user_id) === b.dataset.place)));
  main.querySelector('#edit').onclick = () => eventForm({ ev: e, done: reload });
  main.querySelector('#add').onclick = () => {
    const m = modal('Ajouter un participant', html`<form class="form" id="af">${userPicker()}<div class="actions"><button class="btn primary" type="submit">Ajouter</button></div></form>`);
    onSubmit(m.el.querySelector('#af'), async (d) => { if (!d.user_id) throw new Error('Choisis un ninja dans la liste'); await api(`/events/${id}/participants`, { method: 'POST', body: d }); m.close(); reload(); });
  };
  const cl = main.querySelector('#close');
  if (cl) cl.onclick = async () => { if (await confirmBox('Clôturer la séance ? Les inscrits non pointés seront marqués absents.')) { await api(`/events/${id}/close`, { method: 'POST', body: { mark_absent: true } }).catch(fail); reload(); } };
  const ca = main.querySelector('#cancel');
  if (ca) ca.onclick = async () => {
    const reason = await confirmBox(`Annuler cette séance${e.series_id ? ' (et les suivantes de la série ?)' : ''} ? Les inscrits seront prévenus.`, { danger: true, ok: 'Annuler la séance', input: 'Motif (facultatif)' });
    if (reason === false) return;
    const whole = e.series_id ? await confirmBox('Annuler aussi toutes les séances suivantes de cette série ?', { ok: 'Oui, toute la série' }) : false;
    await api(`/events/${id}/cancel`, { method: 'POST', body: { reason, whole_series: whole } }).catch(fail); reload();
  };
  const va = main.querySelector('#validate');
  if (va) va.onclick = async () => {
    const present = parts.filter((p) => p.presence === 'present' && !p.validated);
    if (!present.length) return toast('Aucun présent à valider', 'bad');
    if (!(await confirmBox(`Valider le cours pour ${present.length} ninja(s) présent(s) ?`))) return;
    const r = await api(`/events/${id}/validate`, { method: 'POST', body: { user_ids: present.map((p) => p.user_id) } }).catch(fail);
    if (r) { toast(`${r.results.filter((x) => x.ok).length} validation(s)`); reload(); }
  };
}

export async function scoutForm(userId, u) {
  const bats = (await api('/battalions')).filter((b) => b.kind === 'special');
  const m = modal(`Signaler ${u ? u.char_name || u.display_name : 'un ninja'}`, html`<form class="form" id="sf">
    ${userId ? html`<input type="hidden" name="user_id" value="${userId}">` : userPicker()}
    <label class="field"><span>Pourquoi ce ninja est prometteur</span><textarea name="comment" rows="3" required></textarea></label>
    <label class="field"><span>Points forts</span><input name="strengths" maxlength="500" placeholder="Ex : sang-froid, contrôle du chakra"></label>
    <fieldset class="field"><legend>Bataillons visés</legend>${checks('targets', bats, [], { value: (b) => b.id, label: (b) => b.name })}</fieldset>
    <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn primary" type="submit">Inscrire sur le parchemin</button></div></form>`);
  onSubmit(m.el.querySelector('#sf'), async (d) => { if (!d.user_id) throw new Error('Choisis un ninja'); d.targets = (d.targets || []).map(Number); await api('/scouting', { method: 'POST', body: d }); m.close(); toast('Ninja inscrit sur le parchemin'); });
}
export async function placeForm(userId, u, done) {
  const bats = await api('/battalions');
  const m = modal(`Affecter ${u ? u.char_name || u.display_name : ''}`, html`<form class="form" id="pf">
    <label class="field"><span>Bataillon</span><select name="battalion" required>${options(bats, '', { empty: 'Choisir…', value: (b) => b.id, label: (b) => `${b.name} (${b.kind === 'base' ? 'base' : 'spécialisé'}${b.max_members ? `, ${b.members}/${b.max_members}` : ''})` })}</select></label>
    <label class="field"><span>Motif</span><input name="reason" maxlength="300" placeholder="Ex : meilleure note de l'évaluation"></label>
    ${can('battalion.admin') ? html`<label class="check"><input type="checkbox" name="force"><span>Dérogation : ignorer l'effectif maximum et la limite de bataillons</span></label>` : ''}
    <p class="muted small">Pour un bataillon de base, l'ancienne affectation de base est clôturée automatiquement.</p>
    <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn primary" type="submit">Affecter</button></div></form>`);
  onSubmit(m.el.querySelector('#pf'), async (d) => {
    await api(`/battalions/${d.battalion}/members`, { method: 'POST', body: { user_id: Number(userId), reason: d.reason, force: d.force } });
    m.close(); toast('Affectation enregistrée'); done && done();
  });
}

export async function eventForm({ ev = null, courseId = null, battalionId = null, done } = {}) {
  const [courses, bats] = await Promise.all([api('/courses'), api('/battalions')]);
  const manageable = bats.filter((b) => b.can_manage || can('event.create'));
  const m = modal(ev ? 'Modifier la séance' : 'Programmer une séance', html`<form class="form" id="ef">
    <div class="grid-2">
      <label class="field"><span>Type</span><select name="kind">${options(['cours', 'entrainement'], ev ? ev.kind : battalionId ? 'entrainement' : 'cours', { label: (k) => (k === 'cours' ? 'Cours' : 'Entraînement de bataillon') })}</select></label>
      <label class="field"><span>Cours du catalogue</span><select name="course_id" data-num id="ef-course">${options(courses, ev ? ev.course_id : courseId, { empty: '— Aucun (séance libre)', value: (c) => c.id, label: (c) => c.title })}</select></label>
    </div>
    <label class="field"><span>Titre</span><input name="title" id="ef-title" required maxlength="120" value="${ev ? ev.title : ''}"></label>
    <label class="field"><span>Description</span><textarea name="description" rows="3">${ev ? ev.description || '' : ''}</textarea></label>
    <div class="grid-3">
      <label class="field"><span>Date et heure</span><input type="datetime-local" name="starts_at" required value="${toLocalInput(ev ? ev.starts_at : Date.now() + 864e5)}"></label>
      <label class="field"><span>Durée (min)</span><input type="number" name="duration_min" data-num min="5" max="1440" value="${ev ? ev.duration_min : 90}"></label>
      <label class="field"><span>Places (vide = illimité)</span><input type="number" name="capacity" data-num min="1" value="${ev ? ev.capacity ?? '' : ''}"></label>
      <label class="field"><span>Lieu</span><input name="location" maxlength="120" value="${ev ? ev.location || '' : ''}" placeholder="Terrain d'entraînement n°3"></label>
      <label class="field"><span>Bataillon</span><select name="battalion_id" data-num>${options(manageable, ev ? ev.battalion_id : battalionId, { empty: '— Ouvert à tous', value: (b) => b.id, label: (b) => b.name })}</select></label>
      ${!ev ? html`<label class="field"><span>Répéter chaque semaine</span><select name="repeat_weeks" data-num>${options([0, 1, 2, 3, 4, 6, 8, 12], 0, { label: (n) => (n ? `${n + 1} séances` : 'Non') })}</select></label>` : ''}
    </div>
    <label class="check"><input type="checkbox" name="members_only" ${ev && ev.members_only ? raw('checked') : ''}><span>Réservé aux membres du bataillon choisi</span></label>
    ${ev && ev.series_id ? html`<label class="check"><input type="checkbox" name="whole_series"><span>Appliquer aux séances suivantes de la série (sauf la date)</span></label>` : ''}
    <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn primary" type="submit">${ev ? 'Enregistrer' : 'Programmer'}</button></div></form>`, { wide: true });
  const sel = m.el.querySelector('#ef-course'); const title = m.el.querySelector('#ef-title');
  sel.addEventListener('change', () => { const c = courses.find((x) => String(x.id) === sel.value); if (c && !title.value) title.value = c.title; });
  if (courseId && !ev) { const c = courses.find((x) => String(x.id) === String(courseId)); if (c) title.value = c.title; }
  onSubmit(m.el.querySelector('#ef'), async (d) => {
    if (ev) await api(`/events/${ev.id}`, { method: 'PATCH', body: d });
    else { const r = await api('/events', { method: 'POST', body: d }); if (!done) { m.close(); location.hash = `#/evenements/${r.id}`; return; } }
    m.close(); toast('Séance enregistrée'); done && done();
  });
}

// ── Studio instructeur ───────────────────────────────────────────────────
export async function studio(main, { query }) {
  if (!state.me) { const e = new Error('Connexion requise'); e.status = 401; throw e; }
  const [mine, courses] = await Promise.all([api('/events?mine=1&past=1&cancelled=1'), api('/courses?all=1')]);
  const now = Date.now();
  const up = mine.filter((e) => new Date(e.starts_at).getTime() >= now - 3 * 3600000 && e.status === 'prevu');
  const todo = mine.filter((e) => new Date(e.starts_at).getTime() < now && e.status === 'prevu');
  const done = mine.filter((e) => e.status !== 'prevu').reverse().slice(0, 30);
  const myCourses = courses.filter((c) => c.created_by === state.me.id || can('attendance.manage'));
  mount(main, html`<section class="page">
    <header class="page-head"><div><h1>Studio instructeur</h1><p class="muted">Programme tes séances, pointe les présences, évalue de ${state.meta.settings.evalScale[0]} à ${state.meta.settings.evalScale.at(-1)} et repère les meilleurs.</p></div>
      <div class="row">${can('event.create') ? html`<button class="btn ghost" id="new-course">Nouveau cours au catalogue</button>` : ''}<button class="btn primary" id="new-ev">Programmer une séance</button></div></header>
    ${todo.length ? html`<section class="card warn-card"><h2>À pointer (${todo.length})</h2><p class="muted small">Ces séances sont passées mais pas clôturées.</p><div class="event-list compact">${todo.map(eventCard)}</div></section>` : ''}
    <div class="grid-2 mt-l">
      <section class="card"><h2>Mes prochaines séances</h2>${up.length ? html`<div class="event-list compact">${up.map(eventCard)}</div>` : empty('Rien de programmé.')}</section>
      <section class="card"><h2>Catalogue ${can('attendance.manage') ? '' : '(mes cours)'}</h2>
        ${myCourses.length ? html`<ul class="list">${myCourses.map((c) => html`<li><a href="#/cours/${c.id}"><b>${c.title}</b><small>${catLabel(c.category)} · ${c.official ? 'officiel' : 'communautaire'}${c.active ? '' : ' · masqué'}</small></a><button class="btn small ghost" data-prog="${c.id}">Programmer</button></li>`)}</ul>` : empty('Tu n\'as pas encore créé de cours.')}</section>
    </div>
    <section class="card mt-l"><h2>Historique</h2>${done.length ? html`<div class="event-list compact">${done.map(eventCard)}</div>` : empty('Aucune séance terminée.')}</section>
  </section>`);
  main.querySelector('#new-ev').onclick = () => eventForm({ courseId: query.cours });
  const nc = main.querySelector('#new-course');
  if (nc) nc.onclick = () => courseForm(null, () => studio(main, { query }));
  on(main, 'click', '[data-prog]', (e, b) => eventForm({ courseId: b.dataset.prog }));
  if (query.cours) eventForm({ courseId: query.cours });
}

export { eventCard, courseForm, avatar, isNinja, batTag };
