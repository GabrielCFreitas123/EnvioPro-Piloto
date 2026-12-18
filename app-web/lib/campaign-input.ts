import { normalizeContacts } from './contacts.ts';

const maxBytes = 2_000_000;

export class DraftInputError extends Error {
  constructor(publicStatus: 400 | 413 | 415, message: string) {
    super(message);
    this.publicStatus = publicStatus;
  }
  readonly publicStatus: 400 | 413 | 415;
}

export async function readDraft(request: Request) {
  if (
    request.headers
      .get('content-type')
      ?.split(';', 1)[0]
      .trim()
      .toLowerCase() !== 'application/json'
  ) {
    throw new DraftInputError(
      415,
      'Use o formato JSON para salvar o rascunho.',
    );
  }
  if (Number(request.headers.get('content-length')) > maxBytes) {
    throw new DraftInputError(413, 'Campanha muito grande.');
  }
  if (!request.body) throw new DraftInputError(400, 'Rascunho vazio.');
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let json = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new DraftInputError(413, 'Campanha muito grande.');
      }
      json += decoder.decode(chunk.value, { stream: true });
    }
    json += decoder.decode();
  } catch (error) {
    if (error instanceof DraftInputError) throw error;
    throw new DraftInputError(400, 'Não foi possível ler o rascunho.');
  } finally {
    reader.releaseLock();
  }

  let record: unknown;
  try {
    record = JSON.parse(json);
  } catch {
    throw new DraftInputError(400, 'Rascunho com JSON inválido.');
  }
  return normalizeDraft(record);
}

export function normalizeDraft(record: unknown) {
  const invalid = () =>
    new DraftInputError(
      400,
      'Confira o nome, a mensagem e os destinatários. Limite de 1.000 contatos.',
    );
  if (typeof record !== 'object' || record === null || Array.isArray(record))
    throw invalid();
  const { name, subject, body, contacts } = record as Record<string, unknown>;
  const validText = (x: unknown, limit: number): x is string =>
    typeof x === 'string' && x.length <= limit && Boolean(x.trim());
  if (
    !validText(name, 120) ||
    !validText(subject, 200) ||
    !validText(body, 20_000) ||
    !Array.isArray(contacts) ||
    contacts.length < 1 ||
    contacts.length > 1000
  )
    throw invalid();

  const rows = contacts.map((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw invalid();
    const { nome, email } = value as Record<string, unknown>;
    if (typeof nome !== 'string' || nome.length > 200 || !validText(email, 254))
      throw invalid();
    return [nome, email];
  });
  const checked = normalizeContacts(rows, 1, 0);
  if (
    checked.length !== rows.length ||
    checked.some((x) => x.status !== 'Válido')
  )
    throw invalid();
  return {
    name: name.trim(),
    subject: subject.trim(),
    body,
    contacts: checked,
  };
}
