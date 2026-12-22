# RabbitLab : TP RabbitMQ interactif

Atelier en ligne pour le module Systèmes répartis (Master ISI, FSAC) : un système de commandes
(Order Producer, broker, consumers Payment / Inventory / Notification) construit pas à pas en Java,
exécuté dans un broker RabbitMQ simulé dans le navigateur.

- `index.html` : l'application complète, en un seul fichier (fonctionne aussi hors ligne, ouvert directement).
- `source/` : code source (moteur de simulation, exercices, interface, tests, build). `node source/build.js` régénère le fichier.
- La progression de chaque étudiant est enregistrée dans son navigateur (localStorage).

## Licence

L'interface reprend la structure HTML et les feuilles de style d'exercism.org
(https://github.com/exercism/website), sous licence GNU AGPL-3.0 : voir `source/vendor/exercism/LICENSE-NOTICE.md`.
Les logos, le nom et les illustrations d'Exercism ne sont pas utilisés.

## Tableau de bord enseignant (`/prof`)

Dans la version en ligne, chaque navigateur d'étudiant envoie sa progression à `/api/track`
(nom, partie en cours, tests lancés et résultats, indices, parties validées, chronologie des actions).
Le tableau de bord `https://rabbitlab-tp.vercel.app/prof` affiche, avec actualisation toutes les 10 s :
étudiants en ligne, avancement par partie, étudiants en difficulté, activité récente, détail et chronologie
de chaque étudiant, export CSV.

- Accès protégé par un code enseignant (variable d'environnement `PROF_KEY` du projet Vercel).
- Stockage : Upstash Redis (intégration Vercel Marketplace, variables `KV_REST_API_URL` et `KV_REST_API_TOKEN`).
  Les données expirent après 30 jours ; le bouton « Effacer les données » les supprime avant une nouvelle séance.
- Le fichier ouvert hors ligne (`file://`) n'envoie rien.
