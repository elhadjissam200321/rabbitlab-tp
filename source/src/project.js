/* RabbitLab — deliverables: the Java project built from the student's validated choices,
 * a ZIP writer (store method) and the practical report. */
(function (G) {
'use strict';
const RL = G.RL = G.RL || {};

const J = (s) => JSON.stringify(s);
const NAMES = { PaymentConsumer: 'payment', InventoryConsumer: 'inventory', NotificationConsumer: 'notification' };

/* project = merged values recorded by validated parts: { host, queue, topology, manualAck, persistent, prefetch, confirms, retry, ... }
 * done = set of validated part ids */
function topologyOf(p, done) {
  if (done.has('p05') && p.topology) return p.topology;
  if (done.has('p02') && p.queue) return { exchanges: [], queues: [{ name: p.queue.name, durable: p.queue.durable }], bindings: [], consumers: { PaymentConsumer: p.queue.name }, target: '' };
  return null;
}

function rabbitConfig(p, done) {
  const t = topologyOf(p, done), L = [];
  const retry = done.has('p10') && p.retry;
  L.push('package tp.orders;', '', 'import com.rabbitmq.client.BuiltinExchangeType;', 'import com.rabbitmq.client.Channel;', 'import com.rabbitmq.client.Connection;', 'import com.rabbitmq.client.ConnectionFactory;', 'import com.rabbitmq.client.Delivery;', '', 'import java.io.IOException;', 'import java.util.HashMap;', 'import java.util.List;', 'import java.util.Map;', 'import java.util.concurrent.TimeoutException;', '');
  L.push('/**', ' * Configuration RabbitMQ du TP « Système distribué de gestion des commandes ».', ' * Généré par RabbitLab à partir des parties validées.', ' */', 'public final class RabbitConfig {', '');
  L.push(`    public static final String HOST = ${J(p.host || 'localhost')};`);
  const target = t && t.target ? t.target : '';
  L.push(`    /** Exchange sur lequel le Producer publie ("" = exchange par défaut). */`, `    public static final String EXCHANGE = ${J(target)};`);
  const qmap = {};
  if (t) for (const [c, q] of Object.entries(t.consumers || {})) if (q && NAMES[c]) qmap[NAMES[c]] = q;
  L.push(`    public static final String PAYMENT_QUEUE = ${J(qmap.payment || (p.queue && p.queue.name) || 'payment.queue')};`);
  L.push(`    public static final String INVENTORY_QUEUE = ${J(qmap.inventory || 'inventory.queue')};`);
  L.push(`    public static final String NOTIFICATION_QUEUE = ${J(qmap.notification || 'notification.queue')};`);
  if (retry) L.push('    public static final String RETRY_EXCHANGE = "orders.retry";', '    public static final String RETRY_QUEUE = "payment.retry.queue";', '    public static final String DEAD_LETTER_QUEUE = "payment.dlq";', `    public static final long RETRY_DELAY_MS = ${retry.ttl};`, `    public static final long MAX_RETRIES = ${retry.max};`);
  L.push('', '    private RabbitConfig() { }', '');
  L.push('    /** Partie 01 : connexion au broker. */', '    public static Connection newConnection() throws IOException, TimeoutException {');
  if (done.has('p01')) L.push('        ConnectionFactory factory = new ConnectionFactory();', '        factory.setHost(HOST);', '        return factory.newConnection();');
  else L.push('        // TODO Partie 01 non validée', '        throw new UnsupportedOperationException("Partie 01 non validée");');
  L.push('    }', '');
  L.push('    /** Parties 02, 05, 07 et 10 : déclaration de la topologie (opérations idempotentes). */', '    public static void declareTopology(Channel channel) throws IOException {');
  if (!t) L.push('        // TODO Parties 02 et 05 non validées');
  else {
    for (const x of t.exchanges) L.push(`        channel.exchangeDeclare(${J(x.name)}, BuiltinExchangeType.${x.type.toUpperCase()}, ${x.durable});`);
    if (retry) L.push('        channel.exchangeDeclare(RETRY_EXCHANGE, BuiltinExchangeType.DIRECT, true);', '        channel.queueDeclare(DEAD_LETTER_QUEUE, true, false, false, null);');
    for (const q of t.queues) {
      if (retry && q.name === (qmap.payment || 'payment.queue')) {
        L.push('', '        Map<String, Object> paymentArgs = new HashMap<>();', '        paymentArgs.put("x-dead-letter-exchange", RETRY_EXCHANGE);', '        paymentArgs.put("x-dead-letter-routing-key", "payment.retry");', `        channel.queueDeclare(${J(q.name)}, ${q.durable}, false, false, paymentArgs);`, '');
        L.push('        Map<String, Object> retryArgs = new HashMap<>();', '        retryArgs.put("x-message-ttl", RETRY_DELAY_MS);', '        retryArgs.put("x-dead-letter-exchange", "");', `        retryArgs.put("x-dead-letter-routing-key", ${J(q.name)});`, '        channel.queueDeclare(RETRY_QUEUE, true, false, false, retryArgs);', '        channel.queueBind(RETRY_QUEUE, RETRY_EXCHANGE, "payment.retry");', '');
      } else L.push(`        channel.queueDeclare(${J(q.name)}, ${q.durable}, false, false, null);`);
    }
    for (const b of t.bindings) L.push(`        channel.queueBind(${J(b.q)}, ${J(b.ex)}, ${J(b.key)});`);
  }
  L.push('    }');
  if (retry) {
    L.push('', '    /** Partie 10 : nombre de rejets déjà subis par ce message dans la file de paiement. */', '    @SuppressWarnings("unchecked")', '    public static long getRetryCount(Delivery delivery) {', '        Map<String, Object> headers = delivery.getProperties().getHeaders();', '        if (headers == null || !headers.containsKey("x-death")) {', '            return 0;', '        }', '        for (Map<String, Object> death : (List<Map<String, Object>>) headers.get("x-death")) {', '            if (PAYMENT_QUEUE.equals(String.valueOf(death.get("queue"))) && "rejected".equals(String.valueOf(death.get("reason")))) {', '                return (Long) death.get("count");', '            }', '        }', '        return 0;', '    }');
  }
  L.push('}', '');
  return L.join('\n');
}

function producer(p, done) {
  const t = topologyOf(p, done);
  const persistent = done.has('p07') && p.persistent;
  const confirms = done.has('p09');
  const viaDefault = !(t && t.target);
  const L = ['package tp.orders;', '', 'import com.rabbitmq.client.Channel;', 'import com.rabbitmq.client.Connection;'];
  if (persistent) L.push('import com.rabbitmq.client.MessageProperties;');
  L.push('', 'import java.nio.charset.StandardCharsets;', '', '/**', ' * Order Producer : publie un événement de commande.', ' * Usage : Producer [routingKey] [message]', ' */', 'public class Producer {', '', '    public static void main(String[] args) throws Exception {');
  L.push(`        String routingKey = args.length > 0 ? args[0] : ${J(viaDefault ? 'payment.queue' : 'order.created')};`);
  L.push(`        String message = args.length > 1 ? args[1] : ${J(p.message || 'Commande #1001 validée : 450 €')};`, '');
  if (!done.has('p03')) L.push('        // TODO Partie 03 non validée');
  L.push('        try (Connection connection = RabbitConfig.newConnection();', '             Channel channel = connection.createChannel()) {', '            RabbitConfig.declareTopology(channel);');
  if (confirms) L.push('            channel.confirmSelect();');
  L.push(`            channel.basicPublish(RabbitConfig.EXCHANGE, routingKey, ${persistent ? 'MessageProperties.PERSISTENT_TEXT_PLAIN' : 'null'},`, '                    message.getBytes(StandardCharsets.UTF_8));');
  if (confirms) L.push('            channel.waitForConfirmsOrDie(5000);');
  L.push('            System.out.println(" [x] Sent \'" + routingKey + "\' : \'" + message + "\'");', '        }', '    }', '}', '');
  return L.join('\n');
}

function consumer(p, done) {
  const manual = done.has('p06');
  const prefetch = done.has('p08') ? p.prefetch : null;
  const retry = done.has('p10') && p.retry;
  const L = ['package tp.orders;', '', 'import com.rabbitmq.client.Channel;', 'import com.rabbitmq.client.Connection;', 'import com.rabbitmq.client.DeliverCallback;', ...(retry && manual ? ['import com.rabbitmq.client.MessageProperties;'] : []), '', 'import java.nio.charset.StandardCharsets;', '',
    '/**', ' * Consumer d\'un service de la boutique : payment, inventory ou notification.', ' * Usage : Consumer <payment|inventory|notification>', ' */', 'public class Consumer {', '',
    '    static class InvalidOrderException extends Exception {', '        private static final long serialVersionUID = 1L;', '        InvalidOrderException(String message) { super(message); }', '    }', '', '    static class TemporaryFailureException extends Exception {', '        private static final long serialVersionUID = 1L;', '        TemporaryFailureException(String message) { super(message); }', '    }', '',
    '    public static void main(String[] args) throws Exception {', '        String service = args.length > 0 ? args[0] : "payment";', '        String queue;', '        if (service.equals("inventory")) {', '            queue = RabbitConfig.INVENTORY_QUEUE;', '        } else if (service.equals("notification")) {', '            queue = RabbitConfig.NOTIFICATION_QUEUE;', '        } else {', '            queue = RabbitConfig.PAYMENT_QUEUE;', '        }', '',
    '        Connection connection = RabbitConfig.newConnection();', '        Channel channel = connection.createChannel();', '        RabbitConfig.declareTopology(channel);'];
  if (prefetch) L.push(`        channel.basicQos(${prefetch});`);
  if (!done.has('p04')) L.push('        // TODO Partie 04 non validée');
  L.push('', '        DeliverCallback deliverCallback = (consumerTag, delivery) -> {', '            String message = new String(delivery.getBody(), StandardCharsets.UTF_8);', '            long tag = delivery.getEnvelope().getDeliveryTag();', '            System.out.println("[" + service + "] received: " + message);', '            try {', '                process(service, message);');
  if (manual) L.push('                channel.basicAck(tag, false);');
  L.push('                System.out.println("[" + service + "] done: " + message);');
  if (retry) {
    L.push('            } catch (TemporaryFailureException e) {');
    if (manual) L.push('                long retries = RabbitConfig.getRetryCount(delivery);', '                if (retries < RabbitConfig.MAX_RETRIES) {', '                    System.out.println("[" + service + "] failed, retry " + (retries + 1) + "/" + RabbitConfig.MAX_RETRIES + " in " + RabbitConfig.RETRY_DELAY_MS + " ms: " + message);', '                    channel.basicReject(tag, false);', '                } else {', '                    System.out.println("[" + service + "] failed " + (retries + 1) + " times, moved to " + RabbitConfig.DEAD_LETTER_QUEUE + ": " + message);', '                    channel.basicPublish("", RabbitConfig.DEAD_LETTER_QUEUE, MessageProperties.PERSISTENT_TEXT_PLAIN, delivery.getBody());', '                    channel.basicAck(tag, false);', '                }');
    else L.push('                System.out.println("[" + service + "] temporary failure: " + message);');
  }
  L.push('            } catch (' + (retry ? '' : 'TemporaryFailureException | ') + 'InvalidOrderException e) {', '                System.out.println("[" + service + "] rejected: " + message);');
  if (manual) L.push(retry ? ['                if (service.equals("payment")) {', '                    System.out.println("[" + service + "] moved to " + RabbitConfig.DEAD_LETTER_QUEUE + ": " + message);', '                    channel.basicPublish("", RabbitConfig.DEAD_LETTER_QUEUE, MessageProperties.PERSISTENT_TEXT_PLAIN, delivery.getBody());', '                    channel.basicAck(tag, false);', '                } else {', '                    channel.basicReject(tag, false);', '                }'].join('\n') : '                channel.basicReject(tag, false);');
  L.push('            }', '        };', `        channel.basicConsume(queue, ${manual ? 'false' : 'true'}, deliverCallback, consumerTag -> { });`, '        System.out.println(" [*] " + service + " waiting for messages on " + queue);', '    }', '',
    '    /** Traitement simulé : 1 s ; « INVALID » échoue définitivement, « DOWN » fait échouer temporairement le paiement. */', '    static void process(String service, String message) throws InvalidOrderException, TemporaryFailureException {', '        try {', '            Thread.sleep(1000);', '        } catch (InterruptedException e) {', '            Thread.currentThread().interrupt();', '        }', '        if (message.contains("INVALID")) {', '            throw new InvalidOrderException(message);', '        }', '        if (service.equals("payment") && message.contains("DOWN")) {', '            throw new TemporaryFailureException(message);', '        }', '    }', '}', '');
  return L.join('\n');
}

const POM = `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0"
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 http://maven.apache.org/xsd/maven-4.0.0.xsd">
  <modelVersion>4.0.0</modelVersion>
  <groupId>tp</groupId>
  <artifactId>orders-rabbitmq</artifactId>
  <version>1.0</version>

  <properties>
    <maven.compiler.release>17</maven.compiler.release>
    <project.build.sourceEncoding>UTF-8</project.build.sourceEncoding>
  </properties>

  <dependencies>
    <dependency>
      <groupId>com.rabbitmq</groupId>
      <artifactId>amqp-client</artifactId>
      <version>5.37.0</version>
    </dependency>
  </dependencies>

  <build>
    <plugins>
      <plugin>
        <groupId>org.codehaus.mojo</groupId>
        <artifactId>exec-maven-plugin</artifactId>
        <version>3.8.0</version>
      </plugin>
    </plugins>
  </build>
</project>
`;
const COMPOSE = `services:
  rabbitmq:
    image: rabbitmq:4-management
    ports:
      - "5672:5672"     # AMQP
      - "15672:15672"   # interface d'administration (guest / guest)
`;
function readme(p, done) {
  const t = topologyOf(p, done);
  const keys = t && t.target ? 'order.created' : 'payment.queue';
  return `# TP RabbitMQ : système distribué de gestion des commandes

Projet généré par RabbitLab à partir des parties validées pendant l'atelier.
L'atelier fonctionnait avec un broker **simulé** ; ce projet est prévu pour un vrai RabbitMQ.

## Prérequis
JDK 17 ou plus, Maven, et un broker RabbitMQ sur localhost:5672
(par exemple : \`docker compose up -d\`, avec le fichier docker-compose.yml fourni).

## Lancer
\`\`\`
mvn compile
mvn -q exec:java -Dexec.mainClass=tp.orders.Consumer -Dexec.args=payment
mvn -q exec:java -Dexec.mainClass=tp.orders.Consumer -Dexec.args=inventory
mvn -q exec:java -Dexec.mainClass=tp.orders.Consumer -Dexec.args=notification
mvn -q exec:java -Dexec.mainClass=tp.orders.Producer "-Dexec.args=${keys} Commande_1001"
\`\`\`
Lancez les consumers avant le Producer : ce sont eux qui déclarent les files.
Un message contenant INVALID est refusé ; un message contenant DOWN échoue temporairement.

Les avertissements SLF4J éventuels au démarrage sont sans conséquence.
`;
}
RL.projectFiles = function (p, done) {
  return [
    { path: 'pom.xml', text: POM },
    { path: 'src/main/java/tp/orders/RabbitConfig.java', text: rabbitConfig(p, done) },
    { path: 'src/main/java/tp/orders/Producer.java', text: producer(p, done) },
    { path: 'src/main/java/tp/orders/Consumer.java', text: consumer(p, done) },
    { path: 'docker-compose.yml', text: COMPOSE },
    { path: 'README.md', text: readme(p, done) }
  ];
};

/* ------------------------------------------------------------------ ZIP (store, no compression) */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
RL.zip = function (files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  const d = new Date(), dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF, dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
  for (const f of files) {
    const name = enc.encode(f.path), data = typeof f.text === 'string' ? enc.encode(f.text) : f.text, crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, dt, true); h.setUint16(12, dd, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, dt, true); c.setUint16(14, dd, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + data.length;
  }
  const csize = central.reduce((a, x) => a + x.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  const all = parts.concat(central, [new Uint8Array(e.buffer)]);
  const out = new Uint8Array(all.reduce((a, x) => a + x.length, 0)); let p = 0; for (const x of all) { out.set(x, p); p += x.length; }
  return out;
};

/* ------------------------------------------------------------------ report */
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mmss = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`; };
RL.report = function (o) {
  // o: { name, started, now, parts: [{ex, st, code}], svg, files }
  const mand = o.parts.filter(x => x.ex.mandatory), okM = mand.filter(x => x.st.status === 'done').length, okO = o.parts.filter(x => !x.ex.mandatory && x.st.status === 'done').length;
  const rows = o.parts.map(({ ex, st }) => `<tr><td>${ex.num}</td><td>${esc(ex.title)}</td><td>${ex.mandatory ? 'Obligatoire' : 'Extension'}</td><td class="${st.status}">${st.status === 'done' ? 'Validée' : st.status === 'progress' ? 'Commencée' : 'Non commencée'}</td><td>${st.attempts || 0}</td><td>${st.hints || 0}</td></tr>`).join('');
  const details = o.parts.filter(x => x.st.status !== 'todo').map(({ ex, st, code }) => `
  <section><h3>Partie ${ex.num} — ${esc(ex.title)}</h3>
  <p class="muted">${st.status === 'done' ? 'Validée' : 'Non validée'} · ${st.attempts || 0} lancement(s) des tests · ${st.hints || 0} indice(s)</p>
  ${st.results ? '<ul class="tests">' + st.results.map(r => `<li class="${r.ok ? 'ok' : 'ko'}">${r.ok ? '✓' : '✗'} ${esc(r.name)}${r.msg ? `<br><small>${esc(r.msg)}</small>` : ''}</li>`).join('') + '</ul>' : ''}
  <pre>${esc(code)}</pre></section>`).join('');
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Rapport TP RabbitMQ — ${esc(o.name || 'étudiant')}</title>
<style>body{font:14px/1.5 system-ui,sans-serif;color:#1d2126;max-width:900px;margin:32px auto;padding:0 20px}h1{font-size:22px;margin:0}h2{font-size:17px;margin-top:28px;border-bottom:2px solid #ff6a13;padding-bottom:4px}h3{font-size:15px;margin:22px 0 4px}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:6px 8px;text-align:left}th{background:#f4f4f2}.done{color:#14793a;font-weight:600}.progress{color:#b35900}.muted{color:#666;margin:0}
pre{background:#f6f6f4;border:1px solid #e2e2de;padding:10px;font:12px/1.45 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap}.tests{list-style:none;padding:0}.tests li{margin:2px 0}.ok{color:#14793a}.ko{color:#b3261e}.box{display:flex;gap:24px;flex-wrap:wrap}.box div{background:#f4f4f2;padding:10px 14px;border-radius:6px}
svg{max-width:100%;height:auto;background:#fbfcfd;border:1px solid #e3e6eb;border-radius:8px}</style></head><body>
<h1>Rapport de TP — Système distribué de gestion des commandes avec RabbitMQ</h1>
<p class="muted">Atelier RabbitLab (exécution simulée) · généré le ${esc(new Date(o.now).toLocaleString('fr-FR'))}</p>
<div class="box" style="margin-top:16px"><div><b>Étudiant(e)</b><br>${esc(o.name || '—')}</div><div><b>Parties obligatoires</b><br>${okM} / ${mand.length}</div><div><b>Extensions</b><br>${okO}</div><div><b>Durée</b><br>${mmss(o.now - o.started)}</div></div>
<h2>Progression</h2><table><tr><th>N°</th><th>Partie</th><th>Type</th><th>État</th><th>Tests lancés</th><th>Indices</th></tr>${rows}</table>
<h2>Architecture finale</h2>${o.svg || '<p class="muted">Non disponible.</p>'}
<h2>Fichiers du projet</h2><ul>${o.files.map(f => `<li><code>${esc(f.path)}</code></li>`).join('')}</ul>
<h2>Détail des parties</h2>${details || '<p class="muted">Aucune partie commencée.</p>'}
<h2>Code généré</h2>${o.files.filter(f => f.path.endsWith('.java')).map(f => `<h3>${esc(f.path.split('/').pop())}</h3><pre>${esc(f.text)}</pre>`).join('')}
<p class="muted" style="margin-top:30px">Les tests de ce rapport ont été exécutés dans un simulateur déterministe du broker et d'un sous-ensemble de Java ; aucun broker réel n'a été contacté pendant l'atelier.</p>
</body></html>`;
};
})(typeof window !== 'undefined' ? window : globalThis);
