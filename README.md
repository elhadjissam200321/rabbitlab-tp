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
