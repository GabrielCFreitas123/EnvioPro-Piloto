export type Contact = {
  nome: string;
  email: string;
  status: 'Válido' | 'Repetido' | 'Inválido';
};
export function parseCsv(text: string): string[][] {
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const delimiter =
    (first.match(/;/g) || []).length > (first.match(/,/g) || []).length
      ? ';'
      : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === delimiter && !quoted) {
      row.push(cell);
      cell = '';
    } else if ((c === '\n' || c === '\r') && !quoted) {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (quoted)
    throw new Error(
      'A planilha contém aspas não fechadas. Salve novamente como CSV.',
    );
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}
export function normalizeContacts(
  rows: string[][],
  emailIndex: number,
  nameIndex: number,
): Contact[] {
  const seen = new Set<string>();
  return rows
    .filter((r) => r.some((c) => c.trim()))
    .map((r) => {
      const email = (r[emailIndex] || '').trim().toLowerCase();
      const nome = (r[nameIndex] || '').trim();
      let status: Contact['status'] = 'Válido';
      if (
        !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) ||
        email.length > 254
      )
        status = 'Inválido';
      else if (seen.has(email)) status = 'Repetido';
      else seen.add(email);
      return { nome, email, status };
    });
}
export function personalize(
  text: string,
  contact: { nome: string; email: string },
) {
  return text.replace(
    /\{\{(nome|email)\}\}/g,
    (_, field: 'nome' | 'email') => contact[field] ?? '',
  );
}
