'use client';

import { useState, type ChangeEvent } from 'react';
import type { Contact } from '@/lib/contacts';
import { attentionQueue } from '@/lib/attention-queue.mjs';

const types = ['Sem tipo', 'Veículo', 'Imóvel', 'Serviços', 'Outro'] as const;
const stages = [
  ['novo', 'Novo'], ['em_conversa', 'Em conversa'],
  ['em_proposta', 'Proposta enviada'], ['fechado', 'Fechado'], ['perdido', 'Perdido'],
] as const;
const attentionLabel = {
  atrasado: 'Atrasado', hoje: 'Para hoje',
  sem_retorno: 'Sem data de retorno', futuro: 'Agendado',
};
type Profile = { type: string; stage: string; nextFollowUp: string | null };
const defaults: Profile = { type: 'Sem tipo', stage: 'novo', nextFollowUp: null };

function dayOffset(offset: number) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-');
}
const sample = [
  { id: 'ex-ana', nome: 'Ana (exemplo)', profile: (today: string) => ({ type: 'Veículo', stage: 'em_conversa', nextFollowUp: today }) },
  { id: 'ex-bruno', nome: 'Bruno (exemplo)', profile: () => ({ type: 'Imóvel', stage: 'em_proposta', nextFollowUp: dayOffset(-1) }) },
  { id: 'ex-lia', nome: 'Lia (exemplo)', profile: () => ({ ...defaults }) },
];

export function AttentionPanel({ contacts }: { contacts: Contact[] }) {
  const [profiles, setProfiles] = useState<Map<string, Profile>>(() => new Map());
  const [demo, setDemo] = useState(false);
  const [filter, setFilter] = useState('');
  const [limit, setLimit] = useState(10);
  const today = dayOffset(0);
  const usingDemo = contacts.length === 0 && demo;
  const rows = usingDemo
    ? sample.map(x => ({ id: x.id, nome: x.nome, email: '', ...(profiles.get(x.id) ?? x.profile(today)) }))
    : contacts.map(x => ({ id: x.email, nome: x.nome || x.email, email: x.email, ...(profiles.get(x.email) ?? defaults) }));
  const { queue } = attentionQueue(rows, today);
  const filtered = (filter ? queue.filter(x => x.type === filter) : queue);
  const inactive = rows.filter(x => x.stage === 'fechado' || x.stage === 'perdido');
  function change(id: string, profile: Profile, patch: Partial<Profile>) {
    setProfiles(prev => new Map(prev).set(id, { ...profile, ...patch }));
  }
  function filterType(e: ChangeEvent<HTMLSelectElement>) {
    setFilter(e.target.value);
    setLimit(10);
  }

  return (
    <section className="my-5 grid gap-3 rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="attention-title">
      <div>
        <p className="eyebrow">Contatos · Acompanhamento</p>
        <h2 className="text-xl font-bold" id="attention-title">Quem precisa de retorno?</h2>
        <p className="text-sm text-muted-foreground">Os atrasados vêm primeiro. Tipo, etapa e data de retorno são informações separadas.</p>
        <p className="text-sm text-muted-foreground">As edições desta prévia não são salvas nem disparam e-mails.</p>
      </div>
      {!contacts.length && !usingDemo ? (
        <div className="flex flex-wrap items-center gap-3">
          <p>Importe uma planilha no editor abaixo ou teste com exemplos fictícios.</p>
          <button type="button" className="rounded-md border px-3 py-2 font-semibold" onClick={() => { setDemo(true); setFilter(''); }}>Usar contatos fictícios</button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            {usingDemo && <strong>Lista de exemplo</strong>}
            <label className="flex items-center gap-2">Tipo de contato
              <select value={filter} onChange={filterType} className="rounded-md border bg-background p-2">
                <option value="">Todos</option>
                {types.map(x => <option key={x}>{x}</option>)}
              </select>
            </label>
            <p role="status">{filtered.length} na fila · {filtered.filter(x => x.attention === 'atrasado').length} em atraso</p>
          </div>
          {!filtered.length && <p>Nenhum retorno nessa seleção. Experimente outro tipo.</p>}
          <ul className="grid gap-2" aria-label="Fila de retornos">
            {filtered.slice(0, limit).map(row => (
              <li key={row.id} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-4">
                <div><strong className="break-all">{row.nome}</strong><p>{attentionLabel[row.attention]}</p></div>
                <label className="grid gap-1">Tipo <span className="sr-only">de {row.nome}</span>
                  <select className="min-w-0 rounded-md border bg-background p-2" value={row.type} onChange={e => change(row.id, row, { type: e.target.value })}>
                    {types.map(x => <option key={x}>{x}</option>)}
                  </select>
                </label>
                <label className="grid gap-1">Etapa <span className="sr-only">de {row.nome}</span>
                  <select className="min-w-0 rounded-md border bg-background p-2" value={row.stage} onChange={e => change(row.id, row, { stage: e.target.value })}>
                    {stages.map(([x, name]) => <option key={x} value={x}>{name}</option>)}
                  </select>
                </label>
                <label className="grid gap-1">Próximo retorno <span className="sr-only">de {row.nome}</span>
                  <input type="date" className="min-w-0 rounded-md border bg-background p-2" value={row.nextFollowUp ?? ''} onChange={e => change(row.id, row, { nextFollowUp: e.target.value || null })} />
                </label>
              </li>
            ))}
          </ul>
          {filtered.length > limit && <button type="button" className="w-fit rounded-md border px-3 py-2" onClick={() => setLimit(x => x + 10)}>Ver mais contatos</button>}
          {!!inactive.length && (
            <details><summary>{inactive.length} encerrados fora da fila</summary>
              <ul>{inactive.map(row => <li key={row.id} className="flex flex-wrap items-center gap-2 py-1"><span>{row.nome}</span>
                <button type="button" className="rounded-md border px-2 py-1" onClick={() => change(row.id, row, { stage: 'em_conversa' })}>Reabrir<span className="sr-only"> {row.nome}</span></button>
              </li>)}</ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
