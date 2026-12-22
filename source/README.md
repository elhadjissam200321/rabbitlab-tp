# RabbitLab — TP interactif RabbitMQ

Atelier pratique hors ligne : « TP : Système distribué de gestion des commandes avec RabbitMQ ».
Le livrable pour les étudiants est un seul fichier : `dist/RabbitLab-TP.html`.
Il s'ouvre dans un navigateur récent (Chrome, Edge, Firefox, Safari), sans serveur, sans réseau et sans Docker.

## Contenu

| Fichier | Rôle |
|---|---|
| `src/sim.js` | Broker RabbitMQ simulé (moteur déterministe à temps simulé) et interpréteur d'un sous-ensemble de Java (analyse, vérification de type façon javac, exécution). |
| `src/exercises.js` | Les 11 parties du TP (et l'extension 05+) : énoncés, code de départ, scénarios, tests comportementaux, indices. |
| `src/project.js` | Génération du projet Maven réel (pom.xml, RabbitConfig, Producer, Consumer, README, docker-compose), écriture du ZIP et du rapport HTML. |
| `src/ui.js`, `src/style.css`, `src/index.html` | Interface type IDE : projet, éditeur, topologie animée, console, tests. |
| `build.js` | Assemble tout dans `dist/RabbitLab-TP.html` (aucune ressource externe). |
| `tests/test_exercises.js` | Pour chaque partie : la solution passe, les erreurs typiques échouent avec le bon message. |
| `tests/e2e.js` | Parcours complet dans Chrome sans réseau, par l'interface (glisser-déposer, champs, éditeur, builder, livrables). |
| `tests/gen_java.js` | Génère le projet Java pour plusieurs états d'avancement (à compiler avec javac). |

## Construire et tester

```
node build.js                 # produit dist/RabbitLab-TP.html
node tests/test_exercises.js  # tests du moteur et des 12 parties
node tests/e2e.js             # nécessite playwright et Chrome
```

Le projet exporté par les étudiants dépend de `com.rabbitmq:amqp-client:5.37.0` et se lance avec Maven (voir son README).

## Parcours

Obligatoire (≈ 30 min) : 01 Connexion, 02 Queues, 03 Publication, 04 Consommation, 05 Exchanges et bindings, 06 ACK/NACK, 11 Incident final.
Extensions : 05+ Types d'exchanges, 07 Durabilité, 08 Prefetch, 09 Publisher confirms, 10 Retry/DLX/DLQ.

## Limites (affichées aussi dans l'atelier)

L'exécution est simulée. L'interpréteur accepte les déclarations, appels de méthodes, lambdas, try/catch/finally, if/else et l'API du client Java utilisée dans le TP ;
les boucles, définitions de classes, tableaux et classes anonymes sont signalés comme non pris en charge plutôt que « compilés ».
La progression est enregistrée dans le navigateur (localStorage) ; si le stockage est bloqué, elle reste en mémoire pendant la session.

## Pages (style Exercism)

`#/` aperçu du parcours (progression, trophées) · `#/practice` exercices · `#/about` à propos de RabbitMQ ·
`#/ex/p01` page d'un exercice (cours, instructions, vidéos, ressources) · `#/edit/p01` éditeur.

Trophées : Débutant = parcours obligatoire terminé ; Intermédiaire = parcours obligatoire avec 8 tests échoués au maximum ;
Pro = toutes les parties avec 4 tests échoués au maximum. Les parties 02 et suivantes se débloquent après la partie 01.

## Ajouter les vidéos

Dans `src/ui.js`, objet `LESSONS`, chaque partie a `videos: [{ title: '…' }]`.
Ajoutez `src: 'videos/p01.mp4'` (fichier placé à côté de RabbitLab-TP.html) ou une URL de vidéo, puis `node build.js`.
Sans `src`, un emplacement « Vidéo à venir » est affiché.

## Interface de type Exercism et licence

Les pages (Aperçu, Exercices, À propos, page d'exercice) et l'éditeur reprennent la structure HTML et les feuilles de style du site exercism.org (https://github.com/exercism/website), publiées sous licence **GNU AGPL-3.0**. Les fichiers CSS et les polices sont dans `vendor/exercism/` (voir `LICENSE-NOTICE.md`). `build.js` les intègre au fichier unique, polices encodées en base64.
Les logos, le nom et les illustrations d'Exercism ne sont pas utilisés : les icônes sont des SVG propres à RabbitLab. En redistribuant RabbitLab, fournissez aussi son code source (ce dossier), comme l'exige l'AGPL.
Le code de l'interface est dans `src/xm_editor.js` et `src/xm_pages.js` (copiés dans `src/ui.js` lors de l'assemblage) et les ajustements de style dans `src/xm.css`.

