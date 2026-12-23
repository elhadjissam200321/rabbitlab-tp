/* Parcours de l'atelier : 6 parties obligatoires (une par slide du cours) + 3 bonus.
   Questions faciles, sans code à écrire. Remplace la liste des exercices de code. */
(function () {
'use strict';
const RL = window.RL;
const quiz = RL.quizPart;
const S = (prompt, options, answer, why, clue, code) => ({ type: 'single', prompt, options, answer, why, clue, code });
const M = (prompt, options, answer, why, clue, code) => ({ type: 'multi', prompt, options, answer, why, clue, code });
const seed = (str) => { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; }; };
// les bonnes réponses ne sont pas toujours à la même place : on mélange les options (ordre fixe pour tout le monde)
const shuffle = (q, key) => { const rnd = seed(key), idx = q.options.map((_, i) => i); for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  q.options = idx.map(i => q.options[i]); const map = (a) => idx.indexOf(a); q.answer = Array.isArray(q.answer) ? q.answer.map(map) : map(q.answer); };
const part = (def) => { def.questions.forEach((q, i) => { q.id = 'q' + (i + 1); shuffle(q, def.id + q.id + 'rl'); }); return quiz(Object.assign({ file: 'Questions', project: () => ({}) }, def)); };

const LIST = [
part({ id: 'p01', num: '01', title: 'Architecture', level: 1, mandatory: true, points: 100, minutes: 2,
  brief: 'Qui envoie, qui reçoit, et quel est le rôle de RabbitMQ entre les deux ?',
  questions: [
    S('Quel est le rôle de RabbitMQ ?', ['Une base de données', 'Un intermédiaire (broker) qui reçoit, stocke et distribue des messages', 'Un serveur web', 'Un compilateur Java'], 1,
      'RabbitMQ est un broker de messages : il se place entre les applications.', 'Le mot « broker » veut dire intermédiaire.'),
    S('Le Producer est…', ['L’application qui envoie les messages', 'L’application qui lit les messages', 'La file d’attente', 'Le port réseau'], 0,
      'Le Producer produit (publie) les messages.', 'Produire = envoyer.'),
    S('Le Consumer est…', ['L’application qui envoie les messages', 'L’application qui lit et traite les messages d’une queue', 'Le broker', 'Un exchange'], 1,
      'Le Consumer consomme les messages qui arrivent dans sa queue.', 'Consommer = recevoir et traiter.'),
    S('Quel est l’avantage de la communication asynchrone ?', ['Le Producer attend la réponse du Consumer', 'Le Producer n’a pas besoin que le Consumer soit disponible au même moment', 'Les messages sont plus courts', 'Il n’y a plus besoin de réseau'], 1,
      'Le message attend dans la queue : le Producer et le Consumer travaillent chacun à son rythme.', 'Que se passe-t-il si le Consumer est arrêté ?'),
    S('Un même message peut-il arriver dans plusieurs queues ?', ['Non, jamais', 'Oui, si plusieurs queues sont liées à l’exchange et correspondent au message', 'Oui, mais seulement avec deux Producers', 'Seulement si le message est vide'], 1,
      'L’exchange copie le message dans chaque queue dont le binding correspond.', 'Pensez aux bindings.')
  ],
  hints: ['Le broker est au milieu, le Producer à gauche, le Consumer à droite.', 'Un exchange peut être lié à plusieurs queues.'] }),

part({ id: 'p02', num: '02', title: 'Connection et Channel', level: 1, mandatory: true, points: 100, minutes: 2,
  brief: 'Comment une application Java se connecte au broker.',
  questions: [
    S('Quel protocole utilise le client Java pour parler à RabbitMQ ?', ['HTTP', 'AMQP 0-9-1', 'FTP', 'SMTP'], 1,
      'AMQP 0-9-1 est le protocole de messagerie de RabbitMQ.', 'AMQP = Advanced Message Queuing Protocol.'),
    S('Sur quel port arrivent les connexions AMQP par défaut ?', ['80', '5672', '15672', '3306'], 1,
      '5672 est le port AMQP (5671 s’il est chiffré avec TLS).', 'Ce n’est pas le port de l’interface web.'),
    S('À quoi sert le port 15672 ?', ['À envoyer les messages', 'À l’interface web d’administration (navigateur)', 'À la base de données', 'Il ne sert à rien'], 1,
      'On ouvre http://localhost:15672 dans le navigateur pour voir les queues et les messages.', 'On l’ouvre dans un navigateur.'),
    S('Quelle phrase est juste ?', ['On ouvre une nouvelle Connection pour chaque message', 'La Connection est une connexion TCP ; à l’intérieur, on ouvre des Channels légers', 'Un Channel peut exister sans Connection', 'Connection et Channel sont la même chose'], 1,
      'Une Connection coûte cher ; les Channels sont légers et passent par la même Connection.', 'Lequel des deux est coûteux à ouvrir ?'),
    S('Dans quel ordre ouvre-t-on la communication ?', ['createChannel → newConnection → ConnectionFactory', 'ConnectionFactory → newConnection → createChannel', 'newConnection → createChannel → ConnectionFactory', 'createChannel → ConnectionFactory → newConnection'], 1,
      'On crée la fabrique, on ouvre la connexion, puis un channel dans cette connexion.', 'On ne peut pas utiliser un objet avant de l’avoir créé.')
  ],
  hints: ['5672 = AMQP ; 15672 = navigateur.', 'Fabrique → connexion → channel.'] }),

part({ id: 'p03', num: '03', title: 'Exchange et routing', level: 2, mandatory: true, points: 100, minutes: 2,
  brief: 'Comment un message trouve le chemin vers la bonne queue.',
  questions: [
    S('Le Producer publie son message vers…', ['Une queue directement', 'Un exchange', 'Le Consumer', 'Le port 15672'], 1,
      'Le Producer publie toujours sur un exchange ; c’est l’exchange qui choisit les queues.', 'Qui fait le routage ?'),
    S('Un binding, c’est…', ['Un message', 'Le lien entre un exchange et une queue, avec une binding key', 'Un type de Consumer', 'Un mot de passe'], 1,
      'Le binding relie l’exchange à une queue, avec une clé (binding key).', 'Binding = lien.'),
    S('La routing key est…', ['Une étiquette portée par le message, comparée aux binding keys', 'Le nom du broker', 'Le numéro de port', 'Le mot de passe de la queue'], 0,
      'Le message arrive avec une routing key ; l’exchange la compare aux binding keys.', 'Elle voyage avec le message.'),
    S('L’exchange par défaut a pour nom une chaîne vide "". Où envoie-t-il le message ?', ['Dans toutes les queues', 'Dans la queue dont le nom est égal à la routing key', 'Nulle part', 'Au Producer'], 1,
      'Avec l’exchange par défaut, la routing key est simplement le nom de la queue.', 'Comparez la routing key et le nom de la queue.'),
    S('Quel appel publie le message dans la queue payment.queue avec l’exchange par défaut ?', ['basicPublish("payment.queue", "", null, body)', 'basicPublish("", "payment.queue", null, body)', 'basicPublish(body, "payment.queue", null, "")', 'basicPublish("", "", null, "payment.queue")'], 1,
      'Ordre : exchange (""), routing key ("payment.queue"), propriétés, corps.', 'basicPublish(exchange, routingKey, props, body).')
  ],
  hints: ['Producer → exchange → (binding) → queue → Consumer.', 'basicPublish(exchange, routingKey, props, body).'] }),

part({ id: 'p04', num: '04', title: 'Les types d’exchanges', level: 2, mandatory: true, points: 100, minutes: 3,
  brief: 'Direct, fanout, topic, headers : qui reçoit le message ?',
  questions: [
    S('Exchange direct : le message arrive dans la queue si…', ['La routing key est identique à la binding key', 'Toujours, dans toutes les queues', 'Les en-têtes correspondent', 'La queue est vide'], 0,
      'Direct = correspondance exacte de la clé.', 'Direct = exactement la même clé.'),
    S('Exchange fanout : que se passe-t-il ?', ['Une seule queue reçoit le message', 'Toutes les queues liées reçoivent une copie, la clé est ignorée', 'Le message est refusé', 'Seule la première queue reçoit'], 1,
      'Fanout = diffusion à toutes les queues liées.', 'Fanout = diffuser.'),
    S('Exchange topic, binding « order.* ». Quelle routing key est reçue ?', ['order.created', 'order.eu.created', 'payment.created', 'order'], 0,
      '« * » remplace exactement un mot : order.created a deux mots, order + un mot.', '« * » = un seul mot après « order. ».'),
    S('Exchange topic, binding « order.# ». La clé « order.eu.created » est-elle reçue ?', ['Oui, car # = zéro ou plusieurs mots', 'Non, car # = un seul mot', 'Non, topic ne lit pas les points', 'Seulement si la queue est durable'], 0,
      '« # » accepte zéro, un ou plusieurs mots.', '# est plus large que *.'),
    S('Exchange headers avec x-match = any. Le message est reçu si…', ['Tous les en-têtes correspondent', 'Au moins un en-tête correspond', 'La routing key correspond', 'Il n’a aucun en-tête'], 1,
      'any = un seul suffit ; all = il faut tous les en-têtes.', 'any = n’importe lequel.')
  ],
  hints: ['direct = clé exacte ; fanout = tout le monde ; topic = motifs ; headers = en-têtes.', '* = un mot ; # = zéro ou plusieurs mots.'] }),

part({ id: 'p05', num: '05', title: 'Queues et durabilité', level: 3, mandatory: true, points: 100, minutes: 2,
  brief: 'Les paramètres d’une queue et comment ne pas perdre les messages.',
  questions: [
    S('Une queue, c’est…', ['Une file qui garde les messages jusqu’à ce qu’un Consumer les lise', 'Un programme Java', 'Un port réseau', 'Un exchange'], 0,
      'La queue stocke les messages en attendant les Consumers.', 'Queue = file d’attente.'),
    S('durable = true veut dire…', ['La queue survit au redémarrage du broker', 'La queue est plus rapide', 'La queue est réservée à un seul Consumer', 'La queue est supprimée après lecture'], 0,
      'Une queue durable existe encore après un redémarrage du broker.', 'Durable = qui dure.'),
    S('exclusive = true veut dire…', ['La queue est réservée à la connexion qui l’a créée', 'La queue est partagée par tout le monde', 'La queue est persistante', 'La queue accepte un seul message'], 0,
      'Une queue exclusive appartient à une seule connexion et disparaît avec elle.', 'Exclusive = pour un seul.'),
    S('autoDelete = true veut dire…', ['La queue est supprimée quand son dernier Consumer se désabonne', 'Les messages sont supprimés tout de suite', 'La queue se recrée toute seule', 'La queue n’accepte pas de Consumer'], 0,
      'autoDelete supprime la queue quand plus aucun Consumer ne l’écoute.', 'Auto-suppression… quand ?'),
    S('Pour qu’un message survive au redémarrage du broker, il faut…', ['Seulement une queue durable', 'Seulement un message persistant', 'Une queue durable ET un message persistant (PERSISTENT_TEXT_PLAIN)', 'Rien, RabbitMQ garde tout'], 2,
      'La queue durable survit, et le message persistant est écrit sur disque. Il faut les deux (et un exchange durable).', 'La queue ET le message.')
  ],
  hints: ['queueDeclare(nom, durable, exclusive, autoDelete, arguments).', 'Durable = la queue ; persistant = le message.'] }),

part({ id: 'p06', num: '06', title: 'ACK et NACK', level: 3, mandatory: true, points: 100, minutes: 2,
  brief: 'Comment le Consumer confirme ou refuse un message.',
  questions: [
    S('Avec autoAck = true…', ['Le broker considère le message traité dès qu’il l’envoie', 'Le Consumer doit appeler basicAck', 'Le message n’est jamais supprimé', 'Le message est envoyé deux fois'], 0,
      'En autoAck, le message est oublié par le broker dès la livraison : s’il y a une panne, il est perdu.', 'auto = automatique.'),
    S('Avec autoAck = false, le Consumer plante avant d’envoyer l’ACK. Que devient le message ?', ['Il est perdu', 'Il revient dans la queue et sera relivré', 'Il part au Producer', 'Il est envoyé à toutes les queues'], 1,
      'Sans ACK, le broker remet le message dans la queue : aucune commande perdue.', 'Le broker n’a pas reçu de confirmation.'),
    S('basicAck(tag, false) sert à…', ['Confirmer que le message a été bien traité', 'Refuser le message', 'Publier un message', 'Créer une queue'], 0,
      'ACK = acknowledgement = « c’est bon, traité ».', 'ACK = confirmation.'),
    S('basicNack(tag, false, true) : le dernier argument true (requeue) veut dire…', ['Le message est supprimé', 'Le message est remis dans la queue', 'Le message est confirmé', 'Le Consumer s’arrête'], 1,
      'requeue = true : le message refusé retourne dans la queue.', 'requeue = remettre en file.'),
    S('basicReject(tag, false) fait quoi ?', ['Il confirme le message', 'Il refuse le message sans le remettre dans la queue', 'Il remet le message dans la queue', 'Il redémarre le broker'], 1,
      'Reject avec requeue = false : le message ne revient pas (supprimé, ou envoyé en DLQ si elle est configurée).', 'false = pas de retour en file.')
  ],
  hints: ['autoAck = true : automatique ; false : manuel avec basicAck.', 'Le dernier booléen de basicNack/basicReject = requeue.'] }),

part({ id: 'b1', num: 'B1', title: 'Bonus · Prefetch', level: 4, mandatory: false, bonus: true, points: 100, minutes: 2,
  brief: 'Bonus : répartir le travail entre plusieurs Consumers.',
  questions: [
    S('Deux Consumers écoutent la même queue. Comment sont répartis les messages ?', ['Chacun reçoit une copie de tous les messages', 'Les messages sont partagés : chaque message va à un seul Consumer', 'Seul le premier Consumer reçoit', 'Les messages sont perdus'], 1,
      'Sur une même queue, les Consumers se partagent les messages (round-robin).', 'Partager ≠ copier.'),
    S('channel.basicQos(1) veut dire…', ['Un Consumer n’a qu’un message non acquitté à la fois', 'Le Consumer lit un seul message puis s’arrête', 'La queue garde un seul message', 'Le broker accepte un seul Producer'], 0,
      'Le prefetch limite les messages en cours (non acquittés) par Consumer.', 'Qos = qualité de service : une limite.'),
    S('Quel est l’intérêt de basicQos(1) ?', ['Le Consumer rapide reçoit plus de messages que le lent', 'Les messages vont plus vite sur le réseau', 'Les messages deviennent persistants', 'Il remplace basicAck'], 0,
      'Le Consumer lent ne bloque plus de messages : le rapide prend la suite.', 'Pensez à un worker lent et un rapide.'),
    S('Le prefetch fonctionne avec…', ['L’acquittement manuel (autoAck = false)', 'autoAck = true', 'L’exchange fanout seulement', 'Le port 15672'], 0,
      'Sans ACK manuel, il n’y a pas de messages « non acquittés » à limiter.', 'Il compte les messages pas encore acquittés.')
  ],
  hints: ['Prefetch = nombre de messages non acquittés autorisés.', 'Il faut des ACK manuels pour que le prefetch serve.'] }),

part({ id: 'b2', num: 'B2', title: 'Bonus · Publisher confirms', level: 4, mandatory: false, bonus: true, points: 100, minutes: 2,
  brief: 'Bonus : comment le Producer sait que le broker a reçu le message.',
  questions: [
    S('Un publisher confirm, c’est…', ['Le broker qui confirme au Producer qu’il a bien pris le message', 'Le Consumer qui confirme au broker', 'Le Producer qui confirme au Consumer', 'Un mot de passe'], 0,
      'Le confirm va du broker vers le Producer.', 'Qui confirme à qui ?'),
    S('Quelle méthode active les confirmations sur le channel ?', ['confirmSelect()', 'basicAck()', 'basicQos()', 'queueBind()'], 0,
      'channel.confirmSelect() met le channel en mode confirm.', 'Le nom contient « confirm ».'),
    S('waitForConfirmsOrDie(5000) fait quoi ?', ['Attend la confirmation du broker, et lève une exception en cas de refus ou après 5 s', 'Supprime le message après 5 s', 'Redémarre le broker', 'Attend 5 s puis publie'], 0,
      'Le Producer attend le « ok » du broker ; sinon, une exception est levée.', 'OrDie = sinon erreur.'),
    S('Publisher confirm et ACK du Consumer, c’est pareil ?', ['Oui', 'Non : confirm = broker → Producer ; ACK = Consumer → broker', 'Non : les deux vont du Producer au Consumer', 'Oui, mais seulement avec fanout'], 1,
      'Le confirm dit « le broker a pris le message », l’ACK dit « le Consumer l’a traité ».', 'Regardez le sens de chaque confirmation.')
  ],
  hints: ['confirmSelect → basicPublish → waitForConfirmsOrDie.', 'Confirm : broker → Producer. ACK : Consumer → broker.'] }),

part({ id: 'b3', num: 'B3', title: 'Bonus · Retry et DLQ', level: 4, mandatory: false, bonus: true, points: 100, minutes: 2,
  brief: 'Bonus : que faire des messages qui échouent.',
  questions: [
    S('Une DLQ (dead letter queue), c’est…', ['Une queue qui reçoit les messages en échec', 'Une queue supprimée', 'Le port de l’administration', 'Un type d’exchange'], 0,
      'Les messages rejetés ou expirés y sont rangés pour être analysés.', 'Dead letter = lettre morte.'),
    S('Quel argument de queue indique où envoyer un message rejeté ?', ['x-dead-letter-exchange', 'x-max-length', 'durable', 'autoDelete'], 0,
      'x-dead-letter-exchange donne l’exchange qui reçoit les messages « morts ».', 'Cherchez « dead-letter » dans le nom.'),
    S('x-message-ttl = 5000 veut dire…', ['Les messages vivent 5 secondes dans cette queue', 'La queue garde 5000 messages', 'Le port est 5000', 'Le Consumer attend 5000 messages'], 0,
      'TTL = time to live, en millisecondes : 5000 ms = 5 s.', 'TTL = durée de vie.'),
    S('Un service réessaie un message 3 fois au maximum. Si les 3 essais échouent, le message…', ['Est remis à l’infini dans la queue', 'Part dans la DLQ', 'Est renvoyé au Producer', 'Est copié dans toutes les queues'], 1,
      'On réessaie un nombre limité de fois, puis on range le message en DLQ.', 'On ne réessaie pas à l’infini.')
  ],
  hints: ['DLX = exchange des messages morts ; DLQ = la queue où ils arrivent.', 'TTL en millisecondes.'] })
];

RL.CODE_EXERCISES = RL.EXERCISES;
RL.EXERCISES = LIST;
})();
