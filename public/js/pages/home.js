import { api, state, html, mount, isNinja, fmtDateTime, fmtDate, fmtTime, batTag, status, empty, nl2br, ago, toast, fail, on } from '../lib.js';

function steps(me) {
  const st = !me ? 0 : isNinja() ? 4 : me.fiche_status === 'a_valider' ? 2 : me.char_name && me.chakra.length ? 1 : 1;
  const items = ['Connexion', 'Fiche personnelle', 'Validation', 'Bataillon'];
  return html`<ol class="steps">${items.map((s, i) => html`<li class="${i < st ? 'done' : i === st ? 'now' : ''}"><span>${i + 1}</span>${s}</li>`)}</ol>`;
}

export async function render(main) {
  const s = state.meta.settings; const me = state.me;
  const [events, bats, dash] = await Promise.all([
    api('/events?kind=cours'), api('/battalions'), me ? api('/me/dashboard') : null,
  ]);
  const next = events.filter((e) => e.status === 'prevu').slice(0, 6);
  let cta;
  if (!me) cta = html`<p>Connecte-toi, crée ta fiche, et rejoins l'armée de ${s.village}.</p><div class="row"><a class="btn primary" href="#/connexion">Se connecter</a><a class="btn ghost" href="#/cours">Voir les cours ouverts</a></div>`;
  else if (!isNinja()) {
    cta = me.fiche_status === 'a_valider'
      ? html`<p>Ta fiche est <b>en attente de validation</b>. En attendant, tu peux suivre les cours ouverts.</p><a class="btn primary" href="#/cours">Voir les cours</a>`
      : me.fiche_status === 'refuse'
        ? html`<p>Ta fiche a été refusée : ${me.fiche_reason}. Corrige-la et renvoie-la.</p><a class="btn primary" href="#/fiche">Modifier ma fiche</a>`
        : html`<p>Crée ta fiche personnelle : nom, clan, nature de chakra et voie. Un administrateur la valide ensuite.</p><a class="btn primary" href="#/fiche">Créer ma fiche</a>`;
  } else cta = html`<p>Bon retour, <b>${me.char_name || me.display_name}</b>. ${dash.upcoming.length ? `Prochain rendez-vous : ${dash.upcoming[0].title}, ${fmtDateTime(dash.upcoming[0].starts_at)}.` : 'Aucun cours prévu : choisis-en un.'}</p><div class="row"><a class="btn primary" href="#/cours">Trouver un cours</a><a class="btn ghost" href="#/fiche">Ma fiche</a></div>`;

  mount(main, html`
  <section class="hero">
    <div class="hero-text">
      <p class="eyebrow">${s.village} · Armée du village</p>
      <h1>${s.siteName}<span class="kanji">訓練</span></h1>
      <p class="lead">${s.welcomeText}</p>
      ${steps(me)}
      <div class="hero-cta">${cta}</div>
    </div>
    <div class="hero-art" aria-hidden="true"><div class="leaf"></div><span>火</span></div>
  </section>

  ${dash && dash.mobilizations.some((m) => m.response === 'en_attente') ? html`
  <section class="alert-war">
    <b>🔴 Mobilisation en cours</b>
    ${dash.mobilizations.filter((m) => m.response === 'en_attente').map((m) => html`<div class="row between"><span>${m.name} · ${fmtDateTime(m.starts_at)}</span>
      <span class="row"><button class="btn small primary" data-respond="${m.id}" data-r="present">Je serai présent</button><button class="btn small ghost" data-respond="${m.id}" data-r="absent">Absent</button><a class="btn small ghost" href="#/operations/${m.id}">Détails</a></span></div>`)}
  </section>` : ''}

  <div class="grid-2">
    ${dash ? html`
    <section class="card">
      <header class="card-head"><h2>Mes prochains rendez-vous</h2><a href="#/calendrier">Calendrier</a></header>
      ${dash.upcoming.length ? html`<ul class="list">${dash.upcoming.map((e) => html`<li><a href="#/evenements/${e.id}"><b>${e.title}</b><small>${fmtDateTime(e.starts_at)}${e.location ? ' · ' + e.location : ''}</small></a>${e.reg_status === 'attente' ? status('attente') : ''}</li>`)}</ul>` : empty('Aucune inscription à venir.')}
    </section>
    <section class="card">
      <header class="card-head"><h2>Mes bataillons</h2><a href="#/bataillons">Annuaire</a></header>
      ${dash.battalions.length ? html`<div class="tags">${dash.battalions.map(batTag)}</div>` : empty(isNinja() ? 'Pas encore d\'affectation.' : 'L\'affectation se fait après validation de ta fiche.')}
      ${dash.applications.length ? html`<h3 class="mt">Mes dossiers en cours</h3><ul class="list">${dash.applications.map((a) => html`<li><a href="#/candidatures/${a.id}"><b>${a.battalion}</b><small>${a.origin === 'convocation' ? 'Convocation' : 'Candidature'}${a.test_deadline && a.status === 'test' ? ' · test avant le ' + fmtDate(a.test_deadline) : ''}</small></a>${status(a.status)}</li>`)}</ul>` : ''}
    </section>` : ''}
    <section class="card">
      <header class="card-head"><h2>Cours ouverts</h2><a href="#/cours">Tout voir</a></header>
      ${next.length ? html`<ul class="list">${next.map((e) => html`<li><a href="#/evenements/${e.id}"><b>${e.title}</b><small>${fmtDate(e.starts_at)} · ${fmtTime(e.starts_at)} · ${e.instructor || '—'}</small></a>
        <span class="muted small">${e.capacity ? `${e.registered}/${e.capacity}` : `${e.registered} inscrit(s)`}</span></li>`)}</ul>` : empty('Aucun cours programmé pour le moment.')}
    </section>
    <section class="card">
      <header class="card-head"><h2>Annonces</h2>${me ? html`<a href="#/annonces">Toutes</a>` : ''}</header>
      ${(dash ? dash.announcements : []).length ? html`${dash.announcements.slice(0, 4).map((a) => html`<article class="announce ${a.pinned ? 'pinned' : ''}"><h3>${a.pinned ? '📌 ' : ''}${a.title}</h3><p class="muted small">${a.battalion || 'Annonce générale'} · ${a.author || ''} · ${ago(a.created_at)}</p>${a.body ? html`<p>${nl2br(a.body)}</p>` : ''}</article>`)}`
    : empty(me ? 'Aucune annonce.' : 'Connecte-toi pour voir les annonces.')}
    </section>
  </div>

  <section class="mt-l">
    <header class="section-head"><h2>Les bataillons</h2><a href="#/bataillons">Annuaire complet</a></header>
    <div class="bat-grid">${bats.slice(0, 8).map((b) => html`<a class="bat-card" href="#/bataillons/${b.id}" style="--c:${b.color}">
      <span class="bat-kind">${b.kind === 'base' ? 'Bataillon de base' : 'Spécialisé'}</span><b>${b.name}</b>
      <small>${b.members != null ? `${b.members} membre(s)` : ''}${b.chief ? ` · Chef : ${b.chief}` : ''}</small></a>`)}</div>
  </section>`);

  on(main, 'click', '[data-respond]', async (e, b) => {
    try { await api(`/operations/${b.dataset.respond}/respond`, { method: 'POST', body: { response: b.dataset.r } }); toast('Réponse enregistrée'); render(main); } catch (err) { fail(err); }
  });
}
