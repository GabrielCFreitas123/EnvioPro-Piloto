/// <reference types="vite/client" />
'use client';
import { useEffect, useRef, useState } from 'react';
import {
  Upload,
  Send,
  FileSpreadsheet,
  ArrowRight,
  Mail,
  CheckCircle2,
  Download,
} from 'lucide-react';
import { CampaignSimulation } from '@/components/campaign-simulation';
import { AttentionPanel } from '@/components/attention-panel';
import { RoadmapMenu } from '@/components/roadmap-menu';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  normalizeContacts,
  parseCsv,
  personalize,
  type Contact,
} from '@/lib/contacts';
import { isExampleAddress, listPortfolioDrafts, savePortfolioDraft } from '@/lib/portfolio-drafts';

const isPortfolio = import.meta.env.MODE === 'portfolio';
const base = import.meta.env.BASE_URL;

type Campaign = {
  id: string;
  name: string;
  subject: string;
  body: string;
  contacts: Contact[];
  created_at: string;
};
export default function Home() {
  const file = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<string[][]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [emailCol, setEmailCol] = useState('0');
  const [nameCol, setNameCol] = useState('-1');
  const [filename, setFilename] = useState('');
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [review, setReview] = useState(false);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [saveError, setSaveError] = useState('');
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [savedContacts, setSavedContacts] = useState<Contact[] | null>(null);
  const [page, setPage] = useState(0);
  const contacts =
    savedContacts ?? normalizeContacts(rows, Number(emailCol), Number(nameCol));
  const valid = contacts.filter((c) => c.status === 'Válido');
  const previewContact = valid[previewIndex] ?? valid[0];
  const invalid = contacts.filter((c) => c.status === 'Inválido').length;
  const duplicate = contacts.filter((c) => c.status === 'Repetido').length;
  const ready =
    valid.length > 0 && !!subject.trim() && !!body.trim() && !!name.trim();
  async function refresh() {
    try {
      if (isPortfolio) {
        setCampaigns(listPortfolioDrafts(window.localStorage));
        return;
      }
      const r = await fetch('/api/campaigns', { cache: 'no-store' });
      if (!r.ok) throw Error();
      setCampaigns(await r.json());
    } catch {
      setCampaigns([]);
      setNotice(
        'O histórico ainda não está disponível. Você pode preparar a campanha.',
      );
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  async function importFile(f?: File) {
    if (!f) return;
    setNotice('');
    setBusy(true);
    try {
      if (f.size > 5 * 1024 * 1024)
        throw Error('Escolha um arquivo de até 5 MB.');
      let matrix: string[][] = [];
      if (/\.csv$/i.test(f.name)) {
        matrix = parseCsv(await f.text());
      } else if (/\.xlsx$/i.test(f.name)) {
        const { readSheet } = await import('read-excel-file/browser');
        const sheet = await readSheet(f, 1);
        if (sheet.length > 1001)
          throw Error('Use uma planilha com até 1.000 contatos.');
        matrix = sheet.map((row) =>
          row.slice(0, 100).map((cell) => cell == null ? '' : String(cell)),
        );
      } else throw Error('Use um arquivo CSV ou Excel (.xlsx).');
      applyMatrix(matrix, f.name);
    } catch (e) {
      setNotice(
        e instanceof Error ? e.message : 'Não foi possível ler o arquivo.',
      );
    } finally {
      setBusy(false);
      if (file.current) file.current.value = '';
    }
  }
  function applyMatrix(matrix: string[][], label: string) {
      if (matrix.length < 2)
        throw Error('Inclua um cabeçalho e pelo menos um contato.');
      if (matrix.length > 1001)
        throw Error('Use uma planilha com até 1.000 contatos.');
      if (isPortfolio && matrix.slice(1).some(row => row.some(cell =>
        /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(cell.trim()) && !isExampleAddress(cell)
      ))) throw Error('Use uma planilha fictícia, com endereços como ana@example.test.');
      const h = matrix[0].map((c, i) => c.trim() || `Coluna ${i + 1}`);
      const e = h.findIndex((c) => /e.?mail/i.test(c));
      const n = h.findIndex((c) => /^(nome|name|contato)$/i.test(c));
      setHeaders(h);
      setEmailCol(String(e < 0 ? 0 : e));
      setNameCol(String(n));
      setRows(matrix.slice(1));
      setSavedContacts(null);
      setFilename(label);
      setPage(0);
      setNotice('Planilha importada. Confira as colunas e os destinatários.');
  }

  async function loadExample() {
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(base + 'modelo-enviopro-consorcio.csv');
      if (!response.ok) throw new Error('Não foi possível carregar o exemplo.');
      applyMatrix(parseCsv(await response.text()), 'Exemplo fictício de consórcio');
      setName('Consórcio · Exemplo de portfólio');
      setSubject('Olá, {{nome}}! Quer conversar sobre consórcio?');
      setBody('Oi, {{nome}}! Que tal conversarmos sobre suas dúvidas de consórcio? Esta mensagem é só uma demonstração.');
      setNotice('Exemplo carregado. Abra “Revisar campanha” para alternar as prévias.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Não foi possível carregar o exemplo.');
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    setSaveError('');
    setBusy(true);
    try {
      if (isPortfolio) {
        savePortfolioDraft(window.localStorage, { name, subject, body, contacts: valid });
        setNotice('Rascunho salvo neste navegador. Nenhum e-mail foi enviado.');
        setReview(false);
        await refresh();
        return;
      }
      const r = await fetch('/api/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, subject, body, contacts: valid }),
      });
      if (!r.ok) {
        const data = (await r.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          data?.error ??
            'Não foi possível salvar. Confira se o banco local foi inicializado.',
        );
      }
      setNotice('Campanha salva como rascunho. Nenhum e-mail foi enviado.');
      setReview(false);
      await refresh();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Falha ao salvar.');
    } finally {
      setBusy(false);
    }
  }
  function load(c: Campaign) {
    setName(c.name);
    setSubject(c.subject);
    setBody(c.body);
    setSavedContacts(c.contacts.map((x) => ({ ...x, status: 'Válido' })));
    setHeaders([]);
    setFilename(c.name);
    setPage(0);
    setNotice('Campanha carregada. Você pode editar e salvar uma nova versão.');
  }
  return (
    <div className="workspace">
      <header className="topbar">
        <a href={base} className="brand">
          <span>
            <Send size={21} />
          </span>
          Envio<span className="brand-pro">Pro</span>
        </a>
        <div className="topbar-actions">
          <RoadmapMenu />
          <span className="connection">{isPortfolio ? 'Vitrine · sem envio' : 'Cópia local · sem envio'}</span>
        </div>
      </header>
      <main>
        <section className="heading" aria-labelledby="titulo-envio">
          <div>
            <p className="eyebrow">EnvioPro · Contatos e campanhas</p>
            <h1 id="titulo-envio">Da planilha ao próximo retorno.</h1>
            <p>
              Organize quem precisa de retorno, personalize a mensagem e revise
              a campanha antes de salvar.
            </p>
          </div>
          <div className="heading-aside">
            <Mail aria-hidden="true" size={24} />
            <div>
              <strong>Modo rascunho</strong>
              <span>{isPortfolio ? 'Use dados fictícios. Nada é enviado.' : 'Esta cópia não envia e-mails.'}</span>
            </div>
          </div>
        </section>
        <section className="portfolio-starter" aria-label="Começar por um exemplo">
          <div><strong>Experimente com um caso fictício</strong>
            <p>{isPortfolio ? 'Carregue uma campanha de consórcio, revise as prévias e salve o rascunho neste navegador.' : 'Carregue a planilha fictícia, revise e salve para simular uma campanha por setor.'}</p></div>
          <Button disabled={busy} onClick={() => void loadExample()}>Carregar caso de exemplo</Button>
        </section>
        <AttentionPanel contacts={valid} />
        <ol className="steps" aria-label="Etapas da campanha">
          <li aria-current={!valid.length ? 'step' : undefined}>
            <b aria-hidden="true">01</b>Destinatários
          </li>
          <li aria-current={valid.length && !ready ? 'step' : undefined}>
            <b aria-hidden="true">02</b>Mensagem
          </li>
          <li aria-current={ready ? 'step' : undefined}>
            <b aria-hidden="true">03</b>Revisão
          </li>
        </ol>
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        <div className="columns">
          <section className="panel">
            <div className="panel-heading">
              <div>
                <p className="panel-kicker">CONTATOS</p>
                <h2>Lista de destinatários</h2>
                <p>{isPortfolio ? 'Importe apenas uma planilha de teste, sem dados reais.' : 'Comece importando sua planilha de contatos.'}</p>
              </div>
              <FileSpreadsheet size={23} />
            </div>
            <button
              disabled={busy}
              className="upload"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (!busy) void importFile(e.dataTransfer.files[0]);
              }}
              onClick={() => file.current?.click()}
            >
              <span className="upload-icon">
                <Upload size={27} />
              </span>
              <strong>
                {busy ? 'Processando…' : filename || 'Escolha sua planilha'}
              </strong>
              <span>
                {filename
                  ? 'Clique para substituir a lista'
                  : 'Arraste o arquivo aqui ou clique para selecionar'}
              </span>
              <small>Excel (.xlsx) ou CSV · até 5 MB · 1.000 contatos</small>
            </button>
            <input
              ref={file}
              type="file"
              accept=".csv,.xlsx"
              hidden
              onChange={(e) => void importFile(e.target.files?.[0])}
            />
            <a className="download" href={base + 'modelo-contatos.csv'} download>
              <Download size={15} /> Baixar modelo de planilha
            </a>
            <aside className="consorcio-example" aria-label="Exemplo de consórcio">
              <a className="download" href={base + 'modelo-enviopro-consorcio.csv'} download>
                <Download size={15} /> Baixar exemplo fictício de consórcio
              </a>
              <p>
                Importe esse arquivo para conferir 4 endereços válidos, 1
                repetido e 1 inválido. Válido significa apenas que o endereço
                passou na verificação; não significa autorização de envio.
              </p>
            </aside>
            {headers.length > 0 && (
              <div className="mapping">
                <label>
                  Coluna de e-mail
                  <Select
                    value={emailCol}
                    onValueChange={(v) => {
                      if (v !== null) {
                        setEmailCol(v);
                        setPage(0);
                      }
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {headers.map((h, i) => (
                        <SelectItem key={i} value={String(i)}>
                          {h}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
                <label>
                  Coluna de nome
                  <Select
                    value={nameCol}
                    onValueChange={(v) => {
                      if (v !== null) setNameCol(v);
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="-1">Sem nome</SelectItem>
                      {headers.map((h, i) => (
                        <SelectItem key={i} value={String(i)}>
                          {h}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
              </div>
            )}
            {contacts.length > 0 ? (
              <div className="counts">
                <span>
                  <strong>{valid.length}</strong> válidos
                </span>
                <span>
                  <strong>{duplicate}</strong> repetidos
                </span>
                <span>
                  <strong>{invalid}</strong> inválidos
                </span>
              </div>
            ) : (
              <div className="hint">
                <CheckCircle2 size={18} />
                <span>
                  E-mails repetidos ou inválidos ficam fora do rascunho final.
                </span>
              </div>
            )}
            <div className="empty-table">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome</TableHead>
                    <TableHead>E-mail</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {contacts.length ? (
                    contacts.slice(page * 10, page * 10 + 10).map((c, i) => (
                      <TableRow key={i}>
                        <TableCell>{c.nome || '—'}</TableCell>
                        <TableCell>{c.email || '—'}</TableCell>
                        <TableCell>
                          <span
                            className={
                              c.status === 'Válido' ? 'valid' : 'invalid'
                            }
                          >
                            {c.status}
                          </span>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={3}>
                        Seus contatos aparecerão aqui após a importação.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
              {contacts.length > 10 && (
                <div className="pager">
                  <Button
                    variant="outline"
                    disabled={page === 0}
                    onClick={() => setPage(page - 1)}
                  >
                    Anterior
                  </Button>
                  <span>
                    {page + 1} / {Math.ceil(contacts.length / 10)}
                  </span>
                  <Button
                    variant="outline"
                    disabled={(page + 1) * 10 >= contacts.length}
                    onClick={() => setPage(page + 1)}
                  >
                    Próxima
                  </Button>
                </div>
              )}
            </div>
          </section>
          <section className="panel compose">
            <div className="panel-heading">
              <div>
                <p className="panel-kicker">CONTEÚDO</p>
                <h2>Sua mensagem</h2>
                <p>Prepare um modelo e confira a personalização na prévia.</p>
              </div>
              <Mail size={23} />
            </div>
            <label>
              Nome da campanha
              <Input
                value={name}
                maxLength={120}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Apresentação comercial"
              />
            </label>
            <label>
              Assunto
              <Input
                value={subject}
                maxLength={200}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="O que você quer comunicar?"
              />
            </label>
            <label>
              Mensagem
              <Textarea
                value={body}
                maxLength={20000}
                onChange={(e) => setBody(e.target.value)}
                rows={7}
                placeholder="Olá, {{nome}}!"
              />
            </label>
            <p className="help">
              Use {'{{nome}}'} e {'{{email}}'} para personalizar sua mensagem.
            </p>
            <Button
              className="primary-action"
              disabled={!ready || busy}
              onClick={() => {
                setPreviewIndex(0);
                setSaveError('');
                setReview(true);
              }}
            >
              Revisar campanha <ArrowRight />
            </Button>
            <p className="help centered">
              {ready
                ? 'Confira o conteúdo antes de salvar a campanha.'
                : 'Importe os contatos e preencha a mensagem para continuar.'}
            </p>
            <div className="local-note">
              <Mail size={18} />
              <span>
                Use a planilha fictícia e salve a mensagem como rascunho.
              </span>
            </div>
          </section>
        </div>
        <section className="panel history">
          <h2>Campanhas salvas</h2>
          <p className="help">{isPortfolio ? 'Salvos apenas neste navegador, sem conta e sem servidor.' : 'Rascunhos disponíveis para continuar depois.'}</p>
          {campaigns.length ? (
            <div className="campaign-list">
              {campaigns.map((c) => (
                <button key={c.id} onClick={() => load(c)}>
                  <span>
                    <strong>{c.name}</strong>
                    <small>
                      {c.contacts.length} contatos ·{' '}
                      {new Date(c.created_at).toLocaleDateString('pt-BR')}
                    </small>
                  </span>
                  <span className="campaign-tag">Rascunho →</span>
                </button>
              ))}
            </div>
          ) : (
            <p>Nenhuma campanha salva ainda.</p>
          )}
        </section>
        {!isPortfolio && <CampaignSimulation drafts={campaigns} />}
        <footer>
          EnvioPro <span>Seus contatos. Sua mensagem. Tudo em um lugar.</span>
        </footer>
      </main>
      <Dialog open={review} onOpenChange={setReview}>
        <DialogContent className="review-dialog">
          <DialogTitle>Revise sua campanha</DialogTitle>
          <DialogDescription>
            {valid.length} destinatários válidos. Repetidos e inválidos serão
            excluídos do rascunho.
          </DialogDescription>
          {valid.length > 0 && (
            <div className="preview-picker">
              <label htmlFor="preview-contact">
                Destinatário da prévia{' '}
                <small>
                  {previewIndex + 1} de {valid.length}
                </small>
              </label>
              <select
                id="preview-contact"
                value={String(previewIndex)}
                onChange={(event) =>
                  setPreviewIndex(Number(event.target.value))
                }
              >
                {valid.map((contact, index) => (
                  <option key={contact.email} value={String(index)}>
                    {contact.nome ? contact.nome + ' · ' : ''}
                    {contact.email}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="mail-preview" aria-live="polite">
            <small>PRÉVIA PARA {previewContact?.email}</small>
            <h3>
              {previewContact ? personalize(subject, previewContact) : subject}
            </h3>
            <p>{previewContact ? personalize(body, previewContact) : body}</p>
          </div>
          <p>
            Salve a campanha para continuar depois. Nenhum e-mail será enviado.
          </p>
          {saveError && (
            <p className="save-error" role="alert">
              {saveError}
            </p>
          )}
          <Button disabled={busy || !ready} onClick={() => void save()}>
            {busy ? 'Salvando…' : 'Salvar campanha como rascunho'}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
