import test from 'node:test';
import assert from 'node:assert/strict';
import { attentionQueue } from '../lib/attention-queue.mjs';

const day = '2026-12-17';
const lead = (id, nextFollowUp, stage = 'novo', extra = {}) =>
  ({ id, nextFollowUp, stage, ...extra });

test('prioriza vencidos, hoje, sem data e futuros; vencidos mais antigos primeiro', () => {
  const { queue } = attentionQueue([
    lead('future', '2026-12-21'), lead('no-date', null), lead('late-new', '2026-12-16'),
    lead('today', day), lead('late-old', '2026-12-10'),
  ], day);
  assert.deepEqual(queue.map(x => x.id), ['late-old','late-new','today','no-date','future']);
  assert.deepEqual(queue.map(x => x.attention), ['atrasado','atrasado','hoje','sem_retorno','futuro']);
});
test('encerrados não entram e tipo e etapa não mudam com o atraso', () => {
  const list = [lead('old', '2026-12-01', 'em_proposta', { type: 'veiculo' }),
    lead('closed', day, 'fechado'), lead('lost', day, 'perdido')];
  const { queue } = attentionQueue(list, day);
  assert.deepEqual(queue, [{ ...list[0], attention: 'atrasado' }]);
  assert.equal(Object.hasOwn(list[0], 'attention'), false);
});
test('datas impossíveis são sinalizadas, não tratadas como vencidas', () => {
  const { queue, invalidDates } = attentionQueue([
    lead('bad', '2026-02-30'), lead('valid', '2028-02-29'),
  ], day);
  assert.deepEqual(queue.map(x => x.id), ['valid']);
  assert.deepEqual(invalidDates, ['bad']);
  assert.throws(() => attentionQueue([], '2026-13-01'), RangeError);
});
test('lista vazia e empate produzem resultado previsível', () => {
  assert.deepEqual(attentionQueue([], day), { queue: [], invalidDates: [] });
  assert.deepEqual(attentionQueue([lead('b', day), lead('a', day)], day).queue.map(x => x.id), ['a','b']);
});
