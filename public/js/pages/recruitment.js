// Candidatures, test écrit en ligne, correction, décision, parchemin de repérage, éditeur de tests.
import {
  api, state, html, raw, mount, can, leads, fmtDate, fmtFull, ago, status, pill, empty, nl2br, natures, avatar, userLink,
  toast, fail, modal, confirmBox, onSubmit, options, checks, on, tabs, STATUS_LABEL,
} from '../lib.js';
import { scoutForm } from './courses.js';

export async function mine(main) {
  if (!state.me) { const e = new Error('Connexion requise'); e.status = 401; throw e; }
  const apps = await api('/applications');
  mount(main, html`<section class="page">
    <header class="page-head"><div><h1>Mes candidatures</h1><p class="muted">Candidatures aux bataillons spécialisés et convocations du commandement.</p></div><a class="btn primary" href="#/bataillons">Voir les bataillons</a></header>
    ${apps.length ? html`<div class="stack">${apps.map((a) => html`<a class="card row between dossier-row" href="#/candidatures/${a.id}" style="--c:${a.color}">
      <span><b>${a.battalion}</b><br><small class="muted">${a.origin === 'convocation' ? 'Convocation' : 'Candidature'} · ${ago(a.created_at)}${a.status === 'test' && a.test_deadline ? ' · test avant le ' + fmtDate(a.test_deadline) : ''}${a.final_score != null ? ` · note ${a.final_score}/${a.max_score}` : ''}</small></span>${status(a.status)}</a>`)}</div>`
    : empty('Aucune candidature. Repère un bataillon spécialisé qui te correspond et candidate.')}
  </section>`);
}

export async function dossier(main, { id }) {
  const a = await api(`/applications/${id}`);
  const owner = state.me && a.user_id === state.me.id;
  const staff = a.can_decide || a.can_grade;
  const t = a.test;
  const open = ['en_attente', 'test', 'rendu'].includes(a.status);
  const steps = ['Dossier', 'Test écrit', 'Correction', 'Décision'];
  const idx = { en_attente: 0, test: 1, rendu: 2, accepte: 3, refuse: 3, retire: 3 }[a.status];
  mount(main, html`<section class="page">
    <a class="back" href="${staff && !owner ? '#/recrutement' : '#/candidatures'}">← Retour</a>
    <header class="page-head"><div><p class="eyebrow">${a.origin === 'convocation' ? 'Convocation' : 'Candidature'} · ${fmtFull(a.created_at)}</p>
      <h1>${a.battalion}</h1><p>${owner ? '' : html`${a.char_name || a.display_name} · ${a.grade || ''} ${natures(a.chakra)}`}</p></div>${status(a.status)}</header>
    <ol class="steps">${steps.map((s, i) => html`<li class="${i < idx ? 'done' : i === idx ? 'now' : ''}"><span>${i + 1}</span>${s}</li>`)}</ol>
    ${a.decision_reason ? html`<div class="card ${a.status === 'refuse' ? 'bad-card' : 'ok-card'}"><b>${a.status === 'refuse' ? 'Motif du refus' : 'Décision'}</b><p>${a.decision_reason}</p><small class="muted">${a.decider ? 'par ' + a.decider : ''}</small></div>` : ''}
    <div class="grid-2">
      <section class="card"><h2>Dossier</h2>${a.motivation ? html`<p>${nl2br(a.motivation)}</p>` : html`<p class="muted">Pas de message.</p>`}
        ${staff && a.scouting ? html`<h3>Repérage</h3><p>${a.scouting.comment}</p><small class="muted">par ${a.scouting.author} · points forts : ${a.scouting.strengths || '—'}</small>` : ''}
        ${staff && a.completions ? html`<h3>Cours validés</h3><p class="small">${a.completions.join(' · ') || 'Aucun'}</p>` : ''}
        ${staff ? html`<p class="mt"><a href="#/ninjas/${a.user_id}">Voir la fiche complète →</a></p>` : ''}
        ${owner && ['en_attente', 'test'].includes(a.status) ? html`<button class="btn ghost small mt" id="withdraw">Retirer ma candidature</button>` : ''}
      </section>
      <section class="card"><h2>Test écrit</h2>
        ${!t ? html`<p class="muted">${a.has_test_available ? 'Le test n\'a pas encore été envoyé.' : 'Aucun test écrit pour ce bataillon : la décision se fait sur dossier.'}</p>
          ${a.can_decide && a.status === 'en_attente' && a.has_test_available ? html`<button class="btn primary" id="send-test">Envoyer le test</button>` : ''}`
    : html`<p><b>${t.title}</b></p><p class="muted small">${t.duration_min ? `Durée : ${t.duration_min} min · ` : ''}${a.test_deadline ? `À rendre avant le ${fmtFull(a.test_deadline)}` : ''} · seuil de réussite ${t.pass_score} %</p>
          ${a.final_score != null ? html`<p class="score">${a.final_score}<small>/${a.max_score}</small></p>` : a.auto_score != null ? html`<p class="muted">QCM : ${a.auto_score}/${a.max_score}, questions ouvertes à corriger.</p>` : ''}
          ${a.review_comment ? html`<p class="small">${a.review_comment}</p>` : ''}
          ${owner && a.status === 'test' ? html`<div id="test-zone">${a.started_at ? '' : html`<p>${t.instructions || ''}</p><button class="btn primary" id="start">Commencer le test</button>`}</div>` : ''}`}
      </section>
    </div>
    ${staff && a.answers && t ? html`<section class="card mt-l"><h2>Copie du candidat</h2>
      <form id="gf" class="form">${t.questions.map((q, i) => html`<div class="q-block"><p><b>${i + 1}. ${q.text}</b> <small class="muted">(${q.points} pt)</small></p>
        ${q.type === 'qcm' ? html`<ul class="choices">${q.choices.map((c, j) => html`<li class="${j === q.answer ? 'right' : ''} ${j === a.answers[i] ? 'picked' : ''}">${j === a.answers[i] ? '➤ ' : ''}${c}${j === q.answer ? ' ✔' : ''}</li>`)}</ul>`
    : html`<blockquote>${nl2br(a.answers[i] || '(vide)')}</blockquote>${a.can_grade && a.status === 'rendu' ? html`<label class="field inline"><span>Points</span><input type="number" name="s${i}" min="0" max="${q.points}" step="1" value="0"></label>` : ''}`}</div>`)}
        ${a.can_grade && a.status === 'rendu' ? html`<label class="field"><span>Commentaire de correction</span><textarea name="comment" rows="2">${a.review_comment || ''}</textarea></label><div class="actions"><button class="btn primary" type="submit">Enregistrer la note</button></div>` : ''}
      </form></section>` : ''}
    ${a.can_decide && open ? html`<section class="card mt-l decision"><h2>Décision</h2><form class="form" id="df">
      <label class="field"><span>Motif (obligatoire en cas de refus)</span><textarea name="reason" rows="2"></textarea></label>
      ${can('battalion.admin') ? html`<label class="check"><input type="checkbox" name="force"><span>Dérogation à l'effectif maximum</span></label>` : ''}
      <div class="actions"><button class="btn danger" type="submit" name="decision" value="refuse">Refuser</button><button class="btn primary" type="submit" name="decision" value="accepte">Accepter et affecter</button></div></form></section>` : ''}
  </section>`);

  const reload = () => dossier(main, { id });
  const $ = (q) => main.querySelector(q);
  if ($('#withdraw')) $('#withdraw').onclick = async () => { if (await confirmBox('Retirer ta candidature ?', { danger: true })) { await api(`/applications/${id}/withdraw`, { method: 'POST' }).catch(fail); reload(); } };
  if ($('#send-test')) $('#send-test').onclick = async () => { await api(`/applications/${id}/send-test`, { method: 'POST' }).catch(fail); toast('Test envoyé au candidat'); reload(); };
  if ($('#start')) $('#start').onclick = async () => {
    if (!(await confirmBox(`Commencer maintenant ?${t.duration_min ? ` Tu auras ${t.duration_min} minutes.` : ''}`))) return;
    await api(`/applications/${id}/start`, { method: 'POST' }).catch(fail); reload();
  };
  if (owner && a.status === 'test' && a.started_at && t) testForm(main.querySelector('#test-zone'), a, t, reload);
  const gf = $('#gf');
  if (gf && a.can_grade && a.status === 'rendu') onSubmit(gf, async (d) => {
    const scores = t.questions.map((q, i) => Number(d[`s${i}`]) || 0);
    const r = await api(`/applications/${id}/grade`, { method: 'POST', body: { scores, comment: d.comment } });
    toast(`Note : ${r.final_score}/${r.max_score}${r.passed === true ? ' · réussi' : r.passed === false ? ' · sous le seuil' : ''}`); reload();
  });
  const df = $('#df');
  if (df) df.addEventListener('submit', async (e) => {
    e.preventDefault();
    const decision = e.submitter ? e.submitter.value : 'accepte';
    const d = Object.fromEntries(new FormData(df));
    if (decision === 'refuse' && !d.reason) return toast('Indique le motif du refus', 'bad');
    if (!(await confirmBox(decision === 'accepte' ? 'Accepter et affecter ce ninja au bataillon ?' : 'Refuser cette candidature ?', { danger: decision === 'refuse' }))) return;
    try { await api(`/applications/${id}/decide`, { method: 'POST', body: { decision, reason: d.reason, force: !!d.force } }); toast('Décision enregistrée'); reload(); } catch (err) { fail(err); }
  });
}

function testForm(zone, a, t, done) {
  const key = `kunren-test-${a.id}`;
  const saved = JSON.parse(localStorage.getItem(key) || '[]');
  mount(zone, html`<form class="form test-form" id="tf">
    ${t.duration_min ? html`<p class="timer" id="timer"></p>` : ''}
    ${t.instructions ? html`<p class="muted">${t.instructions}</p>` : ''}
    ${t.questions.map((q, i) => html`<div class="q-block"><p><b>${i + 1}. ${q.text}</b> <small class="muted">(${q.points} pt)</small></p>
      ${q.type === 'qcm' ? html`${q.choices.map((c, j) => html`<label class="check"><input type="radio" name="q${i}" value="${j}" ${saved[i] === j ? raw('checked') : ''}><span>${c}</span></label>`)}`
    : html`<textarea name="q${i}" rows="4" maxlength="5000">${saved[i] || ''}</textarea>`}</div>`)}
    <div class="actions"><button class="btn primary" type="submit">Rendre ma copie</button></div></form>`);
  const f = zone.querySelector('#tf');
  const read = () => t.questions.map((q, i) => {
    if (q.type === 'qcm') { const c = f.querySelector(`[name=q${i}]:checked`); return c ? Number(c.value) : null; }
    return f.querySelector(`[name=q${i}]`).value;
  });
  f.addEventListener('input', () => localStorage.setItem(key, JSON.stringify(read())));
  const submit = async () => {
    try { const r = await api(`/applications/${a.id}/submit`, { method: 'POST', body: { answers: read() } }); localStorage.removeItem(key); toast(r.late ? 'Copie rendue (hors délai)' : 'Copie rendue'); done(); } catch (err) { fail(err); }
  };
  f.addEventListener('submit', async (e) => { e.preventDefault(); if (await confirmBox('Rendre ta copie ? Tu ne pourras plus la modifier.')) submit(); });
  if (t.duration_min) {
    const endAt = new Date(a.started_at).getTime() + t.duration_min * 60000;
    const el = zone.querySelector('#timer');
    const tick = () => {
      if (!document.body.contains(el)) return clearInterval(iv);
      const left = Math.max(0, endAt - Date.now());
      el.textContent = `⏳ ${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')} restantes`;
      el.classList.toggle('urgent', left < 120000);
      if (left <= 0) { clearInterval(iv); submit(); }
    };
    const iv = setInterval(tick, 1000); tick();
  }
}

// ── Dossiers à traiter ───────────────────────────────────────────────────
export async function manage(main, { query }) {
  const closed = query.vue === 'clos';
  const apps = await api('/applications/manage' + (closed ? '?closed=1' : ''));
  const groups = closed ? [['Dossiers clos', apps]] : [
    ['À corriger', apps.filter((a) => a.status === 'rendu' && a.can_grade && a.final_score == null)],
    ['À décider', apps.filter((a) => a.can_decide && (a.status === 'en_attente' || (a.status === 'rendu' && a.final_score != null)))],
    ['Test en cours chez le candidat', apps.filter((a) => a.status === 'test')],
  ];
  mount(main, html`<section class="page">
    <header class="page-head"><div><h1>Recrutement</h1><p class="muted">Candidatures, convocations, correction des tests (correcteur désigné : ${state.meta.settings.testCorrector}).</p></div>
      <div class="row">${can('test.manage') || leads().length ? html`<a class="btn ghost" href="#/tests">Tests écrits</a>` : ''}${can('scouting.review') ? html`<a class="btn ghost" href="#/reperage">Parchemin</a>` : ''}</div></header>
    ${tabs([{ key: 'ouverts', label: 'En cours', href: '#/recrutement' }, { key: 'clos', label: 'Clos', href: '#/recrutement?vue=clos' }], closed ? 'clos' : 'ouverts')}
    ${groups.map(([title, list]) => html`<section class="card mt"><h2>${title} <span class="count">${list.length}</span></h2>
      ${list.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Ninja</th><th>Bataillon</th><th>Origine</th><th>Test</th><th>Statut</th><th>Mis à jour</th></tr></thead>
      <tbody>${list.map((a) => html`<tr class="clickable" data-href="#/candidatures/${a.id}"><td>${avatar(a, 24)} ${a.char_name || a.display_name} <small class="muted">${a.grade || ''}</small></td><td>${a.battalion}</td>
        <td>${a.origin}</td><td>${a.final_score != null ? `${a.final_score}/${a.max_score}` : a.auto_score != null ? `QCM ${a.auto_score}/${a.max_score}` : a.test_title ? '—' : 'sans test'}</td><td>${status(a.status)}</td><td class="small">${ago(a.updated_at)}</td></tr>`)}</tbody></table></div>` : empty('Rien ici.')}</section>`)}
  </section>`);
  on(main, 'click', 'tr[data-href]', (e, tr) => { location.hash = tr.dataset.href; });
}

// ── Parchemin de repérage ────────────────────────────────────────────────
const SCOUT = ['signale', 'reetude', 'convoque', 'accepte', 'refuse'];
export async function scouting(main, { query }) {
  const [rows, bats] = await Promise.all([api('/scouting'), api('/battalions')]);
  const special = bats.filter((b) => b.kind === 'special');
  const review = can('scouting.review');
  const filter = query.statut || '';
  const fb = query.bataillon || '';
  const list = rows.filter((r) => (!filter || r.status === filter) && (!fb || r.targets.includes(Number(fb))));
  const bname = (id) => (special.find((b) => b.id === id) || {}).name || `#${id}`;
  mount(main, html`<section class="page">
    <header class="page-head"><div><h1>Parchemin de repérage <span class="kanji-inline">巻物</span></h1><p class="muted">${review ? 'Les instructeurs signalent les ninjas prometteurs. Réétudie les dossiers puis convoque au test.' : 'Signale les ninjas qui se distinguent pendant tes séances.'}</p></div>
      <button class="btn primary" id="new">Signaler un ninja</button></header>
    <div class="filters"><select id="st"><option value="">Tous les statuts</option>${options(SCOUT, filter, { label: (s) => STATUS_LABEL[s] })}</select>
      <select id="bt"><option value="">Tous les bataillons visés</option>${options(special, fb, { value: (b) => b.id, label: (b) => b.name })}</select></div>
    <div class="scroll-list">${list.length ? list.map((r) => html`<article class="scroll-item status-${r.status}">
      <header class="row between wrap"><span class="row">${avatar(r, 40)}<span><a href="#/ninjas/${r.user_id}"><b>${r.char_name || r.display_name}</b></a><br><small class="muted">${r.grade || ''}${r.clan ? ' · ' + r.clan : ''} · ${r.battalions || 'sans bataillon'}</small></span></span>
        <span class="row">${natures(r.chakra)}${status(r.status)}</span></header>
      <p>${r.comment}</p>${r.strengths ? html`<p class="small"><b>Points forts :</b> ${r.strengths}</p>` : ''}
      <p class="small muted">Signalé par ${r.author || '—'} · ${ago(r.created_at)} · Visé : ${r.targets.map(bname).join(', ') || '—'}</p>
      ${review ? html`<div class="row wrap">
        ${r.status === 'signale' ? html`<button class="btn small ghost" data-st="reetude" data-id="${r.id}">Mettre en réétude</button>` : ''}
        ${['signale', 'reetude'].includes(r.status) ? html`<button class="btn small primary" data-convoke="${r.id}">Convoquer au test</button><button class="btn small danger" data-st="refuse" data-id="${r.id}">Écarter</button>` : ''}
      </div>` : ''}</article>`) : empty('Le parchemin est vide.', '巻')}</div>
  </section>`);
  const go = (p) => { location.hash = '#/reperage?' + new URLSearchParams(Object.fromEntries(Object.entries({ statut: filter, bataillon: fb, ...p }).filter(([, v]) => v))); };
  main.querySelector('#st').onchange = (e) => go({ statut: e.target.value });
  main.querySelector('#bt').onchange = (e) => go({ bataillon: e.target.value });
  main.querySelector('#new').onclick = () => scoutForm(null, null);
  const reload = () => scouting(main, { query });
  on(main, 'click', '[data-st]', async (e, b) => { await api(`/scouting/${b.dataset.id}`, { method: 'PATCH', body: { status: b.dataset.st } }).catch(fail); reload(); });
  on(main, 'click', '[data-convoke]', (e, b) => {
    const r = rows.find((x) => String(x.id) === b.dataset.convoke);
    const m = modal(`Convoquer ${r.char_name || r.display_name}`, html`<form class="form" id="cf">
      <label class="field"><span>Bataillon</span><select name="battalion_id" data-num required>${options(special, r.targets[0], { value: (x) => x.id, label: (x) => x.name })}</select></label>
      <label class="field"><span>Message</span><textarea name="message" rows="3" placeholder="Tu as été remarqué pendant…"></textarea></label>
      <p class="muted small">Si le bataillon a un test actif, il est envoyé tout de suite au ninja.</p>
      <div class="actions"><button class="btn primary" type="submit">Convoquer</button></div></form>`);
    onSubmit(m.el.querySelector('#cf'), async (d) => { const res = await api(`/scouting/${r.id}`, { method: 'PATCH', body: { status: 'convoque', ...d } }); m.close(); toast('Convocation envoyée'); location.hash = `#/candidatures/${res.application}`; });
  });
}

// ── Éditeur de tests écrits ──────────────────────────────────────────────
export async function tests(main) {
  const [list, bats] = await Promise.all([api('/tests'), api('/battalions')]);
  const allowed = bats.filter((b) => b.kind === 'special' && (can('test.manage') || leads().includes(b.id)));
  mount(main, html`<section class="page">
    <header class="page-head"><div><h1>Tests écrits</h1><p class="muted">Un questionnaire par bataillon spécialisé : QCM corrigés automatiquement, questions ouvertes corrigées à la main.</p></div>
      ${allowed.length ? html`<button class="btn primary" id="new">Nouveau test</button>` : ''}</header>
    ${list.length ? html`<div class="stack">${list.map((t) => html`<article class="card row between"><span><b>${t.title}</b><br><small class="muted">${t.battalion} · ${t.questions.length} question(s) · ${t.duration_min ? t.duration_min + ' min' : 'sans limite'} · ${t.deadline_days} j pour rendre · seuil ${t.pass_score} %</small></span>
      <span class="row">${t.active ? pill('Actif', 'ok') : pill('Archivé')}<button class="btn small ghost" data-edit="${t.id}">Modifier</button></span></article>`)}</div>` : empty('Aucun test pour l\'instant.')}
  </section>`);
  const reload = () => tests(main);
  const n = main.querySelector('#new');
  if (n) n.onclick = () => testEditor(null, allowed, reload);
  on(main, 'click', '[data-edit]', (e, b) => testEditor(list.find((t) => String(t.id) === b.dataset.edit), allowed, reload));
}

function testEditor(t, bats, done) {
  let qs = t ? JSON.parse(JSON.stringify(t.questions)) : [{ type: 'qcm', text: '', choices: ['', ''], answer: 0, points: 1 }];
  const m = modal(t ? 'Modifier le test' : 'Nouveau test écrit', html`<form class="form" id="tf">
    <div class="grid-2">
      <label class="field"><span>Bataillon</span><select name="battalion_id" data-num ${t ? 'disabled' : ''}>${options(bats, t && t.battalion_id, { value: (b) => b.id, label: (b) => b.name })}</select></label>
      <label class="field"><span>Titre</span><input name="title" required value="${t ? t.title : ''}"></label>
    </div>
    <label class="field"><span>Consignes</span><textarea name="instructions" rows="2">${t ? t.instructions || '' : ''}</textarea></label>
    <div class="grid-3">
      <label class="field"><span>Durée (min, vide = libre)</span><input type="number" name="duration_min" data-num min="1" value="${t ? t.duration_min ?? '' : 30}"></label>
      <label class="field"><span>Jours pour rendre</span><input type="number" name="deadline_days" data-num min="1" value="${t ? t.deadline_days : 7}"></label>
      <label class="field"><span>Seuil de réussite (%)</span><input type="number" name="pass_score" data-num min="0" max="100" value="${t ? t.pass_score : 50}"></label>
    </div>
    <label class="check"><input type="checkbox" name="active" ${!t || t.active ? raw('checked') : ''}><span>Test actif (remplace le test actif actuel du bataillon)</span></label>
    <h3>Questions</h3><div id="qs"></div>
    <div class="row"><button type="button" class="btn ghost small" data-addq="qcm">+ QCM</button><button type="button" class="btn ghost small" data-addq="ouverte">+ Question ouverte</button></div>
    <div class="actions"><button class="btn ghost" type="button" data-close>Annuler</button><button class="btn primary" type="submit">Enregistrer</button></div></form>`, { wide: true });
  const box = m.el.querySelector('#qs');
  const sync = () => {
    box.querySelectorAll('.q-edit').forEach((el, i) => {
      const q = qs[i];
      q.text = el.querySelector('[data-text]').value; q.points = Number(el.querySelector('[data-points]').value) || 0;
      if (q.type === 'qcm') { q.choices = [...el.querySelectorAll('[data-choice]')].map((c) => c.value); const r = el.querySelector('[data-answer]:checked'); q.answer = r ? Number(r.value) : 0; }
    });
  };
  const draw = () => {
    mount(box, html`${qs.map((q, i) => html`<div class="q-edit" data-i="${i}"><div class="row between"><b>Question ${i + 1} · ${q.type === 'qcm' ? 'QCM' : 'ouverte'}</b>
      <span class="row"><label class="field inline"><span>Points</span><input type="number" data-points min="0" max="100" value="${q.points}"></label><button type="button" class="icon-btn" data-delq="${i}">✕</button></span></div>
      <textarea data-text rows="2" placeholder="Énoncé">${q.text}</textarea>
      ${q.type === 'qcm' ? html`${q.choices.map((c, j) => html`<div class="row"><input type="radio" name="ans${i}" data-answer value="${j}" ${q.answer === j ? raw('checked') : ''} title="Bonne réponse"><input data-choice class="grow" value="${c}" placeholder="Choix ${j + 1}"><button type="button" class="icon-btn" data-delc="${i}:${j}">✕</button></div>`)}
        <button type="button" class="link" data-addc="${i}">+ ajouter un choix</button><small class="muted"> (coche la bonne réponse)</small>` : ''}</div>`)}`);
  };
  draw();
  on(m.el, 'click', '[data-addq]', (e, b) => { sync(); qs.push(b.dataset.addq === 'qcm' ? { type: 'qcm', text: '', choices: ['', ''], answer: 0, points: 1 } : { type: 'ouverte', text: '', points: 3 }); draw(); });
  on(m.el, 'click', '[data-delq]', (e, b) => { sync(); qs.splice(Number(b.dataset.delq), 1); draw(); });
  on(m.el, 'click', '[data-addc]', (e, b) => { sync(); qs[Number(b.dataset.addc)].choices.push(''); draw(); });
  on(m.el, 'click', '[data-delc]', (e, b) => { sync(); const [i, j] = b.dataset.delc.split(':').map(Number); qs[i].choices.splice(j, 1); if (qs[i].answer >= qs[i].choices.length) qs[i].answer = 0; draw(); });
  onSubmit(m.el.querySelector('#tf'), async (d) => {
    sync();
    const body = { ...d, questions: qs, battalion_id: t ? t.battalion_id : d.battalion_id };
    if (t) await api(`/tests/${t.id}`, { method: 'PUT', body }); else await api('/tests', { method: 'POST', body });
    m.close(); toast('Test enregistré'); done();
  });
}
export { checks, userLink };
