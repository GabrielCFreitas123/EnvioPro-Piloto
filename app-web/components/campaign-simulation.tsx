import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

type ResponseKind = 'useful' | 'automatic';
type SimulatedResponse = { name: string; email: string; kind: ResponseKind; received_at: string };

const responseLabels = {
  useful: 'Resposta útil',
  automatic: 'Resposta automática',
};

type Result = {
  created_at: string;
  decisions: { name: string; email: string; decision: keyof typeof labels }[];
  responses: SimulatedResponse[];
  pending: SimulatedResponse[];
  opt_outs: { email: string; recorded_at: string }[];
  reused?: boolean;
};

const labels = {
  simulated: 'Tentativa simulada',
  opted_out: 'Ficou de fora: descadastro',
  no_consent: 'Ficou de fora: sem consentimento',
  other_sector: 'Ficou de fora: outro setor',
};

export function CampaignSimulation({ drafts }: { drafts: { id: string; name: string }[] }) {
  const [selected, setSelected] = useState('');
  const [sector, setSector] = useState('imoveis');
  const [result, setResult] = useState<Result | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const lookup = useRef<AbortController | null>(null);
  const id = selected || drafts[0]?.id || '';
  const path = id ? '/api/simulacoes/' + encodeURIComponent(id) + '/' + sector : '';
  const simulated = result?.decisions.filter(row => row.decision === 'simulated').length ?? 0;

  useEffect(() => {
    setResult(null);
    setNotice('');
    if (!path) return;
    const controller = new AbortController();
    lookup.current = controller;
    void (async () => {
      try {
        const response = await fetch(path, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) setResult(data);
      } catch {
        if (!controller.signal.aborted) setNotice('Não foi possível consultar o histórico.');
      }
    })();
    return () => controller.abort();
  }, [path]);

  async function simulate() {
    if (!path || busy) return;
    lookup.current?.abort();
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(path, { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'Falha na simulação.');
      setResult(data);
      setNotice(data.reused ? 'Esta simulação já existia. Nenhuma nova tentativa foi registrada.' : 'Simulação registrada. Nenhum e-mail foi enviado.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Falha na simulação.');
    } finally {
      setBusy(false);
    }
  }

  async function recordResponse(email: string, kind: ResponseKind) {
    if (!path || busy) return;
    lookup.current?.abort();
    setBusy(true);
    setNotice('');
    try {
      const params = new URLSearchParams({ contato: email, tipo: kind });
      const response = await fetch(path + '/respostas?' + params, { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'Falha ao registrar resposta.');
      setResult(data);
      setNotice(data.reused ? 'Resposta já registrada. Nenhuma pendência foi duplicada.'
        : kind === 'useful' ? 'Resposta útil registrada. O contato entrou na fila de retorno.'
        : 'Resposta automática registrada somente no histórico.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Falha ao registrar resposta.');
    } finally {
      setBusy(false);
    }
  }

  async function recordOptOut(email: string) {
    if (!path || busy) return;
    lookup.current?.abort();
    setBusy(true);
    setNotice('');
    try {
      const params = new URLSearchParams({ contato: email });
      const response = await fetch(path + '/descadastro?' + params, { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'Falha ao registrar descadastro.');
      setResult(data);
      setNotice(data.reused ? 'Descadastro já registrado.'
        : 'Descadastro registrado. O contato fica fora das próximas campanhas; o histórico foi mantido.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Falha ao registrar descadastro.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel simulation" aria-labelledby="simulation-heading">
      <p className="panel-kicker">DO RASCUNHO AO HISTÓRICO</p>
      <h2 id="simulation-heading">Simular campanha por setor</h2>
      <p>Use o caso fictício de consórcio. A simulação grava as decisões no SQLite, mas não envia e-mails.</p>
      {drafts.length ? (
        <div className="simulation-controls">
          <label>Rascunho salvo
            <select value={id} disabled={busy} onChange={e => setSelected(e.currentTarget.value)}>
              {drafts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
          <label>Setor da campanha
            <select value={sector} disabled={busy} onChange={e => setSector(e.currentTarget.value)}>
              <option value="imoveis">Imóveis</option>
              <option value="veiculos">Veículos</option>
            </select>
          </label>
          <Button disabled={busy} onClick={() => void simulate()}>{result ? 'Repetir simulação' : 'Registrar simulação'}</Button>
        </div>
      ) : <p>Carregue o caso de exemplo, revise e salve um rascunho para começar.</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      {result && (
        <div className="simulation-history" aria-label="Histórico da simulação">
          <h3>{simulated} {simulated === 1 ? 'tentativa simulada' : 'tentativas simuladas'} · {result.decisions.length - simulated} de fora</h3>
          <ul>
            {result.decisions.map(row => (
              <li key={row.email}>
                <strong>{row.name}</strong><span>{labels[row.decision]}</span>
                {row.decision === 'simulated' && result.opt_outs.some(optOut => optOut.email === row.email) && (
                  <span>Descadastro registrado</span>
                )}
                {row.decision === 'simulated' && !result.opt_outs.some(optOut => optOut.email === row.email) && (
                  <div className="simulation-response-actions" role="group" aria-label={'Simular resposta de ' + row.name}>
                    <Button variant="outline" disabled={busy} onClick={() => void recordResponse(row.email, 'useful')}>Resposta útil</Button>
                    <Button variant="outline" disabled={busy} onClick={() => void recordResponse(row.email, 'automatic')}>Resposta automática</Button>
                    <Button variant="outline" disabled={busy} onClick={() => void recordOptOut(row.email)}>Simular descadastro</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className="simulation-response-summary">
            <section aria-labelledby="simulation-pending">
              <h3 id="simulation-pending">Fila de retorno da campanha ({result.pending.length})</h3>
              {result.pending.length ? (
                <ul>{result.pending.map(row => <li key={row.email}><strong>{row.name}</strong><span>Retorno pendente</span></li>)}</ul>
              ) : <p>Nenhum retorno pendente.</p>}
            </section>
            <section aria-labelledby="simulation-responses">
              <h3 id="simulation-responses">Histórico de respostas ({result.responses.length})</h3>
              {result.responses.length ? (
                <ul>{result.responses.map(row => <li key={row.email + ':' + row.kind}><strong>{row.name}</strong><span>{responseLabels[row.kind]}</span></li>)}</ul>
              ) : <p>Nenhuma resposta simulada.</p>}
            </section>
          </div>
        </div>
      )}
    </section>
  );
}
