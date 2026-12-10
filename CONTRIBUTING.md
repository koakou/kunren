# Contribuer à Kunren

1. `npm install` puis `npm run demo` : le site démarre avec des données de test (mot de passe `konoha123`).
2. Le serveur se relance tout seul avec `npm run dev`.
3. Avant d'envoyer : `npm test`.

**Où mettre quoi**
- Une nouvelle règle métier : `src/core.js` ou la route concernée dans `src/routes/`.
- Une nouvelle colonne : `src/db.js` (ajoute-la avec `ALTER TABLE` dans une migration si la base existe déjà).
- Une nouvelle page : `public/js/pages/`, puis la route dans `public/js/app.js`.
- Un nouveau droit : `src/perms.js` (il apparaît automatiquement dans Administration → Droits).

**Style** : 2 espaces, textes de l'interface en français, toute action sensible appelle `audit()`.
