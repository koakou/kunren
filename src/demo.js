// Données de démonstration (SEED_DEMO=true). Mot de passe de tous les comptes : konoha123
const { get, run, all, tx } = require('./db');
const core = require('./core');

exports.seedDemo = function seedDemo() {
  if (get("SELECT 1 AS x FROM users WHERE username = 'kage'")) return;
  const pw = core.hashPassword('konoha123');
  const bat = (name) => get('SELECT id FROM battalions WHERE name = ?', name);
  const clan = (name) => (get('SELECT id FROM clans WHERE name = ?', name) || {}).id;
  tx(() => {
    const mk = (username, char, roles, extra = {}) => {
      const r = run(`INSERT INTO users(username, password_hash, display_name, char_name, grade, clan_id, chakra, specialties, gifts, bio, xp, path, fiche_status)
                     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, username, pw, char, char, extra.grade || 'Genin', clan(extra.clan || 'Sans clan'),
      JSON.stringify(extra.chakra || []), JSON.stringify(extra.spec || []), extra.gifts || null, extra.bio || null, extra.xp || 0, extra.path || 'Taijutsu', roles.length ? 'valide' : 'a_valider');
      for (const role of roles) run('INSERT INTO user_roles(user_id, role) VALUES (?,?)', r.id, role);
      return r.id;
    };
    const ids = {
      kage: mk('kage', 'Kaito Sarutobi', ['admin', 'ninja'], { grade: 'Kage', clan: 'Senju', chakra: ['Katon', 'Doton'], path: 'Ninjutsu', xp: 3000 }),
      commandant: mk('commandant', 'Renji Nara', ['commandement', 'ninja'], { grade: 'Jonin', clan: 'Nara', chakra: ['Doton'], spec: ['Tacticien'], gifts: 'Manipulation des ombres', xp: 1800 }),
      chefmedic: mk('chefmedic', 'Aiko Hoshina', ['chef', 'instructeur', 'ninja'], { grade: 'Jonin', chakra: ['Suiton'], spec: ['Guérisseur'], xp: 1400 }),
      instructeur: mk('instructeur', 'Daisuke Umeda', ['instructeur', 'ninja'], { grade: 'Chunin', chakra: ['Suiton'], spec: ['Soutien'], xp: 900 }),
      evaluatrice: mk('evaluatrice', 'Mirai Kurogane', ['evaluateur', 'instructeur', 'ninja'], { grade: 'TKJ', chakra: ['Katon'], spec: ['Capture'], xp: 1100 }),
      haru: mk('haru', 'Haru Sakaki', ['ninja'], { grade: 'Genin', chakra: ['Doton'], spec: ['Guérisseur'], xp: 340 }),
      taro: mk('taro', 'Taro Inuzuka', ['ninja'], { grade: 'Genin', clan: 'Inuzuka', chakra: ['Doton'], spec: ['Éclaireur'], gifts: 'Compagnon ninken', xp: 220 }),
      yuki: mk('yuki', 'Yuki Hyûga', ['ninja'], { grade: 'Genin', clan: 'Hyûga', chakra: ['Katon'], spec: ['Sensoriel'], gifts: 'Byakugan', xp: 410 }),
      choro: mk('choro', 'Choro Akimichi', ['ninja'], { grade: 'Genin confirmé', clan: 'Akimichi', chakra: ['Fûton'], path: 'Kenjutsu, lame lourde', gifts: 'Taiton', spec: ['Ravageur'], xp: 280 }),
      rin: mk('rin', 'Rin Takeda', ['ninja'], { grade: 'Genin', spec: ['Soutien'], xp: 150 }),
      visiteur: mk('visiteur', 'Sora Kibe', [], { grade: 'Étudiant', chakra: ['Fûton'], clan: 'Nara', bio: 'Sort de l\'académie, rêve du bataillon Fûton.' }),
    };
    for (const k of Object.keys(ids)) if (k !== 'visiteur') core.autoAssignBase(ids[k], null);
    run('UPDATE battalions SET chief_id = ? WHERE name = ?', ids.chefmedic, 'Bataillon médical');
    run('UPDATE battalions SET chief_id = ? WHERE name = ?', ids.evaluatrice, 'Bataillon de capture');
    run('UPDATE battalions SET chief_id = ? WHERE name = ?', ids.commandant, 'Bataillon de guerre');
    run('UPDATE battalions SET chief_id = ? WHERE name = ?', ids.instructeur, '1er bataillon – Hi no Ishi');
    const med = bat('Bataillon médical').id; const cap = bat('Bataillon de capture').id; const war = bat('Bataillon de guerre').id;
    core.assign(ids.chefmedic, med, null, { reason: 'Chef du bataillon' });
    core.assign(ids.evaluatrice, cap, null, { reason: 'Chef du bataillon' });
    core.assign(ids.commandant, war, null, { reason: 'Chef du bataillon' });
    core.assign(ids.choro, war, null, { reason: 'Sélection' });

    const day = 864e5; const now = Date.now();
    const at = (d, h) => { const x = new Date(now + d * day); x.setUTCHours(h, 0, 0, 0); return x.toISOString(); };
    const course = (t) => get('SELECT id FROM courses WHERE title = ?', t).id;
    const ev = (o) => run(`INSERT INTO events(kind, course_id, battalion_id, title, description, starts_at, duration_min, location, capacity, instructor_id, created_by, status, members_only)
                           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, o.kind || 'cours', o.course || null, o.bat || null, o.title, o.desc || null, o.at, o.dur || 90,
    o.loc || 'Terrain d\'entraînement n°3', o.cap || null, o.inst, o.inst, o.status || 'prevu', o.mo ? 1 : 0).id;
    const past = ev({ title: 'Premiers soins sur le terrain', course: course('Premiers soins sur le terrain'), at: at(-3, 18), inst: ids.chefmedic, cap: 8, status: 'termine', loc: 'Hôpital de Konoha' });
    for (const [u, note] of [[ids.haru, 'S'], [ids.yuki, 'A'], [ids.taro, 'C'], [ids.rin, 'SS']]) {
      run("INSERT INTO registrations(event_id, user_id, status, presence, note, xp_awarded) VALUES (?,?, 'inscrit', 'present', ?, 10)", past, u, note);
    }
    ev({ title: 'Premiers soins sur le terrain', course: course('Premiers soins sur le terrain'), at: at(2, 18), inst: ids.chefmedic, cap: 6, loc: 'Hôpital de Konoha' });
    ev({ title: 'Contrôle du chakra', course: course('Contrôle du chakra'), at: at(1, 17), inst: ids.instructeur, cap: 12 });
    ev({ title: 'Fin d\'académie : examen pratique', course: course('Fin d\'académie : examen pratique'), at: at(4, 15), inst: ids.instructeur, cap: 10, loc: 'Académie' });
    ev({ title: 'Immobilisation et capture', course: course('Immobilisation et capture'), at: at(5, 20), inst: ids.evaluatrice, cap: 5, loc: 'Forêt de la mort' });
    ev({ title: 'Taijutsu du matin', course: course('Taijutsu du matin'), at: at(3, 7), inst: ids.choro, dur: 60 });
    const b1 = bat('1er bataillon – Hi no Ishi').id;
    for (let w = 0; w < 4; w++) ev({ kind: 'entrainement', bat: b1, title: 'Entraînement de bataillon', desc: 'Cohésion, formations de combat, exercices en binôme.', at: at(1 + w * 7, 19), inst: ids.instructeur, mo: true });
    ev({ kind: 'entrainement', bat: med, title: 'Simulation de poste de soins', at: at(6, 19), inst: ids.chefmedic, mo: true, loc: 'Hôpital de Konoha' });

    run('INSERT INTO scouting(user_id, author_id, comment, strengths, targets) VALUES (?,?,?,?,?)', ids.haru, ids.chefmedic, 'Contrôle du chakra remarquable, très calme sous la pression.', 'Contrôle fin, sang-froid', JSON.stringify([med]));
    run('INSERT INTO scouting(user_id, author_id, comment, strengths, targets, status) VALUES (?,?,?,?,?,?)', ids.taro, ids.evaluatrice, 'Pistage excellent avec son ninken, utile pour retrouver une cible.', 'Pistage', JSON.stringify([cap]), 'reetude');
    run("INSERT INTO applications(user_id, battalion_id, motivation, status) VALUES (?,?,?, 'en_attente')", ids.yuki, med, 'Je veux protéger mes camarades et le Byakugan aide à voir les blessures internes.');

    const op = run("INSERT INTO operations(kind, name, starts_at, location, objectives, status, created_by) VALUES ('guerre', 'Défense de la frontière nord', ?, 'Frontière du Pays du Feu', 'Tenir le col nord et couvrir le repli des éclaireurs.', 'planifiee', ?)", at(7, 20), ids.commandant).id;
    run('INSERT INTO operation_battalions(operation_id, battalion_id) VALUES (?,?)', op, war);
    for (const u of core.battalionMembers(war)) run('INSERT OR IGNORE INTO operation_members(operation_id, user_id) VALUES (?,?)', op, u);
    run("INSERT INTO operations(kind, name, starts_at, location, objectives, status, target_name, target_status, created_by) VALUES ('capture', 'Capture d''un déserteur', ?, 'Vallée de la Fin', 'Ramener la cible vivante pour interrogatoire.', 'planifiee', 'Déserteur de Kiri', 'localisee', ?)", at(3, 22), ids.commandant);

    const sq = run('INSERT INTO squads(name, purpose, leader_id, battalion_id) VALUES (?,?,?,?)', 'Escouade Hayate', 'Captures de drapeau et pistage', ids.taro, b1).id;
    for (const u of [ids.taro, ids.yuki, ids.choro]) run('INSERT OR IGNORE INTO squad_members(squad_id, user_id) VALUES (?,?)', sq, u);
    run('INSERT INTO announcements(title, body, pinned, author_id) VALUES (?,?,1,?)', 'Ouverture de la plateforme des bataillons', 'Chaque ninja est désormais rattaché à un bataillon. Consultez votre fiche et inscrivez-vous aux cours de la semaine.', ids.kage);
    run('INSERT INTO announcements(battalion_id, title, body, author_id) VALUES (?,?,?,?)', med, 'Recrutement ouvert', 'Le bataillon médical recrute. Le test écrit est disponible depuis la page du bataillon.', ids.chefmedic);
  });
  for (const u of all('SELECT id FROM users')) core.checkBadges(u.id);
  console.log('Données de démonstration créées. Comptes : kage, commandant, chefmedic, instructeur, evaluatrice, haru, taro, yuki, choro, rin, visiteur – mot de passe konoha123');
};
