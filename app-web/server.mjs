import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';
import { DraftInputError, readDraft } from './lib/campaign-input.ts';
import { createSimulationStore, SimulationError, sectors } from './lib/simulation.mjs';
import { LOCAL_ORIGIN as origin, acceptsLocalHost, acceptsLocalWrite } from './lib/campaign-access.ts';

const dist = new URL('./dist/client/', import.meta.url);
const index = await readFile(new URL('index.html', dist));
const local = new URL('./.local/', import.meta.url);
await mkdir(local, { recursive: true });
const db = new DatabaseSync(new URL('enviopro.sqlite3', local));
db.exec(await readFile(new URL('./drizzle/0000_flowery_pixie.sql', import.meta.url), 'utf8'));
db.exec(await readFile(new URL('./drizzle/0001_simulation_history.sql', import.meta.url), 'utf8'));
db.exec(await readFile(new URL('./drizzle/0002_simulated_responses.sql', import.meta.url), 'utf8'));
db.exec(await readFile(new URL('./drizzle/0003_simulated_opt_outs.sql', import.meta.url), 'utf8'));
const simulations = createSimulationStore(db, await readFile(new URL('./public/modelo-enviopro-consorcio.csv', import.meta.url), 'utf8'));
const listDrafts = db.prepare('SELECT id, name, subject, body, contacts, created_at FROM campaigns ORDER BY created_at DESC, id');
const insertDraft = db.prepare('INSERT INTO campaigns (id, name, subject, body, contacts, created_at) VALUES (?, ?, ?, ?, ?, ?)');
const publicFiles = new Map([
  ['/favicon.svg', 'image/svg+xml'],
  ['/modelo-contatos.csv', 'text/csv; charset=utf-8'],
  ['/modelo-enviopro-consorcio.csv', 'text/csv; charset=utf-8'],
]);
const assetTypes = { js: 'text/javascript', css: 'text/css', woff2: 'font/woff2' };

function json(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  if (!acceptsLocalHost(req.headers.host)) return json(res, 403, { error: 'Use o endereço local informado no terminal.' });
  const path = req.url?.split('?')[0] ?? '';
  const optOutPath = /^\/api\/simulacoes\/([0-9a-f-]{36})\/([a-z]{1,20})\/descadastro$/.exec(path);
  if (optOutPath) {
    if (req.method !== 'POST') return json(res, 405, { error: 'Método não permitido.' });
    if (!acceptsLocalWrite(req.headers.origin)) return json(res, 403, { error: 'Abra o aplicativo no endereço local.' });
    const [, draft, sector] = optOutPath;
    const params = new URLSearchParams(req.url.slice(path.length + 1));
    try {
      const result = simulations.recordOptOut(draft, sector, params.get('contato') ?? '');
      return json(res, result.reused ? 200 : 201, result);
    } catch (e) {
      if (e instanceof SimulationError) return json(res, e.status, { error: e.message });
      return json(res, 500, { error: 'Não foi possível registrar o descadastro simulado.' });
    }
  }
  const responsePath = /^\/api\/simulacoes\/([0-9a-f-]{36})\/([a-z]{1,20})\/respostas$/.exec(path);
  if (responsePath) {
    if (req.method !== 'POST') return json(res, 405, { error: 'Método não permitido.' });
    if (!acceptsLocalWrite(req.headers.origin)) return json(res, 403, { error: 'Abra o aplicativo no endereço local.' });
    const [, draft, sector] = responsePath;
    const params = new URLSearchParams(req.url.slice(path.length + 1));
    try {
      const result = simulations.recordResponse(draft, sector, params.get('contato') ?? '', params.get('tipo') ?? '');
      return json(res, result.reused ? 200 : 201, result);
    } catch (e) {
      if (e instanceof SimulationError) return json(res, e.status, { error: e.message });
      return json(res, 500, { error: 'Não foi possível registrar a resposta simulada.' });
    }
  }
  const simulationPath = /^\/api\/simulacoes\/([0-9a-f-]{36})\/([a-z]{1,20})$/.exec(path);
  if (simulationPath) {
    const [, draft, sector] = simulationPath;
    if (!sectors.has(sector)) return json(res, 400, { error: 'Escolha um setor da simulação.' });
    if (req.method === 'GET') return json(res, 200, simulations.read(draft, sector));
    if (req.method !== 'POST') return json(res, 405, { error: 'Método não permitido.' });
    if (!acceptsLocalWrite(req.headers.origin)) return json(res, 403, { error: 'Abra o aplicativo no endereço local.' });
    try {
      const result = simulations.simulate(draft, sector);
      return json(res, result.reused ? 200 : 201, result);
    } catch (e) {
      if (e instanceof SimulationError) return json(res, e.status, { error: e.message });
      return json(res, 500, { error: 'Não foi possível registrar a simulação.' });
    }
  }
  if (path === '/api/campaigns') {
    if (req.method === 'GET') return json(res, 200, listDrafts.all().map(row => ({ ...row, contacts: JSON.parse(row.contacts) })));
    if (req.method !== 'POST') return json(res, 405, { error: 'Método não permitido.' });
    if (!acceptsLocalWrite(req.headers.origin)) return json(res, 403, { error: 'Abra o aplicativo no endereço local.' });
    try {
      const headers = Object.entries(req.headers).filter(([, value]) => typeof value === 'string');
      const request = new Request(origin + path, { method: 'POST', headers, body: Readable.toWeb(req), duplex: 'half' });
      const draft = await readDraft(request);
      const id = randomUUID();
      insertDraft.run(id, draft.name, draft.subject, draft.body, JSON.stringify(draft.contacts), new Date().toISOString());
      return json(res, 201, { id });
    } catch (error) {
      if (error instanceof DraftInputError) return json(res, error.publicStatus, { error: error.message });
      return json(res, 500, { error: 'Não foi possível salvar o rascunho local.' });
    }
  }
  if (req.method !== 'GET') return json(res, 405, { error: 'Método não permitido.' });
  if (path === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(index);
  }
  const asset = /^\/assets\/[A-Za-z0-9_-]+\.(js|css|woff2)$/.exec(path);
  const type = asset ? assetTypes[asset[1]] : publicFiles.get(path);
  if (type) {
    try {
      const data = await readFile(new URL(path.slice(1), dist));
      res.writeHead(200, { 'Content-Type': type });
      return res.end(data);
    } catch { /* File not found in build. */ }
  }
  return json(res, 404, { error: 'Página não encontrada.' });
});
server.listen(8787, '127.0.0.1', () => console.log(`EnvioPro local: ${origin}`));
