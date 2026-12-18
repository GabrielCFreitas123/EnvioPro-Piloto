import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

type Result = {
  created_at: string;
  decisions: { name: string; email: string; decision: keyof typeof labels }[];
  reused?: boolean;
};

const labels = {
  simulated: 'Tentativa simulada',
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
            {result.decisions.map(row => <li key={row.email}><strong>{row.name}</strong><span>{labels[row.decision]}</span></li>)}
          </ul>
        </div>
      )}
    </section>
  );
}
