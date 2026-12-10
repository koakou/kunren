import { api, html, mount, onSubmit, toast, state } from '../lib.js';
import { refreshMe, route } from '../app.js';

function next(query) { const n = query && query.next; return n && n.startsWith('#/') ? n : '#/'; }

export async function login(main, { query }) {
  const p = await api('/auth/providers');
  mount(main, html`<section class="page narrow">
    <div class="card auth-card">
      <div class="seal big">入</div>
      <h1>Connexion</h1>
      ${p.discord ? html`<a class="btn discord block" href="/api/auth/discord">Se connecter avec Discord</a><p class="or"><span>ou</span></p>` : ''}
      <form id="f" class="form">
        <label class="field"><span>Identifiant</span><input name="username" autocomplete="username" required></label>
        <label class="field"><span>Mot de passe</span><input name="password" type="password" autocomplete="current-password" required></label>
        <button class="btn primary block" type="submit">Entrer</button>
      </form>
      ${p.register ? html`<p class="muted center">Pas encore de compte ? <a href="#/inscription">Créer un compte</a></p>` : ''}
    </div></section>`);
  onSubmit(main.querySelector('#f'), async (d) => {
    await api('/auth/login', { method: 'POST', body: d });
    await refreshMe(); toast(`Bienvenue, ${state.me.char_name || state.me.display_name}`);
    location.hash = next(query); route();
  });
}

export async function register(main, { query }) {
  const p = await api('/auth/providers');
  mount(main, html`<section class="page narrow">
    <div class="card auth-card">
      <div class="seal big">新</div>
      <h1>Créer un compte</h1>
      <p class="muted">Le compte visiteur donne accès aux cours ouverts. Ta fiche personnelle sera ensuite validée pour rejoindre l'armée.</p>
      ${p.discord ? html`<a class="btn discord block" href="/api/auth/discord">Continuer avec Discord</a><p class="or"><span>ou</span></p>` : ''}
      ${p.register ? html`<form id="f" class="form">
        <label class="field"><span>Nom de ton personnage</span><input name="char_name" maxlength="60" placeholder="Ex : Choro Akimichi"></label>
        <label class="field"><span>Identifiant</span><input name="username" autocomplete="username" required pattern="[A-Za-z0-9._\\-]{3,32}" title="3 à 32 caractères : lettres, chiffres, . _ -"></label>
        <label class="field"><span>Mot de passe (8 caractères min.)</span><input name="password" type="password" autocomplete="new-password" minlength="8" required></label>
        <button class="btn primary block" type="submit">Créer mon compte</button>
      </form>` : html`<p>Les inscriptions par identifiant sont fermées.</p>`}
      <p class="muted center">Déjà inscrit ? <a href="#/connexion">Se connecter</a></p>
    </div></section>`);
  const f = main.querySelector('#f');
  if (f) onSubmit(f, async (d) => {
    await api('/auth/register', { method: 'POST', body: d });
    await refreshMe(); toast('Compte créé. Complète maintenant ta fiche.');
    location.hash = query && query.next ? next(query) : '#/fiche'; route();
  });
}
