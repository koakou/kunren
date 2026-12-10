// ─────────────────────────────────────────────────────────────────────────────
//  Configuration RP de Kunren.
//  Les repères « ⚠ À REMPLIR » indiquent ce que tu dois adapter à ton serveur.
//  Presque tout le reste se règle ensuite en direct depuis l'administration.
// ─────────────────────────────────────────────────────────────────────────────
module.exports = {
  // ⚠ À REMPLIR : nom affiché du site et du village
  siteName: 'Kunren',
  village: 'Konoha',

  // ⚠ À REMPLIR : grades du RP, du plus bas au plus haut
  grades: ['Étudiant', 'Genin', 'Genin confirmé', 'Chunin', 'Konin', 'TKJ', 'Jonin', 'Commandant Jonin', 'Kage'],
  // Grade à partir duquel un ninja peut avoir une deuxième nature de chakra (règle Zenkai)
  secondNatureMinGrade: 'TKJ',

  // Natures de chakra et spécialités proposées sur les fiches
  chakraNatures: ['Katon', 'Fûton', 'Raiton', 'Doton', 'Suiton'],
  // Voies de combat (comme sur Senshuken)
  paths: ['Ninjutsu', 'Taijutsu', 'Genjutsu', 'Kenjutsu, lame simple', 'Kenjutsu, lame double', 'Kenjutsu, lame lourde'],
  specialties: ['Guérisseur', 'Ravageur', 'Soutien', 'Éclaireur', 'Tacticien', 'Capture', 'Barrière', 'Sensoriel', 'Fumigènes'],

  // Catégories de cours et types d'opération (clé interne fixe + libellé modifiable).
  // Ensuite, tout se gère dans Administration > Catégories, sans code.
  courseCategories: [
    { key: 'academie', label: 'Académie' },
    { key: 'cours', label: 'Cours' },
    { key: 'formation', label: 'Formation' },
  ],
  operationKinds: [
    { key: 'guerre', label: 'Guerre', icon: '⚔' },
    { key: 'capture', label: 'Capture', icon: '⛓', target: true },
    { key: 'mission', label: 'Mission', icon: '🗺' },
  ],

  // ⚠ À REMPLIR : échelle de notes des évaluations (de la plus basse à la plus haute)
  evalScale: ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS'],

  // XP gagnée par présence et seuils de badges automatiques
  xpPerPresence: 10,
  xpBonusByNote: { S: 15, SS: 25, A: 8 },

  // ⚠ À REMPLIR : bataillons créés au tout premier lancement (modifiables ensuite)
  defaultBattalions: [
    { name: '1er bataillon – Hi no Ishi', kind: 'base', color: '#c0392b', description: 'Bataillon de base. Entraînement général et cohésion.' },
    { name: '2e bataillon – Ki no Ha', kind: 'base', color: '#27ae60', description: 'Bataillon de base. Entraînement général et cohésion.' },
    { name: '3e bataillon – Uzumaki', kind: 'base', color: '#e67e22', description: 'Bataillon de base. Entraînement général et cohésion.' },
    { name: '4e bataillon – Sarutobi', kind: 'base', color: '#2980b9', description: 'Bataillon de base. Entraînement général et cohésion.' },
    { name: 'Bataillon médical', kind: 'special', color: '#16a085', reqChakra: null, description: 'Soins sur le terrain, soutien et ninjutsu médical.' },
    { name: 'Bataillon Katon', kind: 'special', color: '#d35400', reqChakra: 'Katon', description: 'Les meilleurs utilisateurs du feu.' },
    { name: 'Bataillon Fûton', kind: 'special', color: '#1abc9c', reqChakra: 'Fûton', description: 'Les meilleurs utilisateurs du vent.' },
    { name: 'Bataillon Raiton', kind: 'special', color: '#f1c40f', reqChakra: 'Raiton', description: 'Les meilleurs utilisateurs de la foudre.' },
    { name: 'Bataillon Suiton', kind: 'special', color: '#3498db', reqChakra: 'Suiton', description: 'Les meilleurs utilisateurs de l\'eau.' },
    { name: 'Bataillon Doton', kind: 'special', color: '#8e6e53', reqChakra: 'Doton', description: 'Les meilleurs utilisateurs de la terre.' },
    { name: 'Bataillon de capture', kind: 'special', color: '#6c3483', visibility: 'staff', description: 'Immobiliser, affaiblir et ramener vivant un ninja à Konoha. Dons héréditaires et techniques de clan.' },
    { name: 'Bataillon de guerre', kind: 'special', color: '#7b241c', description: 'Force de réaction rapide, entraînée uniquement pour la guerre.' },
    { name: 'Bataillon de fumigènes et de repli', kind: 'special', color: '#5d6d7e', description: 'Fumigènes, murs et organisation des replis militaires.' },
  ],

  defaultClans: [
    { name: 'Uchiha', gifts: 'Sharingan' }, { name: 'Hyûga', gifts: 'Byakugan' },
    { name: 'Nara', gifts: 'Manipulation des ombres' }, { name: 'Yamanaka', gifts: 'Techniques mentales' },
    { name: 'Akimichi', gifts: 'Expansion corporelle' }, { name: 'Aburame', gifts: 'Insectes' },
    { name: 'Inuzuka', gifts: 'Compagnons ninken' }, { name: 'Senju', gifts: 'Vitalité' },
    { name: 'Sans clan', gifts: '' },
  ],
};
