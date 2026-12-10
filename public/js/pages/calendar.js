// Calendrier mensuel des cours, entraînements et opérations, avec abonnement .ics.
import { api, state, html, mount, options, fmtTime, toast, fail, modal, isNinja } from '../lib.js';

const DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

export async function render(main, { query }) {
  const base = query.mois ? new Date(query.mois + '-01T12:00:00') : new Date();
  const y = base.getFullYear(); const mo = base.getMonth();
  const first = new Date(y, mo, 1); const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  const daysIn = new Date(y, mo + 1, 0).getDate();
  const nCells = Math.ceil((((first.getDay() + 6) % 7) + daysIn) / 7) * 7;
  const end = new Date(start); end.setDate(start.getDate() + nCells);
  const bat = query.bataillon || '';
  const [events, bats, ops] = await Promise.all([
    api(`/events?from=${start.toISOString()}&to=${end.toISOString()}${bat ? '&battalion=' + bat : ''}`),
    api('/battalions'),
    isNinja() ? api('/operations').catch(() => []) : [],
  ]);
  const mine = query.moi === '1';
  const list = events.filter((e) => !mine || e.my_status || (state.me && state.me.battalions.includes(e.battalion_id)));
  const byDay = new Map();
  const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  for (const e of list) { const k = key(new Date(e.starts_at)); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push({ ...e, type: 'ev' }); }
  for (const o of ops) if (o.starts_at) { const k = key(new Date(o.starts_at)); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push({ ...o, type: 'op' }); }
  const m = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const prev = new Date(y, mo - 1, 1); const next = new Date(y, mo + 1, 1);
  const q = (extra) => `#/calendrier?${new URLSearchParams({ mois: m(base), ...(bat ? { bataillon: bat } : {}), ...(mine ? { moi: '1' } : {}), ...extra })}`;
  const today = key(new Date());
  const cells = [];
  for (let i = 0; i < nCells; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const items = (byDay.get(key(d)) || []).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    cells.push(html`<div class="cal-cell ${d.getMonth() !== mo ? 'out' : ''} ${key(d) === today ? 'today' : ''}">
      <span class="cal-day">${d.getDate()}</span>
      ${items.slice(0, 4).map((e) => (e.type === 'op'
    ? html`<a class="cal-ev op" href="#/operations/${e.id}">⚔ ${e.name}</a>`
    : html`<a class="cal-ev ${e.my_status ? 'mine' : ''}" style="--c:${e.battalion_color || 'var(--accent)'}" href="#/evenements/${e.id}" title="${e.title}">${fmtTime(e.starts_at)} ${e.title}</a>`))}
      ${items.length > 4 ? html`<span class="muted small">+${items.length - 4}</span>` : ''}</div>`);
  }
  mount(main, html`<section class="page">
    <header class="page-head"><div><h1>Calendrier</h1><p class="muted">Cours, entraînements de bataillon et opérations.</p></div>
      ${state.me ? html`<button class="btn ghost" id="ics">📅 S'abonner depuis mon agenda</button>` : ''}</header>
    <div class="cal-bar">
      <div class="row"><a class="btn ghost small" href="${q({ mois: m(prev) })}">‹</a><h2 class="cal-title">${first.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</h2><a class="btn ghost small" href="${q({ mois: m(next) })}">›</a>
        <a class="btn ghost small" href="#/calendrier">Aujourd'hui</a></div>
      <div class="row"><select id="cal-bat"><option value="">Tous les bataillons</option>${options(bats, bat, { value: (b) => b.id, label: (b) => b.name })}</select>
        ${state.me ? html`<label class="check"><input type="checkbox" id="cal-me" ${mine ? 'checked' : ''}><span>Seulement les miens</span></label>` : ''}</div>
    </div>
    <div class="cal">${DAYS.map((d) => html`<div class="cal-head">${d}</div>`)}${cells}</div>
    <div class="cal-agenda">${list.filter((e) => new Date(e.starts_at) >= new Date(new Date().toDateString())).slice(0, 30).map((e) => html`<a class="agenda-row" href="#/evenements/${e.id}" style="--c:${e.battalion_color || 'var(--accent)'}"><b>${new Date(e.starts_at).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} · ${fmtTime(e.starts_at)}</b><span>${e.title}</span></a>`)}</div>
  </section>`);
  main.querySelector('#cal-bat').onchange = (e) => { location.hash = q({ bataillon: e.target.value }).replace(/bataillon=&?/, ''); };
  const me = main.querySelector('#cal-me');
  if (me) me.onchange = () => { const p = new URLSearchParams({ mois: m(base), ...(bat ? { bataillon: bat } : {}) }); if (me.checked) p.set('moi', '1'); location.hash = '#/calendrier?' + p; };
  const ics = main.querySelector('#ics');
  if (ics) ics.onclick = async () => {
    try {
      const { url } = await api('/me/calendar');
      const box = modal('Abonnement au calendrier', html`<p>Copie ce lien dans Google Agenda (« Autres agendas › À partir de l'URL »), Outlook ou ton téléphone. Tes cours et entraînements s'y ajouteront tout seuls.</p>
        <div class="row"><input readonly value="${url}" id="ics-url" class="grow"><button class="btn primary" id="copy">Copier</button></div>
        <p class="muted small mt">Ce lien est personnel. <button class="link" id="reset">Générer un nouveau lien</button> si tu l'as partagé par erreur.</p>`);
      box.el.querySelector('#copy').onclick = () => { navigator.clipboard.writeText(url).then(() => toast('Lien copié')); };
      box.el.querySelector('#reset').onclick = async () => { const r = await api('/me/calendar?reset=1'); box.el.querySelector('#ics-url').value = r.url; toast('Nouveau lien créé'); };
    } catch (e) { fail(e); }
  };
}
