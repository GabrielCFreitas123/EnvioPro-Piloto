/**
 * Experimento: classifica retornos comerciais, sem alterar os contatos.
 * As datas são dias de calendário (AAAA-MM-DD), não horários de envio.
 * A tela deve fornecer "hoje" na data local de trabalho.
 */
const CLOSED = new Set(['fechado', 'perdido']);
const PRIORITY = { atrasado: 0, hoje: 1, sem_retorno: 2, futuro: 3 };

function isDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}

export function attentionQueue(contacts, today) {
  if (!isDay(today)) throw new RangeError('Data de referência inválida');
  if (!Array.isArray(contacts)) throw new TypeError('Contatos devem ser uma lista');
  const queue = [];
  const invalidDates = [];
  for (const contact of contacts) {
    if (CLOSED.has(contact.stage)) continue;
    const due = contact.nextFollowUp ?? null;
    if (due !== null && !isDay(due)) {
      invalidDates.push(contact.id);
      continue;
    }
    const attention = due === null ? 'sem_retorno' :
      due < today ? 'atrasado' : due === today ? 'hoje' : 'futuro';
    queue.push({ ...contact, attention });
  }
  queue.sort((a, b) => PRIORITY[a.attention] - PRIORITY[b.attention] ||
    (a.nextFollowUp ?? '').localeCompare(b.nextFollowUp ?? '') ||
    String(a.id).localeCompare(String(b.id), 'en'));
  return { queue, invalidDates };
}
