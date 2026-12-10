// Listes modifiables depuis l'administration (onglet « Catégories »), sans toucher au code.
//
// Deux familles de listes :
//  - les listes simples (grades, natures, voies…) : la valeur affichée EST la valeur stockée
//    dans les fiches. Renommer une valeur met donc à jour toutes les données qui l'utilisent.
//  - les listes à clé (catégories de cours, types d'opération) : chaque élément a une clé
//    interne fixe (stockée en base) et un libellé libre. Renommer ne change que le libellé.
const { all, get, run, tx, getSetting, setSetting } = require('./db');
const { HttpError } = require('./http');

// refs : où la valeur est utilisée en base. json = colonne contenant un tableau JSON.
const DEFS = {
  grades: {
    label: 'Grades', help: 'Du plus bas au plus haut. L\'ordre compte : il sert aux grades minimum.', ordered: true,
    refs: [['users', 'grade'], ['battalions', 'req_grade'], ['courses', 'min_grade'], ['courses', 'unlock_grade']],
  },
  chakraNatures: {
    label: 'Natures de chakra', help: 'Proposées sur les fiches et comme condition d\'entrée des bataillons.',
    refs: [['users', 'chakra', 'json'], ['battalions', 'req_chakra'], ['courses', 'chakra']],
  },
  paths: { label: 'Voies de combat', help: 'Ninjutsu, Taijutsu, Kenjutsu…', refs: [['users', 'path']] },
  specialties: { label: 'Spécialités', help: 'Servent aux recommandations de cours.', refs: [['users', 'specialties', 'json'], ['courses', 'specialty']] },
  evalScale: {
    label: 'Échelle de notes', help: 'De la plus basse à la plus haute.', ordered: true,
    refs: [['registrations', 'note']],
  },
  courseCategories: {
    label: 'Catégories de cours', help: 'Académie, Cours, Formation… Ajoute les tiennes.', keyed: true,
    refs: [['courses', 'category']],
  },
  operationKinds: {
    label: 'Types d\'opération', help: 'Guerre, Capture, Mission… « Suivi de cible » ajoute la fiche de la cible (en fuite, capturée…).', keyed: true, icons: true, target: true,
    refs: [['operations', 'kind']],
  },
};

const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'element';

function def(name) {
  const d = DEFS[name];
  if (!d) throw new HttpError(404, 'Liste inconnue');
  return d;
}
const items = (name) => getSetting(name) || [];
const valueOf = (d, it) => (d.keyed ? it.key : it);
const labelOf = (d, it) => (d.keyed ? it.label : it);

// Nombre de fiches, cours, etc. qui utilisent chaque valeur.
function usage(name) {
  const d = def(name); const out = {};
  for (const it of items(name)) {
    const v = valueOf(d, it); let n = 0;
    for (const [table, col, json] of d.refs) {
      n += json
        ? get(`SELECT COUNT(*) AS n FROM ${table} t WHERE EXISTS (SELECT 1 FROM json_each(t.${col}) j WHERE j.value = ?)`, v).n
        : get(`SELECT COUNT(*) AS n FROM ${table} WHERE ${col} = ?`, v).n;
    }
    out[v] = n;
  }
  return out;
}

function overview() {
  return Object.entries(DEFS).map(([key, d]) => ({
    key, label: d.label, help: d.help, keyed: !!d.keyed, ordered: !!d.ordered, icons: !!d.icons, target: !!d.target,
    items: items(key), usage: usage(key),
  }));
}

function cleanLabel(v) {
  const s = String(v ?? '').trim().replace(/\s+/g, ' ');
  if (!s) throw new HttpError(400, 'Le nom est vide');
  if (s.length > 60) throw new HttpError(400, 'Nom trop long (60 caractères max.)');
  return s;
}

function add(name, body) {
  const d = def(name); const list = items(name);
  if (list.length >= 60) throw new HttpError(400, 'Liste pleine (60 éléments max.)');
  const label = cleanLabel(body.label);
  if (list.some((it) => labelOf(d, it).toLowerCase() === label.toLowerCase())) throw new HttpError(409, `« ${label} » existe déjà`);
  if (d.keyed) {
    let key = slug(label); const base = key; let i = 2;
    while (list.some((it) => it.key === key)) key = `${base}_${i++}`;
    const it = { key, label };
    if (d.icons) it.icon = String(body.icon || '').trim().slice(0, 4);
    if (d.target) it.target = !!body.target;
    list.push(it);
  } else list.push(label);
  setSetting(name, list);
  return list;
}

// Renommer (et, pour les listes à clé, changer l'icône ou le suivi de cible).
function rename(name, body) {
  const d = def(name); const list = items(name);
  const i = list.findIndex((it) => valueOf(d, it) === body.value);
  if (i < 0) throw new HttpError(404, 'Élément introuvable');
  const label = cleanLabel(body.label ?? labelOf(d, list[i]));
  if (list.some((it, j) => j !== i && labelOf(d, it).toLowerCase() === label.toLowerCase())) throw new HttpError(409, `« ${label} » existe déjà`);
  if (d.keyed) {
    list[i] = { ...list[i], label };
    if (d.icons && 'icon' in body) list[i].icon = String(body.icon || '').trim().slice(0, 4);
    if (d.target && 'target' in body) list[i].target = !!body.target;
    setSetting(name, list);
    return { list, updated: 0 };
  }
  const from = list[i]; let updated = 0;
  tx(() => {
    if (from !== label) updated = replaceEverywhere(name, from, label);
    list[i] = label;
    setSetting(name, list);
  });
  return { list, updated };
}

// Remplace une valeur par une autre (ou par rien) dans toutes les données.
function replaceEverywhere(name, from, to) {
  const d = def(name); let n = 0;
  for (const [table, col, json] of d.refs) {
    if (json) {
      for (const r of all(`SELECT rowid AS id, ${col} AS v FROM ${table} t WHERE EXISTS (SELECT 1 FROM json_each(t.${col}) j WHERE j.value = ?)`, from)) {
        let arr = []; try { arr = JSON.parse(r.v); } catch { /* ignoré */ }
        arr = [...new Set(arr.map((x) => (x === from ? to : x)).filter(Boolean))];
        run(`UPDATE ${table} SET ${col} = ? WHERE rowid = ?`, JSON.stringify(arr), r.id); n++;
      }
    } else n += run(`UPDATE ${table} SET ${col} = ? WHERE ${col} = ?`, to, from).changes;
  }
  // Réglages qui pointent vers une valeur de liste
  if (name === 'grades' && getSetting('secondNatureMinGrade') === from) setSetting('secondNatureMinGrade', to || '');
  if (name === 'evalScale') {
    const bonus = { ...(getSetting('xpBonusByNote') || {}) };
    if (from in bonus) { if (to) bonus[to] = bonus[from]; delete bonus[from]; setSetting('xpBonusByNote', bonus); }
  }
  return n;
}

// Supprimer : si la valeur est utilisée, `replace` indique par quoi la remplacer
// (une autre valeur de la liste), ou rien du tout (sauf pour les listes à clé).
function remove(name, body) {
  const d = def(name); const list = items(name);
  const i = list.findIndex((it) => valueOf(d, it) === body.value);
  if (i < 0) throw new HttpError(404, 'Élément introuvable');
  if (list.length <= 1) throw new HttpError(400, 'La liste doit garder au moins un élément');
  const from = valueOf(d, list[i]);
  const used = usage(name)[from] || 0;
  const replace = body.replace || null;
  if (replace && (replace === from || !list.some((it) => valueOf(d, it) === replace))) throw new HttpError(400, 'Valeur de remplacement invalide');
  if (used && !replace && d.keyed) throw new HttpError(409, `${used} élément(s) utilisent encore « ${labelOf(d, list[i])} » : choisis par quoi le remplacer`);
  let updated = 0;
  tx(() => {
    if (used) updated = replaceEverywhere(name, from, replace);
    list.splice(i, 1);
    setSetting(name, list);
  });
  return { list, updated };
}

function reorder(name, values) {
  const d = def(name); const list = items(name);
  if (!Array.isArray(values) || values.length !== list.length) throw new HttpError(400, 'Ordre invalide');
  const out = values.map((v) => list.find((it) => valueOf(d, it) === v));
  if (out.some((x) => !x) || new Set(values).size !== values.length) throw new HttpError(400, 'Ordre invalide');
  setSetting(name, out);
  return out;
}

const keys = (name) => items(name).map((it) => valueOf(DEFS[name], it));

module.exports = { DEFS, overview, usage, add, rename, remove, reorder, keys, slug };
