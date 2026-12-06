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

const html = lire('index.html');
const css = lire('src/styles/main.css');
const appJs = lire('src/scripts/app.js');
const swJs = lire('sw.js');
const manifestBrut = lire('manifest.webmanifest');
const readme = lire('README.md');
const license = lire('LICENSE');
const htmlSansCommentaires = html.replace(/<!--[\s\S]*?-->/g, '');
const cssSansCommentaires = css.replace(/\/\*[\s\S]*?\*\//g, '');

test('CSP stricte et politique referrer dans index.html', () => {
  const cspMatch = html.match(
    /<meta\b[^>]*http-equiv=["']Content-Security-Policy["'][^>]*content=(?:"([^"]+)"|'([^']+)')[^>]*>/i
  );
  assert.ok(cspMatch, 'La balise meta Content-Security-Policy doit être présente');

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
    html,
    /<meta\b[^>]*name=["']referrer["'][^>]*content=["']no-referrer["'][^>]*>/i,
    'La balise meta referrer=no-referrer doit être présente'
  );
});

test('Aucun code en ligne dans index.html', () => {
  assert.doesNotMatch(htmlSansCommentaires, /<style\b/i, 'Aucune balise <style> autorisée');
  assert.doesNotMatch(htmlSansCommentaires, /\sstyle\s*=/i, 'Aucun attribut style= autorisé');
  assert.doesNotMatch(htmlSansCommentaires, /\son[a-z]+\s*=/i, 'Aucun gestionnaire inline on*= autorisé');

  const scripts = [...htmlSansCommentaires.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length > 0, 'Au moins un script externe local doit être chargé');
  for (const [, attrs, contenu] of scripts) {
    assert.match(attrs, /\bsrc\s*=/i, 'Chaque balise <script> doit charger un fichier local via src=');
    assert.equal(contenu.trim(), '', 'Aucun code JavaScript inline autorisé dans <script>');
  }
});

test('Aucun chargement externe dans index.html et main.css', () => {
  assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com/i);
  assert.doesNotMatch(cssSansCommentaires, /@import\b/i);
  assert.doesNotMatch(cssSansCommentaires, /url\s*\(\s*["']?https?:/i);

  const liens = [...htmlSansCommentaires.matchAll(/<a\b([^>]*)>/gi)];
  for (const [, attrs] of liens) {
    const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch) continue;
    const href = hrefMatch[1];
    if (/^https?:\/\//i.test(href)) {
      assert.match(href, /^https:\/\//i, `Lien externe non HTTPS : ${href}`);
      assert.match(attrs, /\brel\s*=\s*["'][^"']*\bnoopener\b[^"']*\bnoreferrer\b/i);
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

test('Manifeste JSON valide et ressources locales existantes (sensible à la casse)', () => {
  const manifest = JSON.parse(manifestBrut);
  assert.equal(manifest.name, 'Omni-Système Pro');
  assert.equal(manifest.lang, 'fr');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0);

  for (const icone of manifest.icons) {
    assert.ok(existeStrict(icone.src), `Icône manquante dans manifest.webmanifest : ${icone.src}`);
  }

  const refsHtml = [
    ...htmlSansCommentaires.matchAll(/<(?:link|script|img)\b[^>]*(?:href|src)\s*=\s*["']([^"']+)["']/gi),
  ].map((m) => m[1]);
  for (const ref of refsHtml) {
    if (/^https?:\/\//i.test(ref)) continue;
    assert.ok(existeStrict(ref), `Ressource référencée introuvable depuis index.html : ${ref}`);
  }

  const cacheListMatch = swJs.match(/APP_SHELL_ASSETS\s*=\s*\[([\s\S]*?)\]/);
  assert.ok(cacheListMatch, 'APP_SHELL_ASSETS doit être défini dans sw.js');
  const assetsSw = [...cacheListMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
  for (const asset of assetsSw) {
    if (asset === './') continue;
    assert.ok(existeStrict(asset), `Ressource SW introuvable : ${asset}`);
  }
});

test("Informations d'éditeur présentes dans index.html", () => {
  assert.match(html, /Johan Pellet/);
  assert.match(html, /Ferrus Dantioch/);
  assert.match(html, /85055376900025/);
  assert.match(html, /272703857/);
});

test('Mentions de licence CC BY-NC-ND 4.0 et contact présentes', () => {
  for (const [nom, texte] of [
    ['index.html', html],
    ['README.md', readme],
    ['LICENSE', license],
  ]) {
    assert.match(texte, /© 2026 Ferrus Dantioch/, `Copyright absent dans ${nom}`);
    assert.match(texte, /CC BY-NC-ND 4\.0/, `Mention CC BY-NC-ND 4.0 absente dans ${nom}`);
  }

  assert.match(html, /Attribution - Pas d'Utilisation Commerciale - Pas de Modification 4\.0 International/);
  assert.match(html, /omni-systeme\.choking513@passmail\.net/);
  assert.match(readme, /omni-systeme\.choking513@passmail\.net/);
});
