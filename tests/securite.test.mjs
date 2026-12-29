import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lire = (fichier) => fs.readFileSync(path.join(racine, fichier), 'utf8');

function existeStrict(cheminRelatif) {
  if (!cheminRelatif || typeof cheminRelatif !== 'string') return false;
  const propre = decodeURI(cheminRelatif)
    .split(/[?#]/)[0]
    .replace(/\\/g, '/')
    .replace(/^\.\//, '');
  if (!propre || propre.startsWith('/')) return false;

  const segments = propre.split('/').filter(Boolean);
  if (segments.length === 0 || segments.some((s) => s === '.' || s === '..')) {
    return false;
  }

  let courant = racine;
  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i];
    let entrees;
    try {
      entrees = fs.readdirSync(courant, { withFileTypes: true });
    } catch {
      return false;
    }
    const correspondance = entrees.find((e) => e.name === segment);
    if (!correspondance) return false;
    if (i === segments.length - 1) return correspondance.isFile();
    if (!correspondance.isDirectory()) return false;
    courant = path.join(courant, segment);
  }
  return false;
}

const fichiersHtml = [
  'index.html',
  'confidentialite.html',
  'politique-confidentialite-omni-calculateur.html',
];

const pagesHtml = fichiersHtml.map((nom) => {
  const contenu = lire(nom);
  return {
    nom,
    contenu,
    sansCommentaires: contenu.replace(/<!--[\s\S]*?-->/g, ''),
  };
});

const html = pagesHtml[0].contenu;
const confidentialiteHtml = pagesHtml[1].contenu;
const politiqueHtml = pagesHtml[2].contenu;
const css = lire('src/styles/main.css');
const appJs = lire('src/scripts/app.js');
const swJs = lire('sw.js');
const manifestBrut = lire('manifest.webmanifest');
const readme = lire('README.md');
const license = lire('LICENSE');
const cssSansCommentaires = css.replace(/\/\*[\s\S]*?\*\//g, '');

test('CSP stricte et politique referrer dans toutes les pages HTML', () => {
  for (const { nom, contenu } of pagesHtml) {
    const cspMatch = contenu.match(
      /<meta\b[^>]*http-equiv=["']Content-Security-Policy["'][^>]*content=(?:"([^"]+)"|'([^']+)')[^>]*>/i
    );
    assert.ok(cspMatch, `La balise meta Content-Security-Policy doit être présente dans ${nom}`);

    const csp = cspMatch[1] ?? cspMatch[2];
    assert.match(csp, /\bdefault-src\s+'self'/);
    assert.match(csp, /\bimg-src\s+'self'/);
    assert.match(csp, /\bstyle-src\s+'self'/);
    assert.match(csp, /\bscript-src\s+'self'/);
    assert.match(csp, /\bmanifest-src\s+'self'/);
    assert.match(csp, /\bobject-src\s+'none'/);
    assert.match(csp, /\bbase-uri\s+'self'/);
    assert.match(csp, /\bform-action\s+'self'/);
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|https?:|\*/);

    assert.match(
      contenu,
      /<meta\b[^>]*name=["']referrer["'][^>]*content=["']no-referrer["'][^>]*>/i,
      `La balise meta referrer=no-referrer doit être présente dans ${nom}`
    );
  }
});

test('Aucun code en ligne dans les pages HTML', () => {
  for (const { nom, sansCommentaires } of pagesHtml) {
    assert.doesNotMatch(sansCommentaires, /<style\b/i, `Aucune balise <style> autorisée dans ${nom}`);
    assert.doesNotMatch(sansCommentaires, /\sstyle\s*=/i, `Aucun attribut style= autorisé dans ${nom}`);
    assert.doesNotMatch(sansCommentaires, /\son[a-z]+\s*=/i, `Aucun gestionnaire inline on*= autorisé dans ${nom}`);

    const scripts = [...sansCommentaires.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    assert.ok(scripts.length > 0, `Au moins un script externe local doit être chargé dans ${nom}`);
    for (const [, attrs, contenu] of scripts) {
      assert.match(attrs, /\bsrc\s*=/i, `Chaque balise <script> doit charger un fichier local via src= dans ${nom}`);
      assert.equal(contenu.trim(), '', `Aucun code JavaScript inline autorisé dans <script> (${nom})`);
    }
  }
});

test('Aucun chargement externe dans les pages HTML et main.css', () => {
  assert.doesNotMatch(cssSansCommentaires, /@import\b/i);
  assert.doesNotMatch(cssSansCommentaires, /url\s*\(\s*["']?https?:/i);

  for (const { nom, contenu, sansCommentaires } of pagesHtml) {
    assert.doesNotMatch(contenu, /fonts\.googleapis\.com|fonts\.gstatic\.com/i, `Police distante interdite dans ${nom}`);

    const liens = [...sansCommentaires.matchAll(/<a\b([^>]*)>/gi)];
    for (const [, attrs] of liens) {
      const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i);
      if (!hrefMatch) continue;
      const href = hrefMatch[1];
      if (/^https?:\/\//i.test(href)) {
        assert.match(href, /^https:\/\//i, `Lien externe non HTTPS dans ${nom} : ${href}`);
        assert.match(attrs, /\brel\s*=\s*["'][^"']*\bnoopener\b[^"']*\bnoreferrer\b/i, `Attribut rel manquant sur ${href} dans ${nom}`);
      }
    }
  }
});

test('JavaScript sûr dans app.js et sw.js', () => {
  for (const [nom, contenu] of [
    ['src/scripts/app.js', appJs],
    ['sw.js', swJs],
  ]) {
    assert.doesNotMatch(contenu, /\binnerHTML\b/, `${nom} ne doit pas utiliser innerHTML`);
    assert.doesNotMatch(contenu, /\beval\s*\(/, `${nom} ne doit pas utiliser eval()`);
    assert.doesNotMatch(contenu, /\bnew\s+Function\b/, `${nom} ne doit pas utiliser new Function`);
  }
});

test('Manifeste JSON valide et ressources/liens locaux existants (sensible à la casse)', () => {
  const manifest = JSON.parse(manifestBrut);
  assert.equal(manifest.name, 'Omni-Système Pro');
  assert.equal(manifest.lang, 'fr');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0);

  for (const icone of manifest.icons) {
    assert.ok(existeStrict(icone.src), `Icône manquante dans manifest.webmanifest : ${icone.src}`);
  }

  for (const { nom, sansCommentaires } of pagesHtml) {
    const refsHtml = [
      ...sansCommentaires.matchAll(/<(?:link|script|img)\b[^>]*(?:href|src)\s*=\s*["']([^"']+)["']/gi),
    ].map((m) => m[1]);
    for (const ref of refsHtml) {
      if (/^https?:\/\//i.test(ref)) continue;
      assert.ok(existeStrict(ref), `Ressource référencée introuvable depuis ${nom} : ${ref}`);
    }

    const liensInternes = [...sansCommentaires.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)]
      .map((m) => m[1])
      .filter((href) => !/^(?:https?:|mailto:|#)/i.test(href));

    for (const lien of liensInternes) {
      assert.ok(existeStrict(lien), `Lien interne cassé depuis ${nom} : ${lien}`);
    }
  }

  const cacheListMatch = swJs.match(/APP_SHELL_ASSETS\s*=\s*\[([\s\S]*?)\]/);
  assert.ok(cacheListMatch, 'APP_SHELL_ASSETS doit être défini dans sw.js');
  const assetsSw = [...cacheListMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
  for (const asset of assetsSw) {
    if (asset === './') continue;
    assert.ok(existeStrict(asset), `Ressource SW introuvable : ${asset}`);
  }
});

test("Informations d'éditeur présentes dans toutes les pages HTML", () => {
  for (const { nom, contenu } of pagesHtml) {
    assert.match(contenu, /Johan Pellet/, `Johan Pellet absent dans ${nom}`);
    assert.match(contenu, /Ferrus Dantioch/, `Ferrus Dantioch absent dans ${nom}`);
    assert.match(contenu, /85055376900025/, `SIRET absent dans ${nom}`);
    assert.match(contenu, /272703857/, `D-U-N-S absent dans ${nom}`);
  }
});

test('Mentions de licence CC BY-NC-ND 4.0 et contact présentes', () => {
  for (const [nom, texte] of [
    ['index.html', html],
    ['confidentialite.html', confidentialiteHtml],
    ['politique-confidentialite-omni-calculateur.html', politiqueHtml],
    ['README.md', readme],
    ['LICENSE', license],
  ]) {
    assert.match(texte, /© 2026 Ferrus Dantioch/, `Copyright absent dans ${nom}`);
    assert.match(texte, /CC BY-NC-ND 4\.0/, `Mention CC BY-NC-ND 4.0 absente dans ${nom}`);
  }

  for (const { nom, contenu } of pagesHtml) {
    assert.match(
      contenu,
      /Attribution - Pas d'Utilisation Commerciale - Pas de Modification 4\.0 International/,
      `Traduction française CC BY-NC-ND 4.0 absente dans ${nom}`
    );
    assert.match(contenu, /omni-systeme\.choking513@passmail\.net/, `Contact absent dans ${nom}`);
  }
  assert.match(readme, /omni-systeme\.choking513@passmail\.net/);
});

test('Politique de confidentialité Omni-Calculateur complète et liée', () => {
  const attendus = [
    /Politique de confidentialité — Omni-Calculateur \(Écosystème Omni-système\)/,
    /Johan P\. \(Ferrus Dantioch\)/,
    /1\. Éditeur et contact/,
    /2\. Fonctionnement et données traitées/,
    /3\. Sécurité et conservation/,
    /4\. Contact et mises à jour/,
    /Stockage local sur l'appareil/,
    /Accès réseau \(le cas échéant\)/,
    /Absence de vente ou de revente de données/,
    /tu peux écrire à/,
  ];

  for (const motif of attendus) {
    assert.match(politiqueHtml, motif, `Contenu attendu manquant dans la politique : ${motif}`);
  }

  assert.doesNotMatch(politiqueHtml, /\[cite:/, 'Aucune balise [cite:] ne doit subsister');
  assert.match(html, /href="\.\/confidentialite\.html"/);
  assert.match(confidentialiteHtml, /href="\.\/index\.html"/);
  assert.match(politiqueHtml, /href="\.\/index\.html"/);
  assert.match(swJs, /'\.\/politique-confidentialite-omni-calculateur\.html'/);
});

test('Page unique confidentialite.html, SW network-first HTML et fichier Google intacts', () => {
  const attendus = [
    /Politique de confidentialité — Applications Omni-système/,
    /dont Omni-Calculateur, Omni-Grimoire, Omni-Oracle, Omni-Romancier, Omni-Animalia, Omni-MediKit, Omni-Agenda, Omni-Notes, Omni-Calories, Omni-Texte, Omni-Vidéo, Omni-Photo, Omni-Prompteur, Omni-Transcripteur, Omni-Time, Omni-Réveil, Omni-PDF, Omni-Musique, Omni-Liseuse, Omni-Schéma, Omni-Cooking, Omni-Budget, Omni-Courses, Cap, Refuge, Soutien-IMC et Omni-Tableur/,
    /Fonctionnement prioritairement local/,
    /sans création de compte obligatoire/,
    /Absence de revente de données/,
    /droits.*RGPD/i,
    /omni-systeme\.choking513@passmail\.net/,
    /3\. Détail par application/,
    /id="detail-applications"/,
    /Omni-Calculateur/,
    /com\.omnisysteme\.calculateur/,
    /calculs, l'historique, les préférences et les derniers taux de change enregistrés/,
    /Accès réseau optionnel/,
    /fonctionnement complet hors ligne/,
    /id="app-omni-grimoire"/,
    /Omni-Grimoire/,
    /com\.omnisysteme\.grimoire/,
    /id="app-omni-oracle"/,
    /Omni-Oracle/,
    /com\.omnisysteme\.oracle/,
    /Stockage 100 % local sur l'appareil/,
    /parties, scènes, niveaux de Pression, historiques de questions oui\/non et de tirages dans les tables, notes, préférences et sauvegardes JSON/,
    /Aucun accès réseau/,
    /fonctionne intégralement hors ligne, sans création de compte, sans serveur distant, sans suivi et sans collecte ni revente de données personnelles/,
    /Suppression des données/,
    /export JSON local, la suppression directe dans l'application ou la désinstallation/,
    /id="app-omni-romancier"/,
    /Omni-Romancier/,
    /com\.omnisysteme\.romancier/,
    /romans, univers, chapitres, scènes, notes, fiches de personnages et de lieux, préférences et sauvegardes JSON/,
    /export local \(PDF ou JSON\)/,
    /id="app-omni-animalia"/,
    /Omni-Animalia/,
    /com\.omnisysteme\.animalia/,
    /carnets de santé de tes animaux, suivis de poids, vaccins, vermifuges, traitements, rendez-vous, frais vétérinaires, fiches de garde et sauvegardes JSON/,
    /sauvegarde JSON ou fiche de garde PDF/,
    /id="app-omni-medikit"/,
    /Omni-MediKit/,
    /com\.omnisysteme\.medikit/,
    /suivi de médicaments multi-profils ou en mode duo, tes prises, ton historique, tes vaccins, tes rappels, les coordonnées de ton médecin et de ton contact d'urgence ainsi que tes sauvegardes JSON/,
    /applications Téléphone ou Messages de ton appareil sur ton action manuelle/,
    /n'est pas un dispositif médical/,
    /id="app-omni-agenda"/,
    /Omni-Agenda/,
    /com\.omnisysteme\.agenda/,
    /tes rendez-vous, tâches, préférences, ta protection locale par mot de passe et tes sauvegardes JSON/,
    /fonctionne intégralement hors ligne, sans création de compte, sans serveur distant, sans publicité, sans suivi et sans collecte ni revente de données personnelles/,
    /id="app-omni-notes"/,
    /Omni-Notes/,
    /com\.omnisysteme\.notes/,
    /tes notes, ton organisation/,
    /sauvegardes JSON/,
    /sans compte obligatoire/,
    /id="app-omni-calories"/,
    /Omni-Calories/,
    /com\.omnisysteme\.calories/,
    /tes repas, macronutriments, objectifs, ton historique, ta vue 7 jours et tes sauvegardes JSON/,
    /requête HTTPS ponctuelle/,
    /recherche nutritionnelle par code-barres/,
    /la saisie manuelle, l'OCR local de photo d'étiquette, l'historique et les exports\/imports JSON restent utilisables hors ligne/,
    /id="app-omni-texte"/,
    /Omni-Texte/,
    /com\.omnisysteme\.texte/,
    /tes documents, brouillons, ta corbeille locale, ton dictionnaire personnel, tes préférences et tes sauvegardes JSON/,
    /id="app-omni-video"/,
    /Omni-Vidéo/,
    /com\.omnisysteme\.video/,
    /id="app-omni-photo"/,
    /Omni-Photo/,
    /com\.omnisysteme\.photo/,
    /id="app-omni-prompteur"/,
    /Omni-Prompteur/,
    /com\.omnisysteme\.prompteur/,
    /id="app-omni-transcripteur"/,
    /Omni-Transcripteur/,
    /com\.omnisysteme\.transcripteur/,
    /id="app-omni-time"/,
    /Omni-Time/,
    /com\.omnisysteme\.time/,
    /id="app-omni-reveil"/,
    /aria-labelledby="titre-app-reveil"/,
    /Omni-Réveil/,
    /com\.omnisysteme\.reveil/,
    /id="app-omni-pdf"/,
    /aria-labelledby="titre-app-pdf"/,
    /Omni-PDF/,
    /com\.omnisysteme\.pdf/,
    /id="app-omni-musique"/,
    /aria-labelledby="titre-app-musique"/,
    /Omni-Musique/,
    /com\.omnisysteme\.musique/,
    /id="app-omni-liseuse"/,
    /aria-labelledby="titre-app-liseuse"/,
    /Omni-Liseuse/,
    /com\.omnisysteme\.liseuse/,
    /id="app-omni-schema"/,
    /aria-labelledby="titre-app-schema"/,
    /Omni-Schéma/,
    /com\.omnisysteme\.schema/,
    /id="app-omni-cooking"/,
    /aria-labelledby="titre-app-cooking"/,
    /Omni-Cooking/,
    /com\.omnisysteme\.cooking/,
    /id="app-omni-budget"/,
    /aria-labelledby="titre-app-budget"/,
    /Omni-Budget/,
    /com\.omnisysteme\.budget/,
    /id="app-omni-courses"/,
    /aria-labelledby="titre-app-courses"/,
    /Omni-Courses/,
    /com\.omnisysteme\.courses/,
    /id="app-cap"/,
    /aria-labelledby="titre-app-cap"/,
    /Cap/,
    /com\.omnisysteme\.cap/,
    /id="app-refuge"/,
    /aria-labelledby="titre-app-refuge"/,
    /Refuge/,
    /com\.omnisysteme\.refuge/,
    /id="app-soutien-imc"/,
    /aria-labelledby="titre-app-soutien-imc"/,
    /Soutien-IMC/,
    /com\.omnisysteme\.soutienimc/,
    /id="app-omni-tableur"/,
    /aria-labelledby="titre-app-tableur"/,
    /Omni-Tableur/,
    /com\.omnisysteme\.tableur/,
  ];

  for (const motif of attendus) {
    assert.match(confidentialiteHtml, motif, `Contenu attendu manquant dans confidentialite.html : ${motif}`);
  }

  assert.doesNotMatch(confidentialiteHtml, /ou en cours d'examen/i, 'Mention obsolète "ou en cours d\'examen" interdite dans confidentialite.html');
  assert.doesNotMatch(confidentialiteHtml, /Ma [Ff]iche/, 'Ancien nom "Ma Fiche" interdit dans confidentialite.html');

  const sectionDetail = confidentialiteHtml.match(/<section\b[^>]*\bid=["']detail-applications["'][^>]*>([\s\S]*?)<\/section>/i);
  assert.ok(sectionDetail, 'Section #detail-applications introuvable dans confidentialite.html');
  const fichesApps = [...sectionDetail[1].matchAll(/<article\b[^>]*\bclass=["']card app-card["'][^>]*>([\s\S]*?)<\/article>/gi)];
  assert.equal(fichesApps.length, 27, '27 fiches applicatives attendues dans #detail-applications');

  const packagesAttendus = [
    'com.omnisysteme.agenda',
    'com.omnisysteme.animalia',
    'com.omnisysteme.budget',
    'com.omnisysteme.calculateur',
    'com.omnisysteme.calories',
    'com.omnisysteme.cap',
    'com.omnisysteme.cooking',
    'com.omnisysteme.courses',
    'com.omnisysteme.grimoire',
    'com.omnisysteme.liseuse',
    'com.omnisysteme.medikit',
    'com.omnisysteme.musique',
    'com.omnisysteme.notes',
    'com.omnisysteme.oracle',
    'com.omnisysteme.pdf',
    'com.omnisysteme.photo',
    'com.omnisysteme.prompteur',
    'com.omnisysteme.refuge',
    'com.omnisysteme.reveil',
    'com.omnisysteme.romancier',
    'com.omnisysteme.schema',
    'com.omnisysteme.soutienimc',
    'com.omnisysteme.tableur',
    'com.omnisysteme.texte',
    'com.omnisysteme.time',
    'com.omnisysteme.transcripteur',
    'com.omnisysteme.video',
  ];
  const packagesTrouves = fichesApps.map((f) => {
    const m = f[1].match(/<span\b[^>]*\bclass=["']pill mono["'][^>]*>\s*([^<\s]+)\s*<\/span>/i);
    assert.ok(m, 'Package mono manquant dans une fiche applicative');
    return m[1];
  });
  assert.deepEqual([...packagesTrouves].sort(), packagesAttendus, 'Les 27 packages de #detail-applications doivent correspondre exactement');

  const ficheGrimoire = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-grimoire["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheGrimoire, 'Fiche #app-omni-grimoire manquante dans confidentialite.html');
  assert.match(ficheGrimoire[1], /com\.omnisysteme\.grimoire/);
  assert.match(ficheGrimoire[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheGrimoire[1], /Aucun accès réseau ni suivi/);
  assert.match(ficheGrimoire[1], /sans aucune permission Internet/i);
  assert.match(ficheGrimoire[1], /Contrôle des données/);
  assert.match(ficheGrimoire[1], /exports\/imports JSON locaux/);
  assert.doesNotMatch(ficheGrimoire[1], /(?<!rendez-)\b(?:vous|vos|votre)\b/i);

  const ficheRomancier = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-romancier["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheRomancier, 'Fiche #app-omni-romancier manquante dans confidentialite.html');
  assert.match(ficheRomancier[1], /com\.omnisysteme\.romancier/);
  assert.match(ficheRomancier[1], /v1 gratuite/);
  assert.match(ficheRomancier[1], /sans publicité ni achats intégrés/);
  assert.match(ficheRomancier[1], /sans aucune permission Internet/i);
  assert.match(ficheRomancier[1], /Roman JDR/);
  assert.match(ficheRomancier[1], /Roman libre/);
  assert.doesNotMatch(ficheRomancier[1], /(?<!rendez-)\b(?:vous|vos|votre)\b/i);

  const ficheAgenda = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-agenda["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheAgenda, 'Fiche #app-omni-agenda manquante dans confidentialite.html');
  assert.match(ficheAgenda[1], /com\.omnisysteme\.agenda/);
  assert.match(ficheAgenda[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheAgenda[1], /Aucun accès réseau/);
  assert.match(ficheAgenda[1], /sans publicité, sans suivi/);
  assert.match(ficheAgenda[1], /export JSON local, la suppression directe dans l'application ou la désinstallation/);

  const ficheNotes = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-notes["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheNotes, 'Fiche #app-omni-notes manquante dans confidentialite.html');
  assert.match(ficheNotes[1], /com\.omnisysteme\.notes/);
  assert.match(ficheNotes[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheNotes[1], /notes/);
  assert.match(ficheNotes[1], /organisation/);
  assert.match(ficheNotes[1], /préférences/);
  assert.match(ficheNotes[1], /sauvegardes JSON/);
  assert.match(ficheNotes[1], /sans compte obligatoire/);
  assert.match(ficheNotes[1], /Aucun accès réseau/);
  assert.match(ficheNotes[1], /aucune permission Internet/i);
  assert.match(ficheNotes[1], /sans suivi et sans collecte ni revente de données personnelles/);
  assert.match(ficheNotes[1], /export JSON local, la suppression directe dans l'application ou la désinstallation/);

  const ficheCalories = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-calories["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheCalories, 'Fiche #app-omni-calories manquante dans confidentialite.html');
  assert.match(ficheCalories[1], /com\.omnisysteme\.calories/);
  assert.match(ficheCalories[1], /Stockage local sur l'appareil/);
  assert.match(ficheCalories[1], /repas, macronutriments, objectifs, ton historique, ta vue 7 jours et tes sauvegardes JSON/);
  assert.match(ficheCalories[1], /sans compte obligatoire/);
  assert.match(ficheCalories[1], /Accès réseau ponctuel et optionnel \(Open Food Facts\)/);
  assert.match(ficheCalories[1], /requête HTTPS ponctuelle/);
  assert.match(ficheCalories[1], /Open Food Facts/);
  assert.match(ficheCalories[1], /world\.openfoodfacts\.org/);
  assert.match(ficheCalories[1], /recherche nutritionnelle par code-barres/);
  assert.match(ficheCalories[1], /OCR local/);
  assert.match(ficheCalories[1], /caméra/i);
  assert.match(ficheCalories[1], /la saisie manuelle, l'OCR local de photo d'étiquette, l'historique et les exports\/imports JSON restent utilisables hors ligne/);
  assert.doesNotMatch(ficheCalories[1], /(?<!rendez-)\b(?:vous|vos|votre)\b/i);
  assert.match(ficheCalories[1], /aucune donnée personnelle n'est collectée, suivie ou revendue/);
  assert.match(ficheCalories[1], /exports\/imports JSON locaux/);

  const ficheTexte = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-texte["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheTexte, 'Fiche #app-omni-texte manquante dans confidentialite.html');
  assert.match(ficheTexte[1], /com\.omnisysteme\.texte/);
  assert.match(ficheTexte[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheTexte[1], /documents, brouillons, ta corbeille locale, ton dictionnaire personnel, tes préférences et tes sauvegardes JSON/);
  assert.match(ficheTexte[1], /sans compte obligatoire/);
  assert.match(ficheTexte[1], /Aucun accès réseau/);
  assert.match(ficheTexte[1], /sans aucune permission Internet/i);
  assert.match(ficheTexte[1], /sans publicité, sans suivi/);
  assert.match(ficheTexte[1], /sans collecte ni revente de données personnelles/);
  assert.match(ficheTexte[1], /exports\/imports JSON locaux/);
  assert.match(ficheTexte[1], /la suppression directe dans l'application ou à la désinstallation/);

  const ficheVideo = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-video["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheVideo, 'Fiche #app-omni-video manquante dans confidentialite.html');
  assert.match(ficheVideo[1], /com\.omnisysteme\.video/);
  assert.match(ficheVideo[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheVideo[1], /projets, timelines/);
  assert.match(ficheVideo[1], /exports MP4 720p\/1080p/);
  assert.match(ficheVideo[1], /sauvegardes JSON/);
  assert.match(ficheVideo[1], /sans compte/);
  assert.match(ficheVideo[1], /voix off/);
  assert.match(ficheVideo[1], /action explicite/);
  assert.match(ficheVideo[1], /sans aucune permission Internet/i);
  assert.match(ficheVideo[1], /sans serveur distant, sans publicité, sans suivi/);
  assert.match(ficheVideo[1], /sans collecte ni revente de données personnelles/);
  assert.match(ficheVideo[1], /exports\/imports JSON locaux/);
  assert.match(ficheVideo[1], /la suppression directe dans l'application ou à la désinstallation/);

  const fichePhoto = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-photo["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(fichePhoto, 'Fiche #app-omni-photo manquante dans confidentialite.html');
  assert.match(fichePhoto[1], /com\.omnisysteme\.photo/);
  assert.match(fichePhoto[1], /Stockage 100 % local sur l'appareil/);
  assert.match(fichePhoto[1], /collages, retouches, masquage/);
  assert.match(fichePhoto[1], /traitement d'arrière-plan local/);
  assert.match(fichePhoto[1], /exports PNG\/JPG\/PDF/);
  assert.match(fichePhoto[1], /sauvegardes JSON/);
  assert.match(fichePhoto[1], /sans compte/);
  assert.match(fichePhoto[1], /sans aucune permission Internet/i);
  assert.match(fichePhoto[1], /sans serveur distant, sans publicité, sans suivi/);
  assert.match(fichePhoto[1], /sans collecte ni revente de données personnelles/);
  assert.match(fichePhoto[1], /exports\/imports JSON locaux/);
  assert.match(fichePhoto[1], /la suppression directe dans l'application ou à la désinstallation/);

  const fichePrompteur = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-prompteur["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(fichePrompteur, 'Fiche #app-omni-prompteur manquante dans confidentialite.html');
  assert.match(fichePrompteur[1], /com\.omnisysteme\.prompteur/);
  assert.match(fichePrompteur[1], /Stockage 100 % local sur l'appareil/);
  assert.match(fichePrompteur[1], /scripts/);
  assert.match(fichePrompteur[1], /\.md/);
  assert.match(fichePrompteur[1], /réglages de défilement/);
  assert.match(fichePrompteur[1], /sauvegardes JSON/);
  assert.match(fichePrompteur[1], /sans compte/);
  assert.match(fichePrompteur[1], /caméra \(mode Vidéaste\) et au micro \(mode Podcast\)/);
  assert.match(fichePrompteur[1], /n'est déclenché que sur ton action explicite/);
  assert.match(fichePrompteur[1], /sans aucune permission Internet/i);
  assert.match(fichePrompteur[1], /sans serveur distant, sans publicité, sans suivi/);
  assert.match(fichePrompteur[1], /sans collecte ni revente de données personnelles/);
  assert.match(fichePrompteur[1], /exports\/imports JSON locaux/);
  assert.match(fichePrompteur[1], /la suppression directe dans l'application ou à la désinstallation/);

  const ficheTranscripteur = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-transcripteur["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheTranscripteur, 'Fiche #app-omni-transcripteur manquante dans confidentialite.html');
  assert.match(ficheTranscripteur[1], /com\.omnisysteme\.transcripteur/);
  assert.match(ficheTranscripteur[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheTranscripteur[1], /enregistrements et imports audio/);
  assert.match(ficheTranscripteur[1], /transcriptions/);
  assert.match(ficheTranscripteur[1], /historique/);
  assert.match(ficheTranscripteur[1], /réglages/);
  assert.match(ficheTranscripteur[1], /sauvegardes JSON/);
  assert.match(ficheTranscripteur[1], /sans compte/);
  assert.match(ficheTranscripteur[1], /microphone/);
  assert.match(ficheTranscripteur[1], /fichiers/);
  assert.match(ficheTranscripteur[1], /action explicite/);
  assert.match(ficheTranscripteur[1], /aucun serveur distant/i);
  assert.match(ficheTranscripteur[1], /sans publicité, sans suivi/);
  assert.match(ficheTranscripteur[1], /sans collecte ni revente de données personnelles/);
  assert.match(ficheTranscripteur[1], /exports\/imports JSON locaux/);
  assert.match(ficheTranscripteur[1], /la suppression directe dans l'application ou à la désinstallation/);

  const ficheTime = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-time["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheTime, 'Fiche #app-omni-time manquante dans confidentialite.html');
  assert.match(ficheTime[1], /com\.omnisysteme\.time/);
  assert.match(ficheTime[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheTime[1], /chronomètre/);
  assert.match(ficheTime[1], /minuteurs/);
  assert.match(ficheTime[1], /sessions/);
  assert.match(ficheTime[1], /historique/);
  assert.match(ficheTime[1], /réglages/);
  assert.match(ficheTime[1], /sauvegardes JSON/);
  assert.match(ficheTime[1], /sans compte/);
  assert.match(ficheTime[1], /notifications ou alertes locales/);
  assert.match(ficheTime[1], /action explicite/);
  assert.match(ficheTime[1], /sans serveur distant/);
  assert.match(ficheTime[1], /sans publicité, sans suivi/);
  assert.match(ficheTime[1], /sans collecte ni revente de données personnelles/);
  assert.match(ficheTime[1], /exports\/imports JSON locaux/);
  assert.match(ficheTime[1], /la suppression directe dans l'application ou à la désinstallation/);

  const ficheReveil = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-reveil["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheReveil, 'Fiche #app-omni-reveil manquante dans confidentialite.html');
  assert.match(ficheReveil[1], /com\.omnisysteme\.reveil/);
  assert.match(ficheReveil[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheReveil[1], /alarmes classiques/);
  assert.match(ficheReveil[1], /récurrences/);
  assert.match(ficheReveil[1], /plages de sommeil multi-profils/);
  assert.match(ficheReveil[1], /mode chevet\/nuit/);
  assert.match(ficheReveil[1], /réglages/);
  assert.match(ficheReveil[1], /sauvegardes JSON/);
  assert.match(ficheReveil[1], /Aucun accès réseau ni suivi/);
  assert.match(ficheReveil[1], /100 % hors ligne/);
  assert.match(ficheReveil[1], /sans création de compte/);
  assert.match(ficheReveil[1], /sans serveur distant/);
  assert.match(ficheReveil[1], /sans publicité, sans suivi/);
  assert.match(ficheReveil[1], /sans collecte ni revente de données personnelles/);
  assert.match(ficheReveil[1], /Permissions sur action utilisateur/);
  assert.match(ficheReveil[1], /notifications, alarmes, audio ou maintien d'écran actif/);
  assert.match(ficheReveil[1], /action explicite/);
  assert.match(ficheReveil[1], /exports\/imports JSON locaux/);
  assert.match(ficheReveil[1], /la suppression directe dans l'application ou à la désinstallation/);

  const fichePdf = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-pdf["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(fichePdf, 'Fiche #app-omni-pdf manquante dans confidentialite.html');
  assert.match(fichePdf[1], /com\.omnisysteme\.pdf/);
  assert.match(fichePdf[1], /Stockage 100 % local sur l'appareil/);
  assert.match(fichePdf[1], /documents PDF ouverts/);
  assert.match(fichePdf[1], /annotations \(surlignages, formes, tracés libres, blocs de texte, notes commentées\)/);
  assert.match(fichePdf[1], /historique\/tes préférences/);
  assert.match(fichePdf[1], /sauvegardes JSON/);
  assert.match(fichePdf[1], /Aucun accès réseau ni suivi/);
  assert.match(fichePdf[1], /hors ligne/);
  assert.match(fichePdf[1], /sans aucune permission Internet/i);
  assert.match(fichePdf[1], /sans compte obligatoire/);
  assert.match(fichePdf[1], /sans serveur distant/);
  assert.match(fichePdf[1], /sans publicité, sans suivi ni revente de données personnelles/);
  assert.match(fichePdf[1], /Contrôle des données/);
  assert.match(fichePdf[1], /export PDF\/JSON local/);
  assert.match(fichePdf[1], /la suppression directe dans l'application ou à la désinstallation/);

  const ficheMusique = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-musique["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheMusique, 'Fiche #app-omni-musique manquante dans confidentialite.html');
  assert.match(ficheMusique[1], /com\.omnisysteme\.musique/);
  assert.match(ficheMusique[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheMusique[1], /bibliothèque locale \(musique, podcasts, livres audio\)/);
  assert.match(ficheMusique[1], /pochettes/);
  assert.match(ficheMusique[1], /listes de lecture/);
  assert.match(ficheMusique[1], /reprise de lecture/);
  assert.match(ficheMusique[1], /vitesse/);
  assert.match(ficheMusique[1], /signets/);
  assert.match(ficheMusique[1], /réglages de minuterie/);
  assert.match(ficheMusique[1], /sauvegardes JSON/);
  assert.match(ficheMusique[1], /Aucun accès réseau ni suivi/);
  assert.match(ficheMusique[1], /hors ligne/);
  assert.match(ficheMusique[1], /sans aucune permission Internet/i);
  assert.match(ficheMusique[1], /sans compte obligatoire/);
  assert.match(ficheMusique[1], /sans serveur distant/);
  assert.match(ficheMusique[1], /sans publicité, sans suivi ni revente de données personnelles/);
  assert.match(ficheMusique[1], /commandes d'écran verrouillé/);
  assert.match(ficheMusique[1], /permissions audio\/fichiers/);
  assert.match(ficheMusique[1], /action explicite/);
  assert.match(ficheMusique[1], /Contrôle des données/);
  assert.match(ficheMusique[1], /exports\/imports JSON locaux/);
  assert.match(ficheMusique[1], /la suppression directe dans l'application ou à la désinstallation/);

  const ficheLiseuse = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-liseuse["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheLiseuse, 'Fiche #app-omni-liseuse manquante dans confidentialite.html');
  assert.match(ficheLiseuse[1], /com\.omnisysteme\.liseuse/);
  assert.match(ficheLiseuse[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheLiseuse[1], /livres locaux \(EPUB, PDF, FB2, TXT, HTML, CBZ\)/);
  assert.match(ficheLiseuse[1], /reprise de lecture/);
  assert.match(ficheLiseuse[1], /signets/);
  assert.match(ficheLiseuse[1], /réglages de lumière chaude/);
  assert.match(ficheLiseuse[1], /sauvegardes JSON/);
  assert.match(ficheLiseuse[1], /Aucun accès réseau ni suivi/);
  assert.match(ficheLiseuse[1], /hors ligne/);
  assert.match(ficheLiseuse[1], /sans aucune permission Internet/i);
  assert.match(ficheLiseuse[1], /sans compte obligatoire/);
  assert.match(ficheLiseuse[1], /sans serveur distant/);
  assert.match(ficheLiseuse[1], /sans publicité, sans suivi ni revente de données personnelles/);
  assert.match(ficheLiseuse[1], /Contrôle des données/);
  assert.match(ficheLiseuse[1], /export\/import JSON local/);
  assert.match(ficheLiseuse[1], /la suppression directe dans l'application ou à la désinstallation/);
  assert.doesNotMatch(ficheLiseuse[1], /\b(?:vous|vos|votre)\b/i);

  const ficheSchema = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-schema["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheSchema, 'Fiche #app-omni-schema manquante dans confidentialite.html');
  assert.match(ficheSchema[1], /com\.omnisysteme\.schema/);
  assert.match(ficheSchema[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheSchema[1], /schémas, blocs, flèches, modèles de départ, notes présentateur, préférences, exports image\/PDF\/HTML autonome et sauvegardes JSON/);
  assert.match(ficheSchema[1], /Aucun accès réseau ni suivi/);
  assert.match(ficheSchema[1], /hors ligne/);
  assert.match(ficheSchema[1], /sans compte obligatoire/);
  assert.match(ficheSchema[1], /sans serveur distant/);
  assert.match(ficheSchema[1], /sans publicité, sans suivi ni revente de données personnelles/);
  assert.match(ficheSchema[1], /Contrôle des données/);
  assert.match(ficheSchema[1], /export\/import JSON local/);
  assert.match(ficheSchema[1], /la suppression directe dans l'application ou à la désinstallation/);
  assert.doesNotMatch(ficheSchema[1], /\b(?:vous|vos|votre)\b/i);

  const ficheCooking = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-cooking["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheCooking, 'Fiche #app-omni-cooking manquante dans confidentialite.html');
  assert.match(ficheCooking[1], /com\.omnisysteme\.cooking/);
  assert.match(ficheCooking[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheCooking[1], /recettes, portions, listes de courses, exports PDF locaux, minuteurs/);
  assert.match(ficheCooking[1], /sauvegardes JSON/);
  assert.match(ficheCooking[1], /Aucun accès réseau ni suivi/);
  assert.match(ficheCooking[1], /hors ligne/);
  assert.match(ficheCooking[1], /sans compte/);
  assert.match(ficheCooking[1], /sans serveur distant/);
  assert.match(ficheCooking[1], /sans publicité, sans suivi ni revente de données personnelles/);
  assert.match(ficheCooking[1], /Contrôle des données/);
  assert.match(ficheCooking[1], /export\/import JSON local/);
  assert.match(ficheCooking[1], /la suppression directe dans l'application ou à la désinstallation/);
  assert.doesNotMatch(ficheCooking[1], /\b(?:vous|vos|votre)\b/i);

  const ficheBudget = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-budget["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheBudget, 'Fiche #app-omni-budget manquante dans confidentialite.html');
  assert.match(ficheBudget[1], /com\.omnisysteme\.budget/);
  assert.match(ficheBudget[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheBudget[1], /budgets, dépenses/);
  assert.match(ficheBudget[1], /chiffrement AES-256/);
  assert.match(ficheBudget[1], /sauvegardes JSON/);
  assert.match(ficheBudget[1], /Aucun accès réseau ni suivi/);
  assert.match(ficheBudget[1], /hors ligne/);
  assert.match(ficheBudget[1], /sans compte/);
  assert.match(ficheBudget[1], /sans serveur distant/);
  assert.match(ficheBudget[1], /sans publicité, sans suivi ni revente de données personnelles/);
  assert.match(ficheBudget[1], /Contrôle des données/);
  assert.match(ficheBudget[1], /export\/import JSON local/);
  assert.match(ficheBudget[1], /la suppression directe dans l'application ou à la désinstallation/);
  assert.doesNotMatch(ficheBudget[1], /\b(?:vous|vos|votre)\b/i);

  const ficheCourses = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-courses["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheCourses, 'Fiche #app-omni-courses manquante dans confidentialite.html');
  assert.match(ficheCourses[1], /com\.omnisysteme\.courses/);
  assert.match(ficheCourses[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheCourses[1], /listes de courses, favoris/);
  assert.match(ficheCourses[1], /budgets/);
  assert.match(ficheCourses[1], /sauvegardes JSON/);
  assert.match(ficheCourses[1], /Aucun accès réseau ni suivi/);
  assert.match(ficheCourses[1], /hors ligne/);
  assert.match(ficheCourses[1], /sans compte/);
  assert.match(ficheCourses[1], /sans serveur distant/);
  assert.match(ficheCourses[1], /sans publicité, sans suivi ni revente de données personnelles/);
  assert.match(ficheCourses[1], /Contrôle des données/);
  assert.match(ficheCourses[1], /export\/import JSON local/);
  assert.match(ficheCourses[1], /la suppression directe dans l'application ou à la désinstallation/);
  assert.doesNotMatch(ficheCourses[1], /\b(?:vous|vos|votre)\b/i);

  const ficheCap = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-cap["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheCap, 'Fiche #app-cap manquante dans confidentialite.html');
  assert.match(ficheCap[1], /com\.omnisysteme\.cap/);
  assert.match(ficheCap[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheCap[1], /routines/);
  assert.match(ficheCap[1], /étapes/);
  assert.match(ficheCap[1], /minuteurs visuels doux/);
  assert.match(ficheCap[1], /sauvegardes JSON/);
  assert.match(ficheCap[1], /Aucun accès réseau ni suivi/);
  assert.match(ficheCap[1], /hors ligne/);
  assert.match(ficheCap[1], /sans compte/);
  assert.match(ficheCap[1], /sans serveur distant/);
  assert.match(ficheCap[1], /sans publicité, sans suivi ni revente de données personnelles/);
  assert.match(ficheCap[1], /Contrôle des données/);
  assert.match(ficheCap[1], /export\/import JSON local/);
  assert.match(ficheCap[1], /la suppression directe dans l'application ou à la désinstallation/);
  assert.doesNotMatch(ficheCap[1], /\b(?:vous|vos|votre)\b/i);

  const ficheRefuge = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-refuge["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheRefuge, 'Fiche #app-refuge manquante dans confidentialite.html');
  assert.match(ficheRefuge[1], /com\.omnisysteme\.refuge/);
  assert.match(ficheRefuge[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheRefuge[1], /préférences d'apaisement/);
  assert.match(ficheRefuge[1], /messages pré-rédigés/);
  assert.match(ficheRefuge[1], /sauvegardes JSON/);
  assert.match(ficheRefuge[1], /Aucun accès réseau ni suivi/);
  assert.match(ficheRefuge[1], /hors ligne/);
  assert.match(ficheRefuge[1], /sans compte/);
  assert.match(ficheRefuge[1], /sans serveur distant/);
  assert.match(ficheRefuge[1], /sans publicité, sans suivi ni revente de données personnelles/);
  assert.match(ficheRefuge[1], /Contrôle des données/);
  assert.match(ficheRefuge[1], /export\/import JSON local/);
  assert.match(ficheRefuge[1], /la suppression directe dans l'application ou à la désinstallation/);
  assert.doesNotMatch(ficheRefuge[1], /\b(?:vous|vos|votre)\b/i);

  const ficheSoutienImc = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-soutien-imc["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheSoutienImc, 'Fiche #app-soutien-imc manquante dans confidentialite.html');
  assert.match(ficheSoutienImc[1], /com\.omnisysteme\.soutienimc/);
  assert.match(ficheSoutienImc[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheSoutienImc[1], /coordonnées et informations/);
  assert.match(ficheSoutienImc[1], /sauvegardes JSON/);
  assert.match(ficheSoutienImc[1], /Aucun envoi réseau automatique/);
  assert.match(ficheSoutienImc[1], /Raccourcis d'appel et de SMS sur action manuelle/);
  assert.match(ficheSoutienImc[1], /Téléphone ou Messages/);
  assert.match(ficheSoutienImc[1], /n'est pas un dispositif médical/);
  assert.match(ficheSoutienImc[1], /ne remplace pas les secours/);
  assert.match(ficheSoutienImc[1], /hors ligne/);
  assert.match(ficheSoutienImc[1], /sans compte/);
  assert.match(ficheSoutienImc[1], /sans serveur distant/);
  assert.match(ficheSoutienImc[1], /sans publicité, sans suivi/);
  assert.match(ficheSoutienImc[1], /Contrôle des données/);
  assert.match(ficheSoutienImc[1], /export\/import JSON local/);
  assert.match(ficheSoutienImc[1], /la suppression directe dans l'application/);
  assert.doesNotMatch(ficheSoutienImc[1], /\b(?:vous|vos|votre)\b/i);
  assert.doesNotMatch(confidentialiteHtml, /com\.omnisysteme\.mafiche/, 'Ancien package com.omnisysteme.mafiche interdit dans confidentialite.html');

  const ficheTableur = confidentialiteHtml.match(/<article\b[^>]*\bid=["']app-omni-tableur["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(ficheTableur, 'Fiche #app-omni-tableur manquante dans confidentialite.html');
  assert.match(ficheTableur[1], /com\.omnisysteme\.tableur/);
  assert.match(ficheTableur[1], /Stockage 100 % local sur l'appareil/);
  assert.match(ficheTableur[1], /classeurs, feuilles, formules en français, mises en forme, graphiques, préférences, exports CSV\/PDF et sauvegardes JSON/);
  assert.match(ficheTableur[1], /Aucun accès réseau ni suivi/);
  assert.match(ficheTableur[1], /100 % hors ligne/);
  assert.match(ficheTableur[1], /sans création de compte/);
  assert.match(ficheTableur[1], /sans serveur distant/);
  assert.match(ficheTableur[1], /sans publicité, sans suivi et sans revente de données personnelles/);
  assert.match(ficheTableur[1], /Contrôle des données/);
  assert.match(ficheTableur[1], /export\/import JSON local/);
  assert.match(ficheTableur[1], /la suppression directe dans l'application ou à la désinstallation/);
  assert.doesNotMatch(ficheTableur[1], /\b(?:vous|vos|votre)\b/i);

  assert.match(swJs, /const CACHE_NAME = 'omni-systeme-pro-v20';/);
  assert.match(swJs, /'\.\/confidentialite\.html'/);
  assert.match(swJs, /request\.mode === 'navigate'/);
  assert.match(swJs, /fetch\(request\)/);

  assert.ok(existeStrict('google4c757a38d8d05757.html'), 'Le fichier Google Search Console doit rester présent');
  assert.match(lire('google4c757a38d8d05757.html'), /google-site-verification: google4c757a38d8d05757\.html/);
});
