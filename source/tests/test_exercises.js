// Node tests: every part is validated with a correct solution and rejected with typical mistakes.
require('../src/sim.js'); require('../src/exercises.js');
const RL = globalThis.RL;
const EX = Object.fromEntries(RL.EXERCISES.map(e => [e.id, e]));
let fails = 0;

function ctxFor(ex, state) {
  const st = Object.assign({ answers: {}, order: ex.initialOrder || [], code: ex.initialCode || '', model: ex.initialModel ? ex.initialModel() : null, controls: {} }, state);
  if (ex.controls) for (const c of ex.controls) if (st.controls[c.id] === undefined) st.controls[c.id] = c.value;
  let sess = null;
  return { state: st, program: () => RL.buildProgram(ex, st), session: () => (sess = sess || new RL.Session({ rules: {} })), adopt: (s) => { sess = s; } };
}
function check(id, state, expectAll, label, mustFailName) {
  const ex = EX[id]; const ctx = ctxFor(ex, state);
  const res = ex.tests(ctx);
  const ok = res.every(r => r.ok);
  const good = expectAll ? ok : (!ok && (!mustFailName || res.some(r => !r.ok && !r.skip && r.name.includes(mustFailName))));
  if (!good) fails++;
  console.log(`${good ? 'PASS' : 'FAIL'}  ${id} ${label}`);
  if (!good || process.env.V) for (const r of res) console.log(`        ${r.ok ? '✓' : r.skip ? '·' : '✗'} ${r.name}${r.msg ? ' — ' + r.msg : ''}`);
  return res;
}

// 01, 02, 03 and 05b are question parts: the correct answers pass, any wrong answer fails that question only.
for (const id of ['p01', 'p02', 'p03', 'p05b']) {
  const ex = EX[id]; const good = {};
  for (const q of ex.questions) good[q.id] = Array.isArray(q.answer) ? q.answer.slice() : q.answer;
  check(id, { answers: good }, true, 'all answers right');
  ex.questions.forEach((q, i) => {
    const bad = { ...good, [q.id]: Array.isArray(q.answer) ? [q.answer[0]] : (q.answer + 1) % q.options.length };
    const res = check(id, { answers: bad }, false, `wrong answer to Q${i + 1}`, `Question ${i + 1}`);
    if (res.filter(r => !r.ok).length !== 1) { fails++; console.log('FAIL  only one question should fail'); }
  });
  check(id, { answers: {} }, false, 'no answers', 'Question 1');
  if (!ex.questions.every(q => q.why && q.options.length >= 2)) { fails++; console.log('FAIL  ' + id + ' question without explanation'); }
}
// 04
const p04 = { answers: { gb: 'getBody', cs: 'UTF_8', bc: 'basicConsume', q: 'payment.queue' } };
check('p04', p04, true, 'solution');
check('p04', { answers: { ...p04.answers, cs: 'US_ASCII' } }, false, 'wrong charset', 'intact');
check('p04', { answers: { ...p04.answers, q: 'orders' } }, false, 'wrong queue');
// 05
const goodModel = { exchanges: [{ name: 'orders.exchange', type: 'topic', durable: true }], queues: [{ name: 'payment.queue', durable: true }, { name: 'inventory.queue', durable: true }, { name: 'notification.queue', durable: true }], bindings: [{ ex: 'orders.exchange', q: 'payment.queue', key: 'order.created' }, { ex: 'orders.exchange', q: 'inventory.queue', key: 'order.created' }, { ex: 'orders.exchange', q: 'inventory.queue', key: 'order.cancelled' }, { ex: 'orders.exchange', q: 'notification.queue', key: 'order.*' }], consumers: { PaymentConsumer: 'payment.queue', InventoryConsumer: 'inventory.queue', NotificationConsumer: 'notification.queue' }, target: 'orders.exchange' };
check('p05', { model: goodModel }, true, 'solution');
check('p05', { model: { ...goodModel, bindings: goodModel.bindings.map(b => b.q === 'notification.queue' ? { ...b, key: 'order.#' } : b) } }, true, 'order.# also fine');
check('p05', { model: { ...goodModel, exchanges: [{ name: 'orders.exchange', type: 'direct', durable: true }] } }, false, 'direct exchange', 'Notification');
check('p05', { model: { ...goodModel, consumers: { ...goodModel.consumers, InventoryConsumer: 'payment.queue' } } }, false, 'shared queue', 'Inventory');
check('p05', { model: { ...goodModel, exchanges: [{ name: 'orders.exchange', type: 'fanout', durable: true }] } }, false, 'fanout', 'Payment');
// 06
const sol06 = RL.P06_CODE.replace('// TODO 2: confirm the message', 'channel.basicAck(deliveryTag, false);').replace('// TODO 3: refuse the message without putting it back in the queue', 'channel.basicReject(deliveryTag, false);').replace('"payment.queue", true,', '"payment.queue", false,');
check('p06', { code: sol06 }, true, 'solution (reject)');
check('p06', { code: sol06.replace('channel.basicReject(deliveryTag, false);', 'channel.basicNack(deliveryTag, false, false);') }, true, 'solution (nack)');
check('p06', { code: RL.P06_CODE }, false, 'initial code', 'manuel');
check('p06', { code: sol06.replace('channel.basicReject(deliveryTag, false);', 'channel.basicNack(deliveryTag, false, true);') }, false, 'requeue loop', 'invalide');
check('p06', { code: sol06.replace('        processPayment(message);\n        channel.basicAck(deliveryTag, false);', '        channel.basicAck(deliveryTag, false);\n        processPayment(message);') }, false, 'ack before processing', 'après traitement');
check('p06', { code: sol06.replace('"payment.queue", false,', '"payment.queue", true,') }, false, 'autoAck + manual ack');
// 07
const p07 = { answers: { exd: 'true', qd: 'true', pr: 'MessageProperties.PERSISTENT_TEXT_PLAIN' }, restartTested: true };
check('p07', p07, true, 'solution');
check('p07', { ...p07, answers: { ...p07.answers, pr: 'MessageProperties.TEXT_PLAIN' } }, false, 'transient message', '#7001');
check('p07', { ...p07, answers: { ...p07.answers, exd: 'false' } }, false, 'transient exchange', 'exchange');
check('p07', { ...p07, restartTested: false }, false, 'no manual restart', 'Test');
// 08
const p08 = { answers: { qm: 'basicQos', n: '1' } };
check('p08', p08, true, 'solution');
check('p08', { answers: { ...p08.answers, n: '0' } }, false, 'unlimited', 'lent');
check('p08', { answers: { ...p08.answers, n: '3' } }, false, 'prefetch 3', 'lent');
// 09
const p09 = { order: ['c1', 'c2', 'c3', 'c4'] };
check('p09', p09, true, 'solution');
check('p09', { order: ['c2', 'c1', 'c3', 'c4'] }, false, 'confirmSelect after publish', 'activées');
check('p09', { order: ['c1', 'c3', 'c2', 'c4'] }, false, 'wait before publish', 'échec');
check('p09', { order: ['c1', 'c2', 'c3', 'c4', 'd1'] }, false, 'basicAck used', 'basicAck');
check('p09', { order: ['c1', 'c2', 'c4'] }, false, 'no wait', 'échec');
// 10
const p10 = { answers: { a1: 'x-dead-letter-exchange', a2: 'x-dead-letter-routing-key', a3: 'payment.retry', a4: 'x-message-ttl', a5: '5000', a6: '', a7: 'payment.queue', a8: '3' } };
check('p10', p10, true, 'solution');
check('p10', { answers: { ...p10.answers, a5: '"5000"' } }, false, 'ttl as string', 'déploie');
check('p10', { answers: { ...p10.answers, a8: '5' } }, false, 'max 5', '#3003');
check('p10', { answers: { ...p10.answers, a7: 'payment.retry' } }, false, 'wrong return key', '#3002');
// 11
check('p11', { code: RL.P11_CODE }, false, 'initial broken system');
const sol11 = RL.P11_CODE.replace('"order.create");', '"order.created");').replace('"inventory.queue", true, inventoryCallback', '"inventory.queue", false, inventoryCallback').split('"orders.exchange", "order.created", null,').join('"orders.exchange", "order.created", MessageProperties.PERSISTENT_TEXT_PLAIN,').replace('"order.cancelled", null,', '"order.cancelled", MessageProperties.PERSISTENT_TEXT_PLAIN,');
check('p11', { code: sol11 }, true, 'solution');
check('p11', { code: sol11.replace('"order.created");\nchannel.queueBind("inventory.queue"', '"order.create");\nchannel.queueBind("inventory.queue"') }, false, 'typo kept', 'Payment');
check('p11', { code: sol11.replace('"inventory.queue", false, inventoryCallback', '"inventory.queue", true, inventoryCallback') }, false, 'autoAck kept', 'channel');

console.log(fails ? `\n${fails} FAILURE(S)` : '\nALL OK');
process.exit(fails ? 1 : 0);
