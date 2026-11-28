# TUSMON

Devinez le Pokémon du jour en 6 essais. Trois modes : défi quotidien (même Pokémon pour tous),
endurance (une tentative par jour, classement hebdo) et aléatoire (filtre par génération).

Site statique sans bundler : modules ES natifs, Firebase (Auth Twitter + Firestore) chargé depuis le CDN.

## Structure

```
index.html, index.css     Page unique et styles (tokens CSS dans :root)
src/
  main.js                 Démarrage, menu, authentification, classements, administration
  game.js                 Contrôleur de partie (état explicite, persistance, rendu)
  engine.js               Règles du jeu — fonctions pures, testées
  pokedex.js              Parsing/validation du CSV, tirage du Pokémon du jour
  dates.js                Clés jour/semaine (fuseau Europe/Paris), formats
  sanitize.js             Validation des pseudos et avatars (anti-XSS)
  storage.js              localStorage
  firebase-service.js     Accès Firebase (chargé dynamiquement : le jeu marche hors ligne)
  ui/                     Helpers DOM, toasts, dialogue, classements, effets
ressources/               CSV du Pokédex, images de génération (WebP), icônes
firestore.rules           Règles de sécurité Firestore (source de vérité)
firestore.indexes.json    Index composites des classements
vercel.json               En-têtes de sécurité (CSP…)
build-config.js           Génère config.js depuis les variables d'environnement Vercel
```

## Développement

```bash
npm install
npm start                 # http://localhost:4173 (applique aussi les en-têtes de vercel.json)
npm run check             # lint + format + tests unitaires + validation du CSV
npm run test:e2e          # Playwright (hors ligne, n'écrit jamais dans Firebase)
PW_CHANNEL=chrome npm run test:e2e   # avec le Chrome installé au lieu du Chromium de Playwright
```

Pour les classements en local, créer un `config.js` (non versionné) définissant `const firebaseConfig = {...}`.
Sans ce fichier, l'application fonctionne en mode hors ligne.

## Firebase : étapes manuelles

1. **Déployer les règles et index** (à faire avant de mettre ce code en production) :
   `npx firebase-tools login` puis `npx firebase-tools deploy --only firestore`
   (ou copier `firestore.rules` dans la console Firebase → Firestore → Règles).
2. **Déclarer l'admin** : dans la console Firestore, créer la collection `admins` avec un document
   vide dont l'ID est votre UID (visible dans la console Authentication). Le panneau d'administration
   affiche ensuite l'UID pour vérification.
3. Domaines autorisés (Authentication → Settings) : le domaine de production doit y figurer.
   Les URL de preview Vercel n'y sont pas, la connexion Twitter n'y fonctionne donc pas.

## Données

`ressources/Poke DATA.csv` : `id,nom,type_principal,generation,stade_evolution`.
`npm run validate:data` signale les anomalies (colonnes manquantes, doublons de noms normalisés,
génération sans image…).

Le Pokémon du jour est tiré parmi les IDs `<= DAILY_POOL_MAX_ID` (`src/constants.js`) : ajouter des
Pokémon au CSV ne change pas le tirage. Augmenter cette constante modifie les tirages futurs ; le faire
avant minuit (heure de Paris).
