<div align="center">

<img src="public/img/favicon.svg" width="84" alt="Kunren">

# Kunren 訓練

**La plateforme des bataillons de Konoha pour le RP Zenkai (Nanos World)**

Cours ouverts, entraînements de bataillon, évaluations de F à SS, parchemin de repérage,
tests écrits, mobilisation de guerre et opérations de capture, avec un panel différent pour chaque rôle.

![Node](https://img.shields.io/badge/Node.js-22.13%2B-3c873a?logo=node.js&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-intégré-0f80cc?logo=sqlite&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-black?logo=express)
![Discord](https://img.shields.io/badge/Connexion-Discord-5865f2?logo=discord&logoColor=white)
![Tests](https://img.shields.io/badge/tests-17%20passent-3fbf86)
![Licence](https://img.shields.io/badge/licence-MIT-f47c20)

<img src="docs/screenshots/accueil.png" alt="Accueil de Kunren" width="900">

</div>

---

## Sommaire

- [Pourquoi Kunren](#pourquoi-kunren)
- [Fonctionnalités](#fonctionnalités)
- [Captures d'écran](#captures-décran)
- [Démarrage rapide](#démarrage-rapide)
- [Configuration (« À REMPLIR »)](#configuration--à-remplir-)
- [Connexion Discord](#connexion-discord)
- [Rôles et droits](#rôles-et-droits)
- [Le cycle d'un ninja](#le-cycle-dun-ninja)
- [Mise en ligne](#mise-en-ligne)
- [Architecture](#architecture)
- [API](#api)
- [Tests](#tests)
- [Feuille de route](#feuille-de-route)

## Pourquoi Kunren

Après l'académie, les genin n'ont rien à faire, les chunin et tokubetsu se perdent, et l'armée part en guerre
en sélectionnant les clans un par un. Kunren donne à **chaque ninja un bataillon**, une activité régulière
(cours, entraînements, évaluations) et un chemin clair vers les **bataillons spécialisés** : médical, natures de
chakra, capture, guerre, fumigènes et repli. Le commandement mobilise ensuite **des bataillons entiers en un clic**,
avec une rotation qui répartit la charge.

## Fonctionnalités

| Domaine | Ce que fait le site |
|---|---|
| **Comptes** | Identifiant + mot de passe et/ou **Discord OAuth2** (réservé aux membres du serveur), rôles Discord synchronisés vers le site |
| **Fiche personnelle** | Nom, clan, grade (Genin → Kage), nature de chakra (2 à partir de TKJ), voie (Taijutsu, Kenjutsu lame simple/double/lourde…), Kekkei Genkai, histoire. Soumise puis **validée par un admin** |
| **Bataillons** | 4 bataillons de base + spécialisés, créés/renommés/fusionnés/fermés/**supprimés** depuis l'interface. Effectif max, chef, visibilité (publique, membres, confidentielle), conditions (grade, nature, cours) |
| **Affectation** | **Automatique** au bataillon de base le moins rempli dès la validation, modifiable à tout moment par un admin, avec historique (qui, quand, pourquoi) et notification |
| **Cours et entraînements** | Catalogue officiel ou communautaire, séances datées, **récurrence hebdomadaire**, places limitées, **liste d'attente** automatique, séances réservées aux membres |
| **Évaluations** | Présences en un clic, **notes F → SS**, remarques, XP auto (bonus selon la note), validation du cours → éligibilité, promotion ou accès ninja |
| **Repérage** | Parchemin numérique : signalé → réétude → convoqué → accepté/refusé |
| **Candidatures et tests** | Candidature spontanée (si conditions remplies) ou convocation, **test écrit en ligne** (QCM auto-corrigés + questions ouvertes, chrono, date limite), correcteur désigné, refus toujours motivé |
| **Opérations** | Guerre, capture (suivi de la cible), mission. **Mobilisation de bataillons entiers**, rotation suggérée, confirmations de présence, rôles et moyens (dons héréditaires), compte rendu, distinctions |
| **Escouades** | Captures de drapeau et petites missions, rattachées à un bataillon ou mixtes |
| **Vie du village** | Annonces générales/par bataillon, notifications dans le site, webhook Discord, calendrier mensuel + **abonnement .ics**, classement ninjas/bataillons/escouades, distinctions automatiques |
| **Administration** | Tableau de bord, fiches à valider, **matrice des droits modifiable**, onglet **Catégories** pour gérer sans code grades, natures, voies, spécialités, notes, **catégories de cours** et **types d'opération** (ajout, renommage propagé aux fiches, ordre, suppression avec remplacement), clans, journal d'audit, exports CSV, sauvegardes, mode maintenance |

## Captures d'écran

| Évaluation d'une séance (F → SS) | Mobilisation et rotation |
|---|---|
| ![Évaluation](docs/screenshots/evaluation.png) | ![Opération](docs/screenshots/operation.png) |
| **Parchemin de repérage** | **Dossier de candidature et test écrit** |
| ![Repérage](docs/screenshots/reperage.png) | ![Dossier](docs/screenshots/dossier.png) |
| **Bataillons** | **Administration** |
| ![Bataillons](docs/screenshots/bataillons.png) | ![Administration](docs/screenshots/administration.png) |
| **Matrice des droits** | **Calendrier** |
| ![Droits](docs/screenshots/droits.png) | ![Calendrier](docs/screenshots/calendrier.png) |
| **Catégories modifiables sans code** | **Suppression d'un bataillon (confirmation par le nom)** |
| ![Catégories](docs/screenshots/categories.png) | ![Suppression](docs/screenshots/suppression-bataillon.png) |
| **Fiche ninja** | **Thème clair** |
| ![Fiche](docs/screenshots/fiche.png) | ![Thème clair](docs/screenshots/bataillon-clair.png) |

<p align="center"><img src="docs/screenshots/mobile.png" width="260" alt="Mobile"> &nbsp; <img src="docs/screenshots/mobile-cours.png" width="260" alt="Mobile, cours"></p>

## Démarrage rapide

Il faut **Node.js 22.13 ou plus récent** (la base SQLite est intégrée à Node : rien à compiler, ça marche aussi sous Windows).

```bash
git clone https://github.com/TON-PSEUDO/kunren.git
cd kunren
npm install
cp .env.example .env        # sous Windows : copy .env.example .env
npm run demo                # lance le site avec des données de démonstration
```

Ouvre **http://localhost:3000**. Tous les comptes de démonstration ont le mot de passe `konoha123` :

| Compte | Rôle | Ce qu'il permet de voir |
|---|---|---|
| `kage` | Administrateur | Tout, dont réglages et droits |
| `commandant` | Commandement | Mobilisation, recrutement, journal |
| `chefmedic` | Cheffe du bataillon médical + instructrice | Studio, évaluations, gestion du bataillon |
| `instructeur` | Instructeur | Studio, repérage |
| `evaluatrice` | Évaluatrice + instructrice | Présences et notes, correction |
| `haru`, `yuki`, `taro`, `choro`, `rin` | Ninjas | Panel joueur |
| `visiteur` | Visiteur (fiche en attente) | Espace libre |

Pour un vrai lancement : `SEED_DEMO=false` dans `.env`, puis `npm start`.

## Configuration (« À REMPLIR »)

Tout ce que tu dois adapter est marqué **`⚠ À REMPLIR`** dans [`.env.example`](.env.example) et [`config.js`](config.js).
L'onglet **Administration → Outils** affiche en direct ce qui reste à renseigner.

| Variable | Rôle |
|---|---|
| `BASE_URL` | Adresse publique du site (ex. `https://kunren.mondomaine.fr`) |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | Premier compte administrateur, créé au démarrage |
| `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` | Application Discord (connexion) |
| `DISCORD_GUILD_ID` | Serveur Zenkai : seuls ses membres peuvent se connecter |
| `ADMIN_DISCORD_IDS` | Identifiants Discord qui deviennent admin |
| `ROLE_MAP` | Rôles Discord → rôles, bataillons, natures ou grades du site |
| `DISCORD_WEBHOOK_URL` | Salon où partent annonces, nouveaux cours, rappels et mobilisations |

Ensuite, presque tout se règle **sans toucher au code** :

- **Administration → Catégories** : grades, natures de chakra, voies, spécialités, échelle de notes, catégories de cours,
  types d'opération (avec ou sans suivi de cible). Renommer un élément met à jour toutes les fiches qui l'utilisent ;
  supprimer un élément utilisé demande par quoi le remplacer.
- **Administration → Bataillons** : créer, modifier, fusionner, fermer ou supprimer un bataillon.
- **Administration → Réglages** : XP, règle d'affectation, correcteur des tests, nombre maximal de bataillons spécialisés, Discord, maintenance.

## Connexion Discord

1. Va sur <https://discord.com/developers/applications>, crée une application, onglet **OAuth2**.
2. Ajoute l'URL de redirection : `{BASE_URL}/api/auth/discord/callback`.
3. Copie l'identifiant client et le secret dans `.env`.
4. Mets l'identifiant du serveur Zenkai dans `DISCORD_GUILD_ID` (mode développeur → clic droit sur le serveur → Copier l'identifiant).
5. Fais correspondre les rôles Discord avec `ROLE_MAP` :

```env
# idRole:type:valeur   (type = role | battalion | chakra | grade)
ROLE_MAP=111111:role:ninja,222222:battalion:Bataillon médical,333333:chakra:Katon,444444:grade:Chunin
```

À chaque connexion, le site relit les rôles Discord du joueur et met à jour ses accès, ses natures, son grade
et ses bataillons. Un bataillon peut aussi porter directement l'identifiant d'un rôle Discord (fiche du bataillon).

## Rôles et droits

Un compte sans rôle est **visiteur** : il voit les cours ouverts, s'y inscrit et crée sa fiche.
Les rôles se cumulent. Les droits de chaque rôle se modifient dans **Administration → Droits** (les cases « selon réglage » du cahier des charges).

| Fonction | Visiteur | Ninja | Instructeur | Évaluateur | Chef | Commandement | Admin |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Voir et suivre les cours | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Fiche ninja, annuaire, candidatures | | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| Programmer des séances | | | ✔ | | ✔ (son bataillon) | ✔ | ✔ |
| Présences et notes | | | ses séances | ✔ | son bataillon | ✔ | ✔ |
| Parchemin de repérage | | | écrire | écrire | écrire | traiter | ✔ |
| Valider une candidature | | | | | son bataillon (réglage) | ✔ | ✔ |
| Corriger les tests | | | réglage | ✔ | réglage | ✔ | ✔ |
| Mobiliser des bataillons | | | | | | ✔ | ✔ |
| Modifier les affectations | | | | | | réglage | ✔ |
| Réglages, droits, bataillons | | | | | | | ✔ |

## Le cycle d'un ninja

```mermaid
flowchart LR
  A[Visiteur<br/>connexion Discord] --> B[Fiche personnelle]
  B --> C{Validation admin}
  C -->|validée| D[Bataillon de base<br/>affectation automatique]
  C -->|refusée + motif| B
  D --> E[Cours et entraînements<br/>notes F → SS, XP]
  E --> F[Parchemin de repérage]
  E --> G[Candidature spontanée]
  F --> H[Convocation]
  G --> I[Test écrit]
  H --> I
  I --> J{Décision}
  J -->|acceptée| K[Bataillon spécialisé]
  J -->|refusée + motif| E
  K --> L[Mobilisation<br/>guerre, capture, mission]
```

## Mise en ligne

Le site a besoin d'un **serveur Node qui tourne en continu** et d'un **disque persistant** pour le fichier SQLite.
Netlify ou Vercel (sites statiques) ne conviennent donc pas. Options possibles : un petit VPS, Railway ou Fly.io avec un volume,
Render avec un disque, ou même un PC qui reste allumé.

**Avec Docker :**

```bash
docker compose up -d        # le site écoute sur le port 3000, la base est dans le volume « kunren-data »
```

**Sans Docker** (VPS) : `npm ci --omit=dev`, puis `npm start` derrière un proxy HTTPS (Nginx, Caddy) avec `TRUST_PROXY=true`.
Utilise un gestionnaire de processus (pm2, systemd) pour le relancer automatiquement.

Sauvegardes : une copie de la base est faite chaque jour dans `data/backups/` (14 jours conservés),
et Administration → Outils permet de la télécharger.

## Architecture

```
kunren/
├── server.js              Point d'entrée Express : sécurité, sessions, routes, tâches de fond
├── config.js              Univers RP par défaut (grades, natures, voies, bataillons, clans)  ⚠ À REMPLIR
├── src/
│   ├── db.js              Schéma SQLite (node:sqlite), réglages, données initiales
│   ├── perms.js           Rôles et permissions par défaut
│   ├── core.js            Logique métier : sessions, droits, affectations, XP, notifications
│   ├── lists.js           Listes modifiables sans code (onglet Catégories)
│   ├── jobs.js            Rappels avant les séances, sauvegardes quotidiennes
│   ├── demo.js            Données de démonstration
│   └── routes/            auth, users, battalions, events, recruitment, operations, squads, comms, admin
├── public/                Application web sans étape de build (modules ES natifs)
│   ├── js/app.js          Routeur, menu selon les droits
│   ├── js/lib.js          API, gabarits HTML échappés, formulaires, fenêtres
│   ├── js/pages/          Une page par domaine
│   └── css/style.css      Thème nuit de Konoha + thème clair, responsive
├── test/api.test.js       Tests de bout en bout (critères du cahier des charges)
└── docs/screenshots/      Captures du README
```

**Choix techniques.** Une seule dépendance (Express). SQLite natif de Node 22 : pas de module à compiler.
Mots de passe en scrypt, sessions en base avec cookie `HttpOnly` + `SameSite=Lax`, protection CSRF par en-tête,
Content-Security-Policy stricte, limitation de débit, journal d'audit de toutes les actions sensibles.

## API

Toutes les routes sont sous `/api` et renvoient du JSON. Les requêtes d'écriture exigent l'en-tête `X-Requested-With: kunren`.

| Domaine | Routes principales |
|---|---|
| Comptes | `POST /auth/register`, `POST /auth/login`, `GET /auth/discord`, `GET /me`, `PATCH /me`, `POST /me/fiche/submit` |
| Ninjas | `GET /users`, `GET /users/:id`, `PATCH /users/:id`, `PUT /users/:id/roles`, `POST /users/:id/fiche`, `POST /users/:id/notes` |
| Bataillons | `GET /battalions`, `POST /battalions`, `POST /battalions/:id/members`, `POST /battalions/:id/merge`, `POST /battalions/:id/close`, `DELETE /battalions/:id`, `GET /rotation` |
| Cours | `GET /courses`, `DELETE /courses/:id`, `GET /events`, `POST /events`, `POST /events/:id/register`, `PUT /events/:id/participants/:user`, `POST /events/:id/validate` |
| Recrutement | `GET/POST /scouting`, `POST /applications`, `POST /applications/:id/start`, `/submit`, `/grade`, `/decide`, `GET/POST /tests` |
| Opérations | `GET/POST /operations`, `POST /operations/:id/mobilize`, `POST /operations/:id/respond` |
| Catégories | `GET /admin/lists`, `POST /admin/lists/:liste`, `PATCH /admin/lists/:liste`, `POST /admin/lists/:liste/delete`, `PUT /admin/lists/:liste/order` |
| Divers | `/squads`, `/announcements`, `/notifications`, `/leaderboard`, `/admin/*`, `GET /calendar/:token.ics` |

## Tests

```bash
npm test
```

Les 17 tests rejouent les critères de validation du cahier des charges : un visiteur crée un compte et s'inscrit,
la liste d'attente avance, la fiche validée déclenche l'affectation équilibrée, chaque rôle ne voit que son panel,
le parcours repérage → test → correction → bataillon spécialisé fonctionne, la mobilisation prévient tous les membres,
et toutes les actions sensibles sont journalisées. Ils tournent aussi sur GitHub à chaque envoi (GitHub Actions).

## Feuille de route

- [ ] Lien avec le serveur Nanos World (présence en jeu, validation automatique de certaines activités)
- [ ] Bot Discord avec commandes (`/cours`, `/inscription`, `/mobilisation`)
- [ ] Fiches publiques des personnages et journal public du village
- [ ] Import des fiches depuis Senshuken (avec l'accord de ses administrateurs)

Les idées sont les bienvenues : ouvre une *issue* avec le modèle « Idée ».

## Licence

[MIT](LICENSE). Projet de fans pour un serveur RP, sans lien avec les ayants droit de *Naruto*.
