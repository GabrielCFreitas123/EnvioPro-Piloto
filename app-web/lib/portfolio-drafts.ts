import { normalizeDraft } from './campaign-input.ts';

export const portfolioDraftKey = 'enviopro-portfolio:drafts:v1';
export const isExampleAddress = (email: string) => /@(example\.com|example\.net|example\.org|example\.test)$/i.test(email.trim());
export type PortfolioDraft = ReturnType<typeof normalizeDraft> & { id: string; created_at: string };

export function listPortfolioDrafts(storage: Pick<Storage, 'getItem'>): PortfolioDraft[] {
  const value = JSON.parse(storage.getItem(portfolioDraftKey) ?? '[]');
  return Array.isArray(value) ? value : [];
}

export function savePortfolioDraft(storage: Pick<Storage, 'getItem' | 'setItem'>, input: unknown) {
  const draft = normalizeDraft(input);
  if (!draft.contacts.every(({ email }) => isExampleAddress(email))) {
    throw new Error('Na demonstração, use somente e-mails de exemplo, como ana@example.test.');
  }
  const entry = { ...draft, id: crypto.randomUUID(), created_at: new Date().toISOString() };
  const existing = listPortfolioDrafts(storage);
  if (existing.length >= 20) throw new Error('A demonstração aceita até 20 rascunhos neste navegador.');
  storage.setItem(portfolioDraftKey, JSON.stringify([entry, ...existing]));
  return entry;
}
