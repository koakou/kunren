// Administration et commandement : tableau de bord, fiches, affectations, réglages, droits, clans,
// distinctions, journal, outils.
import {
  api, state, html, raw, mount, can, fmtFull, ago, status, pill, empty, avatar, natures, toast, fail, modal, confirmBox,
  onSubmit, options, on, tabs,
} from '../lib.js';
import { refreshMe } from '../app.js';
import { battalionForm, announceForm, deleteBattalion } from './battalions.js';

const TABS = [
  { key: 'tableau', label: 'Tableau de bord', perm: 'stats.view' },
  { key: 'fiches', label: 'Fiches à valider', perm: 'user.manage' },
  { key: 'affectations', label: 'Affectations', perm: 'assignment.edit' },
  { key: 'bataillons', label: 'Bataillons', perm: 'battalion.admin' },
  { key: 'categories', label: 'Catégories', perm: 'admin.site' },
  { key: 'reglages', label: 'Réglages', perm: 'admin.site' },
  { key: 'droits', label: 'Droits', perm: 'admin.site' },
  { key: 'clans', label: 'Clans', perm: 'user.manage' },
  { key: 'distinctions', label: 'Distinctions', perm: 'badge.award' },
  { key: 'journal', label: 'Journal', perm: 'audit.view' },
  { key: 'outils', label: 'Outils', perm: 'admin.site' },
];

export async function render(main, { tab }) {
  const allowed = TABS.filter((t) => can(t.perm));
  if (!allowed.length) throw new Error('Accès réservé au commandement et aux administrateurs');
  const cur = allowed.find((t) => t.key === tab) || allowed[0];
  mount(main, html`<section class="page">
    <header class="page-head"><div><h1>${state.me.roles.includes('admin') ? 'Administration' : 'Commandement'}</h1></div>
      <div class="row">${can('announcement.general') ? html`<button class="btn ghost" id="ann">Annonce générale</button>` : ''}</div></header>
    ${tabs(allowed.map((t) => ({ key: t.key, label: t.label, href: `#/admin/${t.key}` })), cur.key)}
    <div id="tab"></div></section>`);
  const a = main.querySelector('#ann');
  if (a) a.onclick = () => announceForm(null);
  const box = main.querySelector('#tab');
  const fns = { tableau: dashboard, fiches, affectations, bataillons, categories, reglages, droits, clans, distinctions, journal, outils };
  await fns[cur.key](box);
}

// Remplace la zone par une copie vide : évite d'empiler les écouteurs `on()` à chaque rafraîchissement.
function fresh(box) { const n = box.cloneNode(false); box.replaceWith(n); return n; }

async function dashboard(box) {
  const s = await api('/admin/stats');
  const maxAct = Math.max(1, ...s.activity.map((a) => a.presences || 0));
  mount(box, html`
    <div class="stats-row">
      <div class="stat"><b>${s.ninjas}</b><small>ninjas</small></div>
      <div class="stat"><b>${s.visitors}</b><small>visiteurs</small></div>
      <div class="stat ${s.unassigned ? 'warn' : ''}"><b>${s.unassigned}</b><small>sans bataillon de base</small></div>
      <div class="stat"><b>${s.upcoming}</b><small>séances à venir</small></div>
      <div class="stat"><b>${s.presence_rate ?? '—'}${s.presence_rate != null ? ' %' : ''}</b><small>présence (30 j)</small></div>
      <div class="stat ${s.pending_applications ? 'warn' : ''}"><b>${s.pending_applications}</b><small>dossiers à traiter</small></div>
      <div class="stat"><b>${s.open_scouting}</b><small>repérages ouverts</small></div>
      <div class="stat ${s.active_operations ? 'bad' : ''}"><b>${s.active_operations}</b><small>opérations actives</small></div>
    </div>
    <div class="grid-2">
      <section class="card"><h2>Effectifs par bataillon</h2>
        <div class="bars">${s.battalions.map((b) => html`<div class="bar-row"><span class="bar-label">${b.name}</span><span class="bar"><span style="width:${Math.min(100, (b.members / Math.max(1, ...s.battalions.map((x) => x.members))) * 100)}%;--c:${b.color}"></span></span><b>${b.members}${b.max_members ? '/' + b.max_members : ''}</b></div>`)}</div></section>
      <section class="card"><h2>Activité (30 derniers jours)</h2>
        ${s.activity.length ? html`<div class="spark">${s.activity.map((a) => html`<span title="${a.day} : ${a.events} séance(s), ${a.presences || 0} présence(s)" style="height:${Math.max(4, ((a.presences || 0) / maxAct) * 100)}%"></span>`)}</div><p class="muted small">Présences par jour de séance.</p>` : empty('Pas encore d\'activité.')}
        <h3>Instructeurs les plus actifs</h3>${s.top_instructors.length ? html`<ol class="list">${s.top_instructors.map((i) => html`<li><a href="#/ninjas/${i.id}">${i.char_name}</a><b>${i.n} séance(s)</b></li>`)}</ol>` : html`<p class="muted small">—</p>`}
      </section>
    </div>
    <div class="row wrap mt">${can('stats.view') ? html`<a class="btn ghost small" href="/api/admin/export/ninjas.csv">Exporter les ninjas (CSV)</a><a class="btn ghost small" href="/api/admin/export/inscriptions.csv">Exporter les inscriptions</a><a class="btn ghost small" href="/api/admin/export/affectations.csv">Exporter les affectations</a>` : ''}</div>`);
}

async function fiches(box) {
  box = fresh(box);
  const list = await api('/fiches');
  const s = state.meta.settings;
  mount(box, html`<p class="muted">Les visiteurs créent leur fiche (nom, clan, nature, voie). La validation donne l'accès ninja et déclenche l'affectation automatique au bataillon de base le moins rempli.</p>
    ${list.length ? html`<div class="stack">${list.map((u) => html`<article class="card fiche-row" data-id="${u.id}"><div class="row between wrap">
      <span class="row">${avatar(u, 44)}<span><a href="#/ninjas/${u.id}"><b>${u.char_name || u.display_name}</b></a><br><small class="muted">${u.clan ? 'Clan ' + u.clan + ' · ' : ''}${u.path || ''}${u.gifts ? ' · ' + u.gifts : ''} · ${u.discord ? 'Discord' : 'compte local'} · ${ago(u.created_at)}</small></span></span>
      <span class="row">${natures(u.chakra)}</span></div>${u.bio ? html`<p class="small">${u.bio}</p>` : ''}
      <div class="row wrap"><select data-grade>${options(s.grades, s.grades[1])}</select><button class="btn primary small" data-ok="${u.id}">Valider</button><button class="btn danger small" data-ko="${u.id}">Refuser</button></div></article>`)}</div>`
    : empty('Aucune fiche en attente.', '✔')}`);
  on(box, 'click', '[data-ok]', async (e, b) => {
    const grade = b.closest('.fiche-row').querySelector('[data-grade]').value;
    const r = await api(`/users/${b.dataset.ok}/fiche`, { method: 'POST', body: { decision: 'valide', grade } }).catch(fail);
    if (r) { toast(r.battalion ? `Validée · affectation : ${r.battalion}` : 'Fiche validée'); fiches(box); }
  });
  on(box, 'click', '[data-ko]', async (e, b) => {
    const reason = await confirmBox('Refuser cette fiche ?', { danger: true, ok: 'Refuser', input: 'Motif (envoyé au joueur)' });
    if (!reason) return reason === '' && toast('Le motif est obligatoire', 'bad');
    await api(`/users/${b.dataset.ko}/fiche`, { method: 'POST', body: { decision: 'refuse', reason } }).catch(fail); fiches(box);
  });
}

async function affectations(box) {
  const [list, unassigned] = await Promise.all([api('/assignments'), api('/users?unassigned=1')]);
  mount(box, html`
    <section class="card"><header class="card-head"><h2>Ninjas sans bataillon de base (${unassigned.length})</h2>
      ${unassigned.length ? html`<button class="btn primary small" id="auto">Affecter automatiquement</button>` : ''}</header>
      <p class="muted small">Règle actuelle : ${state.meta.settings.autoAssignRule === 'manuel' ? 'affectation manuelle' : 'répartition équilibrée'} (modifiable dans Réglages).</p>
      ${unassigned.length ? html`<div class="tags">${unassigned.map((u) => html`<a class="pill" href="#/ninjas/${u.id}">${u.char_name || u.display_name}</a>`)}</div>` : html`<p class="ok-text">Tout le monde a un bataillon de base.</p>`}
    </section>
    <section class="card mt-l"><h2>Derniers mouvements</h2>
      <div class="table-wrap"><table class="table"><thead><tr><th>Ninja</th><th>Bataillon</th><th>Mouvement</th><th>Motif</th><th>Par</th><th>Date</th></tr></thead>
      <tbody>${list.map((a) => html`<tr><td><a href="#/ninjas/${a.user_id}">${a.char_name || a.display_name}</a></td><td>${a.battalion}</td><td>${a.end_at ? pill('sortie', 'bad') : pill('entrée', 'ok')}</td>
        <td class="small">${a.end_at ? a.end_reason || '' : a.reason || ''}</td><td class="small">${a.author || 'système'}</td><td class="small">${fmtFull(a.end_at || a.start_at)}</td></tr>`)}</tbody></table></div>
    </section>`);
  const auto = box.querySelector('#auto');
  if (auto) auto.onclick = async () => { const r = await api('/assignments/auto', { method: 'POST' }).catch(fail); if (r) { toast(`${r.assigned} affectation(s)${r.remaining ? `, ${r.remaining} sans place` : ''}`); affectations(box); } };
}

async function bataillons(box) {
  box = fresh(box);
  const list = await api('/battalions?all=1');
  mount(box, html`<div class="row between"><p class="muted">Crée, modifie, fusionne, ferme ou supprime les bataillons sans toucher au code. Le bouton ✕ supprime définitivement.</p><button class="btn primary" id="new">Créer un bataillon</button></div>
    <div class="table-wrap"><table class="table"><thead><tr><th>Bataillon</th><th>Type</th><th>Membres</th><th>Chef</th><th>Visibilité</th><th>Statut</th><th></th></tr></thead>
    <tbody>${list.map((b) => html`<tr><td><a class="bat-tag" style="--c:${b.color}" href="#/bataillons/${b.id}">${b.name}</a></td><td>${b.kind === 'base' ? 'Base' : 'Spécialisé'}</td>
      <td>${b.members}${b.max_members ? '/' + b.max_members : ''}</td><td>${b.chief || '—'}</td><td class="small">${b.visibility}</td><td>${b.status === 'actif' ? pill('actif', 'ok') : pill(b.status)}</td>
      <td class="row nowrap"><button class="btn small ghost" data-edit="${b.id}">Modifier</button><button class="icon-btn" title="Supprimer" data-delb="${b.id}">✕</button></td></tr>`)}</tbody></table></div>`);
  box.querySelector('#new').onclick = () => battalionForm(null, () => bataillons(box));
  on(box, 'click', '[data-edit]', async (e, b) => battalionForm(await api(`/battalions/${b.dataset.edit}`), () => bataillons(box)));
  on(box, 'click', '[data-delb]', (e, btn) => deleteBattalion(list.find((x) => String(x.id) === btn.dataset.delb), () => bataillons(box)));
}

async function categories(box, data) {
  box = fresh(box);
  const lists = data || await api('/admin/lists');
  const val = (l, it) => (l.keyed ? it.key : it);
  const lab = (l, it) => (l.keyed ? it.label : it);
  mount(box, html`<p class="muted">Ajoute, renomme, réordonne ou supprime les éléments de chaque liste. Les changements s'appliquent tout de suite sur tout le site.
    Renommer un grade, une nature ou une voie met aussi à jour les fiches qui l'utilisent.</p>
    <div class="lists-grid">${lists.map((l) => html`<section class="card list-card" data-list="${l.key}">
      <header class="card-head"><h2>${l.label}</h2><span class="muted small">${l.items.length} élément(s)</span></header>
      <p class="muted small">${l.help}</p>
      <ul class="list-items">${l.items.map((it, i) => html`<li data-value="${val(l, it)}">
        <span class="order"><button type="button" class="icon-btn" data-up title="Monter" ${i === 0 ? raw('disabled') : ''}>↑</button><button type="button" class="icon-btn" data-down title="Descendre" ${i === l.items.length - 1 ? raw('disabled') : ''}>↓</button></span>
        ${l.icons ? html`<input class="ico" data-f="icon" value="${it.icon || ''}" maxlength="4" aria-label="Icône">` : ''}
        <input class="grow" data-f="label" value="${lab(l, it)}" maxlength="60" aria-label="Nom">
        ${l.target ? html`<label class="check small" title="Ajoute le suivi d'une cible (en fuite, capturée…)"><input type="checkbox" data-f="target" ${it.target ? raw('checked') : ''}><span>Cible</span></label>` : ''}
        <span class="pill small" title="Fiches, cours ou opérations qui utilisent cet élément">${l.usage[val(l, it)] || 0}</span>
        <button type="button" class="icon-btn ok-btn" data-save title="Enregistrer le nom">✓</button>
        <button type="button" class="icon-btn" data-del title="Supprimer">✕</button></li>`)}</ul>
      <form class="row add-item" data-add>${l.icons ? html`<input class="ico" name="icon" placeholder="◆" maxlength="4">` : ''}<input name="label" class="grow" placeholder="Nouvel élément…" maxlength="60" required>
        ${l.target ? html`<label class="check small"><input type="checkbox" name="target"><span>Cible</span></label>` : ''}<button class="btn primary small" type="submit">Ajouter</button></form>
    </section>`)}</div>`);
  const done = async (r, msg) => { if (!r) return; toast(msg); await refreshMe(); categories(box, r); };
  const ctx = (el) => { const card = el.closest('[data-list]'); const l = lists.find((x) => x.key === card.dataset.list); const li = el.closest('li'); return { l, li, value: li && li.dataset.value }; };
  on(box, 'submit', '[data-add]', async (e, f) => {
    e.preventDefault(); const { l } = ctx(f);
    const body = { label: f.label.value, icon: f.icon ? f.icon.value : undefined, target: f.target ? f.target.checked : undefined };
    done(await api(`/admin/lists/${l.key}`, { method: 'POST', body }).catch(fail), 'Élément ajouté');
  });
  on(box, 'click', '[data-save]', async (e, b) => {
    const { l, li, value } = ctx(b); const q = (k) => li.querySelector(`[data-f=${k}]`);
    const body = { value, label: q('label').value };
    if (q('icon')) body.icon = q('icon').value;
    if (q('target')) body.target = q('target').checked;
    done(await api(`/admin/lists/${l.key}`, { method: 'PATCH', body }).catch(fail), 'Enregistré');
  });
  const move = async (b, dir) => {
    const { l, value } = ctx(b); const vals = l.items.map((it) => val(l, it)); const i = vals.indexOf(value); const j = i + dir;
    if (j < 0 || j >= vals.length) return;
    [vals[i], vals[j]] = [vals[j], vals[i]];
    done(await api(`/admin/lists/${l.key}/order`, { method: 'PUT', body: { values: vals } }).catch(fail), 'Ordre enregistré');
  };
  on(box, 'click', '[data-up]', (e, b) => move(b, -1));
  on(box, 'click', '[data-down]', (e, b) => move(b, 1));
  on(box, 'click', '[data-del]', async (e, b) => {
    const { l, value } = ctx(b); const it = l.items.find((x) => val(l, x) === value); const used = l.usage[value] || 0;
    if (!used) {
      if (await confirmBox(`Supprimer « ${lab(l, it)} » de la liste ${l.label} ? Personne ne l'utilise pour l'instant.`, { danger: true, ok: 'Supprimer' })) done(await api(`/admin/lists/${l.key}/delete`, { method: 'POST', body: { value } }).catch(fail), 'Supprimé');
      return;
    }
    const others = l.items.filter((x) => val(l, x) !== value);
    const m = modal(`Supprimer « ${lab(l, it)} »`, html`<form class="form" id="rf">
      <p><b>${used}</b> fiche(s), cours ou opération(s) utilisent encore cet élément. Choisis par quoi le remplacer partout.</p>
      <label class="field"><span>Remplacer par</span><select name="replace" ${l.keyed ? raw('required') : ''}>${l.keyed ? '' : html`<option value="">(rien, laisser vide)</option>`}${options(others.map((x) => val(l, x)), '', { label: (v) => lab(l, others.find((x) => val(l, x) === v)) })}</select></label>
      <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn danger" type="submit">Remplacer et supprimer</button></div></form>`);
    onSubmit(m.el.querySelector('#rf'), async (d) => { const r = await api(`/admin/lists/${l.key}/delete`, { method: 'POST', body: { value, replace: d.replace || null } }); m.close(); done(r, 'Supprimé et remplacé'); });
  });
}

async function reglages(box) {
  const s = await api('/admin/settings');
  mount(box, html`<form class="form" id="sf">
    <section class="card"><h2>Identité</h2><div class="grid-2">
      <label class="field"><span>Nom du site</span><input name="siteName" value="${s.siteName}"></label>
      <label class="field"><span>Village</span><input name="village" value="${s.village}"></label></div>
      <label class="field"><span>Texte d'accueil</span><textarea name="welcomeText" rows="2">${s.welcomeText}</textarea></label></section>
    <section class="card mt"><h2>Univers RP</h2><p class="muted small">Les grades, natures, voies, spécialités, notes, catégories de cours et types d'opération se gèrent dans l'onglet <a href="#/admin/categories">Catégories</a>.</p>
      <label class="field"><span>Deuxième nature de chakra à partir du grade</span><select name="secondNatureMinGrade">${options(s.grades, s.secondNatureMinGrade)}</select></label></section>
    <section class="card mt"><h2>Règles des bataillons</h2><div class="grid-3">
      <label class="field"><span>Affectation automatique</span><select name="autoAssignRule">${options(['equilibre', 'manuel'], s.autoAssignRule, { label: (k) => (k === 'equilibre' ? 'Répartition équilibrée' : 'Manuelle uniquement') })}</select></label>
      <label class="field"><span>Bataillons spécialisés max. par ninja</span><input type="number" name="maxSpecialPerNinja" data-num min="0" value="${s.maxSpecialPerNinja}"></label>
      <label class="field"><span>Correcteur des tests écrits</span><select name="testCorrector">${options(['commandement', 'chef', 'instructeur'], s.testCorrector, { label: (k) => ({ commandement: 'Le commandement', chef: 'Le chef du bataillon visé', instructeur: 'Les instructeurs' })[k] })}</select></label></div>
      <label class="check"><input type="checkbox" name="chefsDecide" ${s.chefsDecide ? raw('checked') : ''}><span>Les chefs valident les candidatures de leur bataillon</span></label>
      <label class="check"><input type="checkbox" name="autoSendTest" ${s.autoSendTest ? raw('checked') : ''}><span>Envoyer le test écrit automatiquement dès la candidature</span></label></section>
    <section class="card mt"><h2>XP</h2><div class="grid-3">
      <label class="field"><span>XP par présence</span><input type="number" name="xpPerPresence" data-num min="0" value="${s.xpPerPresence}"></label>
      <label class="field"><span>Bonus par note (ex : S=15, SS=25)</span><input id="bonus" value="${Object.entries(s.xpBonusByNote || {}).map(([k, v]) => `${k}=${v}`).join(', ')}"></label>
      <label class="field"><span>Rappel avant une séance (min)</span><input type="number" name="reminderMinutes" data-num min="5" value="${s.reminderMinutes}"></label></div></section>
    <section class="card mt"><h2>Discord et accès</h2>
      <label class="field"><span>Webhook du salon d'annonces</span><input name="discordWebhook" value="${s.discordWebhook}" placeholder="https://discord.com/api/webhooks/…"></label>
      <label class="check"><input type="checkbox" name="allowSelfRegister" ${s.allowSelfRegister ? raw('checked') : ''}><span>Autoriser la création de compte par identifiant</span></label>
      <label class="check"><input type="checkbox" name="maintenance" ${s.maintenance ? raw('checked') : ''}><span>Mode maintenance (seuls les admins accèdent au site)</span></label>
      <label class="field"><span>Message de maintenance</span><input name="maintenanceMessage" value="${s.maintenanceMessage}"></label></section>
    <div class="actions sticky"><button class="btn primary" type="submit">Enregistrer les réglages</button></div></form>`);
  onSubmit(box.querySelector('#sf'), async (d) => {
    d.xpBonusByNote = Object.fromEntries(box.querySelector('#bonus').value.split(',').map((x) => x.split('=').map((y) => y.trim())).filter((x) => x[0] && x[1]).map(([k, v]) => [k, Number(v)]));
    await api('/admin/settings', { method: 'PUT', body: d }); await refreshMe(); toast('Réglages enregistrés');
  });
}

async function droits(box) {
  const { roles, perms, matrix } = await api('/admin/permissions');
  mount(box, html`<p class="muted">Coche ce que chaque rôle peut faire. Les cases « selon réglage » du cahier des charges se règlent ici. L'administrateur a toujours tous les droits.</p>
    <form id="pf"><div class="table-wrap"><table class="table matrix"><thead><tr><th>Permission</th>${roles.map((r) => html`<th>${r.label}</th>`)}</tr></thead>
    <tbody>${Object.entries(perms).filter(([k]) => k !== 'admin.site').map(([k, label]) => html`<tr><td>${label}<br><code class="muted small">${k}</code></td>
      ${roles.map((r) => html`<td class="center"><input type="checkbox" data-role="${r.key}" data-perm="${k}" ${r.key === 'admin' ? raw('checked disabled') : (matrix[r.key] || []).includes(k) ? raw('checked') : ''}></td>`)}</tr>`)}</tbody></table></div>
    <div class="actions sticky"><button class="btn primary" type="submit">Enregistrer les droits</button></div></form>`);
  box.querySelector('#pf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const m = {};
    for (const r of roles) if (r.key !== 'admin') m[r.key] = [...box.querySelectorAll(`[data-role="${r.key}"]:checked`)].map((c) => c.dataset.perm);
    try { await api('/admin/permissions', { method: 'PUT', body: { matrix: m } }); await refreshMe(); toast('Droits enregistrés'); } catch (err) { fail(err); }
  });
}

async function clans(box) {
  box = fresh(box);
  const list = state.meta.clans;
  mount(box, html`<form class="form row wrap" id="cf"><input name="name" placeholder="Nom du clan" required maxlength="60"><input name="gifts" placeholder="Dons héréditaires / Kekkei Genkai" class="grow"><button class="btn primary" type="submit">Ajouter</button></form>
    <div class="table-wrap mt"><table class="table"><thead><tr><th>Clan</th><th>Dons héréditaires</th><th></th></tr></thead>
    <tbody>${list.map((c) => html`<tr data-id="${c.id}"><td><input data-f="name" value="${c.name}"></td><td><input data-f="gifts" value="${c.gifts || ''}" class="grow"></td>
      <td class="row nowrap"><button class="btn small ghost" data-save="${c.id}">Enregistrer</button><button class="icon-btn" data-del="${c.id}">✕</button></td></tr>`)}</tbody></table></div>`);
  const reload = async () => { await refreshMe(); clans(box); };
  onSubmit(box.querySelector('#cf'), async (d) => { await api('/admin/clans', { method: 'POST', body: d }); toast('Clan ajouté'); reload(); });
  on(box, 'click', '[data-save]', async (e, b) => { const tr = b.closest('tr'); await api(`/admin/clans/${b.dataset.save}`, { method: 'PUT', body: { name: tr.querySelector('[data-f=name]').value, gifts: tr.querySelector('[data-f=gifts]').value } }).catch(fail); toast('Enregistré'); });
  on(box, 'click', '[data-del]', async (e, b) => { if (await confirmBox('Supprimer ce clan ? Les fiches liées n\'auront plus de clan.', { danger: true })) { await api(`/admin/clans/${b.dataset.del}`, { method: 'DELETE' }).catch(fail); reload(); } });
}

async function distinctions(box) {
  box = fresh(box);
  const list = await api('/badges');
  const RULE = { '': 'Remise manuelle', presences: 'Nombre de présences', xp: 'XP atteinte', operations: 'Opérations terminées' };
  mount(box, html`<div class="row between"><p class="muted">Les distinctions automatiques se débloquent seules. Les autres se remettent depuis la fiche d'un ninja.</p>
    <div class="row"><button class="btn ghost small" id="recheck">Recalculer pour tous</button><button class="btn primary small" id="new">Nouvelle distinction</button></div></div>
    <div class="table-wrap"><table class="table"><thead><tr><th></th><th>Nom</th><th>Règle</th><th>Détenteurs</th><th></th></tr></thead>
    <tbody>${list.map((b) => html`<tr><td class="big-ico">${b.icon}</td><td><b>${b.name}</b><br><small class="muted">${b.description || ''}</small></td><td class="small">${RULE[b.rule_type || '']}${b.rule_value ? ' ≥ ' + b.rule_value : ''}</td><td>${b.holders}</td>
      <td class="row nowrap"><button class="btn small ghost" data-edit="${b.id}">Modifier</button><button class="icon-btn" data-del="${b.id}">✕</button></td></tr>`)}</tbody></table></div>`);
  const form = (b) => {
    const m = modal(b ? 'Modifier la distinction' : 'Nouvelle distinction', html`<form class="form" id="bf"><div class="grid-3">
      <label class="field"><span>Icône</span><input name="icon" maxlength="8" value="${b ? b.icon : '🎖'}"></label>
      <label class="field"><span>Nom</span><input name="name" required value="${b ? b.name : ''}"></label>
      <label class="field"><span>Règle</span><select name="rule_type">${options(Object.keys(RULE), b ? b.rule_type || '' : '', { label: (k) => RULE[k] })}</select></label>
      <label class="field"><span>Seuil</span><input type="number" name="rule_value" data-num min="1" value="${b ? b.rule_value ?? '' : ''}"></label></div>
      <label class="field"><span>Description</span><input name="description" value="${b ? b.description || '' : ''}"></label>
      <div class="actions"><button class="btn primary" type="submit">Enregistrer</button></div></form>`);
    onSubmit(m.el.querySelector('#bf'), async (d) => { if (b) await api(`/admin/badges/${b.id}`, { method: 'PUT', body: d }); else await api('/admin/badges', { method: 'POST', body: d }); m.close(); distinctions(box); });
  };
  box.querySelector('#new').onclick = () => form(null);
  box.querySelector('#recheck').onclick = async () => { const r = await api('/admin/badges/recheck', { method: 'POST' }).catch(fail); if (r) toast(`${r.checked} fiches vérifiées`); distinctions(box); };
  on(box, 'click', '[data-edit]', (e, b) => form(list.find((x) => String(x.id) === b.dataset.edit)));
  on(box, 'click', '[data-del]', async (e, b) => { if (await confirmBox('Supprimer cette distinction pour tout le monde ?', { danger: true })) { await api(`/admin/badges/${b.dataset.del}`, { method: 'DELETE' }).catch(fail); distinctions(box); } });
}

async function journal(box) {
  let q = '';
  const draw = async () => {
    const list = await api('/admin/audit?q=' + encodeURIComponent(q));
    mount(box.querySelector('#j'), list.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Auteur</th><th>Action</th><th>Cible</th><th>Détails</th></tr></thead>
      <tbody>${list.map((a) => html`<tr><td class="small nowrap">${fmtFull(a.at)}</td><td>${a.actor_name || 'système'}</td><td><b>${a.action}</b></td><td>${a.target || ''}</td><td class="small">${a.details || ''}</td></tr>`)}</tbody></table></div>` : empty('Aucune entrée.'));
  };
  mount(box, html`<div class="row between"><input type="search" id="q" placeholder="Filtrer (action, nom, cible…)" class="grow"><a class="btn ghost small" href="/api/admin/export/journal.csv">Exporter</a></div><div id="j" class="mt"></div>`);
  let t; box.querySelector('#q').addEventListener('input', (e) => { q = e.target.value; clearTimeout(t); t = setTimeout(draw, 250); });
  draw();
}

async function outils(box) {
  const [checks, info] = await Promise.all([api('/admin/config-check'), api('/admin/info')]);
  mount(box, html`<div class="grid-2">
    <section class="card"><h2>Configuration à compléter</h2><p class="muted small">Ce qu'il reste à renseigner (fichier .env ou réglages).</p>
      <ul class="checklist">${checks.map((c) => html`<li class="${c.ok ? 'ok' : 'todo'}"><span>${c.ok ? '✔' : '⚠'}</span><div><b>${c.label}</b>${c.ok ? '' : html`<small>${c.hint}</small>`}</div></li>`)}</ul></section>
    <section class="card"><h2>Base de données</h2><p class="small">Node ${info.node} · base ${info.db_size ? (info.db_size / 1024).toFixed(0) + ' Ko' : 'en mémoire'} · en ligne depuis ${Math.round(info.uptime / 60)} min</p>
      <p class="muted small">Une sauvegarde est faite chaque jour automatiquement (14 jours conservés).</p>
      <div class="row wrap"><button class="btn ghost" id="bk">Sauvegarder maintenant</button><a class="btn primary" href="/api/admin/backup/download">Télécharger la base</a></div>
      <h3>Discord</h3><button class="btn ghost" id="dt">Tester le webhook</button>
      <h3>Exports CSV</h3><div class="row wrap"><a class="btn ghost small" href="/api/admin/export/ninjas.csv">Ninjas</a><a class="btn ghost small" href="/api/admin/export/inscriptions.csv">Inscriptions</a><a class="btn ghost small" href="/api/admin/export/affectations.csv">Affectations</a><a class="btn ghost small" href="/api/admin/export/journal.csv">Journal</a></div>
    </section></div>`);
  box.querySelector('#bk').onclick = async () => { const r = await api('/admin/backup', { method: 'POST' }).catch(fail); if (r) toast(r.ok ? 'Sauvegarde faite' : 'Base en mémoire : rien à sauvegarder'); };
  box.querySelector('#dt').onclick = async () => { const r = await api('/admin/discord-test', { method: 'POST' }).catch(fail); if (r) toast(r.ok ? 'Message envoyé sur Discord' : 'Échec : vérifie le webhook', r.ok ? 'ok' : 'bad'); };
}
