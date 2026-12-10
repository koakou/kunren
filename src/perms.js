// Rôles et permissions. Les permissions de chaque rôle se modifient depuis
// l'administration (onglet « Droits ») sans toucher au code.
const ROLES = [
  { key: 'ninja', label: 'Ninja' },
  { key: 'instructeur', label: 'Instructeur' },
  { key: 'evaluateur', label: 'Évaluateur' },
  { key: 'chef', label: 'Chef de bataillon' },
  { key: 'commandement', label: 'Commandement' },
  { key: 'admin', label: 'Administrateur' },
];
// « visiteur » = compte sans aucun rôle.
const PERMS = {
  'profile.view': 'Avoir une fiche ninja',
  'battalion.view_full': 'Voir l\'annuaire complet des bataillons',
  'application.create': 'Candidater à un bataillon spécialisé',
  'event.create': 'Créer des cours et entraînements',
  'event.official': 'Publier des cours officiels (sinon communautaires)',
  'attendance.manage': 'Gérer présences et notes de n\'importe quel cours',
  'scouting.write': 'Alimenter le parchemin de repérage',
  'scouting.review': 'Traiter le parchemin de repérage',
  'battalion.manage_all': 'Gérer tous les bataillons (membres, annonces, entraînements)',
  'application.decide': 'Valider ou refuser une candidature',
  'test.grade': 'Corriger les tests écrits',
  'test.manage': 'Créer et modifier les tests écrits',
  'operation.manage': 'Déclarer des opérations et mobiliser des bataillons',
  'assignment.edit': 'Modifier les affectations',
  'battalion.admin': 'Créer, modifier, fermer et fusionner des bataillons',
  'squad.manage': 'Gérer toutes les escouades',
  'announcement.general': 'Publier des annonces générales',
  'user.notes': 'Lire et écrire les remarques du staff',
  'user.manage': 'Modifier les fiches et grades des ninjas',
  'badge.award': 'Remettre des distinctions',
  'audit.view': 'Consulter le journal',
  'stats.view': 'Voir le tableau de bord',
  'admin.site': 'Réglages du site et matrice des droits (admin)',
};
const BASE_NINJA = ['profile.view', 'battalion.view_full', 'application.create'];
const DEFAULT_ROLE_PERMS = {
  ninja: BASE_NINJA,
  instructeur: [...BASE_NINJA, 'event.create', 'event.official', 'scouting.write', 'user.notes'],
  evaluateur: [...BASE_NINJA, 'attendance.manage', 'scouting.write', 'test.grade', 'user.notes'],
  chef: [...BASE_NINJA, 'event.create', 'event.official', 'scouting.write', 'user.notes'],
  commandement: [...BASE_NINJA, 'event.create', 'event.official', 'attendance.manage', 'scouting.write', 'scouting.review',
    'battalion.manage_all', 'application.decide', 'test.grade', 'test.manage', 'operation.manage', 'squad.manage',
    'announcement.general', 'user.notes', 'badge.award', 'audit.view', 'stats.view'],
  admin: Object.keys(PERMS),
};

module.exports = { ROLES, PERMS, DEFAULT_ROLE_PERMS };
