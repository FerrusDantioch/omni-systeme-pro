# Omni-Système Pro

Base applicative du projet **omni-systeme-pro**, pensée comme un socle sain, modulaire et autonome pour l'écosystème **Omni-système** de **Ferrus Dantioch**.

---

## Objectif du projet

Ce dépôt pose l'architecture de départ d'une application **Omni-système** :
- une structure claire et découpée (`src/`, `assets/`, `tests/`) prête à accueillir les futurs modules sans dette technique ;
- une base **PWA** (*Progressive Web App*) installable, légère et sans dépendance externe ;
- une hygiène de dépôt stricte (`.gitignore`, `.gitattributes`, politique de sécurité CSP, mentions de licence et de contact dès le premier commit).

---

## Fonctionnement : 100 % local et *offline-first*

L'application est conçue pour tourner intégralement dans ton navigateur, **sans backend externe**, **sans compte utilisateur** et **sans traceur** :

- **Exécution locale :** le code HTML, CSS et JavaScript s'exécute côté client uniquement. Tes données éventuelles restent sur ton appareil.
- **Mode hors ligne (*offline-first*) :** le fichier `sw.js` met en cache les ressources locales essentielles après la première ouverture en contexte sécurisé (`https://` ou `localhost`) — avec une stratégie *network-first* (repli cache hors ligne) pour les pages HTML afin de diffuser immédiatement leurs mises à jour — et `manifest.webmanifest` permet d'installer l'application sur ordinateur ou mobile.
- **Zéro chargement externe :** une règle CSP stricte (`default-src 'self'`) en tête de `index.html` interdit les scripts en ligne, les appels réseau tiers ou le chargement de polices/ressources distantes.

---

## Arborescence du dépôt

| Fichier / Dossier | Rôle |
|---|---|
| `index.html` | Page principale, structure sémantique, CSP stricte et pied de page légal |
| `confidentialite.html` | Page publique HTTPS unique et évolutive de politique de confidentialité pour les applications Omni-système (Play Store) |
| `politique-confidentialite-omni-calculateur.html` | Page publique HTTPS de politique de confidentialité dédiée à Omni-Calculateur |
| `manifest.webmanifest` | Métadonnées PWA (nom, couleurs de thème, icône, mode d'affichage) |
| `sw.js` | Service Worker pour la mise en cache locale et l'accès hors ligne |
| `src/styles/main.css` | Charte graphique sombre Omni-système (`#0E0D12`, `#17151F`, `#9D7CF4`) |
| `src/scripts/app.js` | Point d'entrée JavaScript (statut de connexion et enregistrement du Service Worker) |
| `src/modules/` | Emplacement prévu pour les futurs modules métier |
| `assets/icons/icon.svg` | Icône vectorielle locale de l'application |
| `assets/fonts/` | Emplacement prévu pour d'éventuelles polices locales embarquées |
| `tests/` | Emplacement prévu pour les tests unitaires et vérifications statiques |
| `.gitignore` | Exclusion des dépendances, builds, fichiers système, journaux et secrets locaux |
| `.gitattributes` | Normalisation des fins de ligne (`LF`) et gestion des fichiers binaires |
| `.nojekyll` | Désactivation du traitement Jekyll pour une publication propre sur GitHub Pages |
| `README.md` | Documentation du projet |
| `LICENSE` | Licence complète (CC BY-NC-ND 4.0) |

---

## Utilisation en local

Tu peux ouvrir `index.html` directement dans un navigateur, mais le **Service Worker** (`sw.js`) et l'installation **PWA** nécessitent un serveur HTTP local (`localhost` ou `https://`) :

```bash
# Avec Python 3
python -m http.server 8000

# Ou avec Node.js
npx serve .
```

Ouvre ensuite `http://localhost:8000` dans ton navigateur.

---

## Limites d'usage connues

- **Stockage strictement local :** sans serveur externe ni synchronisation cloud, toutes les données conservées dans le navigateur restent liées à ton appareil et au profil du navigateur utilisé. Un nettoyage des données du site peut les effacer — prévois des sauvegardes ou exports locaux dès que des données utilisateur seront gérées.
- **Premier chargement hors ligne :** le mode *offline-first* s'active uniquement après une première visite en ligne (ou sur `localhost`) ayant permis au Service Worker de mettre les fichiers en cache.
- **Périmètre initial :** ce socle est une base technique vierge prête à être enrichie ; les fonctionnalités métier seront ajoutées dans `src/modules/`.

---

## Mentions, contact et licence

- **Auteur :** **Ferrus Dantioch**, avec assistance IA pour le développement.
- **Création originale :** Les idées, règles, univers, textes, logos et visuels de l'**Omni-système** restent la création et la propriété exclusive de **Ferrus Dantioch** (tous droits réservés).
- **Portfolio Omni-système :** https://ferrusdantioch.github.io/omni-systeme/
- **Politique de confidentialité unifiée (GitHub Pages HTTPS) :** https://ferrusdantioch.github.io/omni-systeme-pro/confidentialite.html
- **Politique de confidentialité — Omni-Calculateur (GitHub Pages HTTPS) :** https://ferrusdantioch.github.io/omni-systeme-pro/politique-confidentialite-omni-calculateur.html
- **Contact :** `omni-systeme.choking513@passmail.net`

**Code : © 2026 Ferrus Dantioch — Creative Commons BY-NC-ND 4.0**
(*Creative Commons Attribution - Pas d'Utilisation Commerciale - Pas de Modification 4.0 International* / *Attribution-NonCommercial-NoDerivatives 4.0 International*, [résumé de la licence en français](https://creativecommons.org/licenses/by-nc-nd/4.0/deed.fr)).

> **En clair :** Tu peux utiliser et partager le code à l'identique, gratuitement, en citant **Ferrus Dantioch** et cette licence. Toute utilisation commerciale et toute diffusion d'une version modifiée ou dérivée sans autorisation sont interdites. Le logiciel est fourni « en l'état », sans garantie.

Le texte juridique complet (version officielle anglaise suivie de la traduction française officielle publiée par Creative Commons) figure dans [LICENSE](LICENSE).
