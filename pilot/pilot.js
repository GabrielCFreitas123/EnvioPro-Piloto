'use strict';
const $ = id => document.getElementById(id);
const keys = ['load','sector','review','campaign','reply','unsubscribe','second','complete','reopen','reset'];
const message = {
  load:'Planilha carregada. Escolha Imóveis para seguir o exemplo completo.',
  sector:'Setor selecionado. Confira a prévia e confirme a revisão.',
  review:'Revisão confirmada. A campanha está pronta para simular.',
  campaign:'Campanha conferida. Veja as tentativas no painel e no histórico.',
  reply:'Respostas processadas. Confira quem entrou na fila de retornos.',
  unsubscribe:'Descadastro processado. Confira o status do contato na lista.',
  second:'Segunda campanha conferida. Compare as tentativas no histórico.',
  complete:'Retorno concluído.', reopen:'Retorno reaberto.', reset:'Simulação reiniciada.'
};
const next = {load:'sector',sector:'review',review:'campaign',campaign:'reply',reply:'unsubscribe',unsubscribe:'second',complete:'reopen',reopen:'complete',reset:'load'};
let state = null, busy = false;
function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}
function tell(text, error=false) {
  $('status').textContent = text;
  $('status').dataset.error = String(error);
}
function enable() {
  $('refresh').disabled = busy;
  for (const key of keys) $(key).disabled = busy || !state?.actions?.[key];
}
function contacts() {
  if (!state.contacts.length) {
    $('contacts').replaceChildren(node('p','A lista aparece aqui depois da importação.','muted'));
    return;
  }
  const list = node('dl');
  for (const contact of state.contacts) {
    const entry = node('div');
    const detail = node('dd');
    detail.append(node('span',contact.status,'status-label'), document.createTextNode(contact.reason ? ' · ' + contact.reason : ''));
    entry.append(node('dt',contact.name),node('dd',[contact.email,contact.sector].filter(Boolean).join(' · ')),detail);
    if (contact.status === 'Válido') {
      if (state.pending.some(x => x.email === contact.email)) entry.append(node('dd','Resposta útil · retorno pendente'));
      else if (state.completed.some(x => x.email === contact.email)) entry.append(node('dd','Resposta útil · retorno concluído'));
    }
    list.append(entry);
  }
  $('contacts').replaceChildren(list);
}
function render(data) {
  if (!data || !Array.isArray(data.contacts) || !Array.isArray(data.pending) || !Array.isArray(data.completed) || !Array.isArray(data.history) || !data.metrics || !data.actions) throw new Error('O piloto retornou um estado inesperado.');
  state = data;
  $('sector').value = state.sector || '';
  for (const key of ['valid','eligible','attempts','returns']) $('metric-'+key).textContent = state.metrics[key];
  contacts();
  $('preview').hidden = !state.sector;
  $('preview-subject').textContent = state.sector ? 'Assunto: Simulação de consórcio · ' + state.sector : '';
  $('preview-body').textContent = 'Olá! Podemos conversar sobre o consórcio do seu interesse? Exemplo fictício, sem envio.';
  $('pending').replaceChildren(...(state.pending.length ? state.pending.map(x => node('li',x.name+' · '+x.email)) : [node('li','Nenhum retorno pendente.')]));
  $('completed').replaceChildren(...(state.completed.length ? state.completed.map(x => node('li',x.name+' · '+x.email)) : [node('li','Nenhum retorno concluído.')]));
  $('history').replaceChildren(...(state.history.length ? state.history.map(x => node('li',x)) : [node('li','Nenhum evento registrado.')]));
  enable();
}
async function request(action, sector) {
  if (busy) return;
  busy = true;
  enable();
  tell('Consultando o banco local…');
  try {
    const config = {cache:'no-store', headers:{Accept:'application/json'}};
    if (action) {
      config.method = 'POST';
      config.headers['Content-Type'] = 'application/json';
      config.body = JSON.stringify(sector ? {action,sector} : {action});
    }
    const response = await fetch(action ? '/api/action' : '/api/state',config);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Não foi possível concluir a ação.');
    render(data);
    tell(action ? message[action] : state.loaded ? 'Estado recuperado do SQLite. Continue de onde parou.' : 'Piloto pronto. Carregue a planilha fictícia.');
  } catch (error) {
    if (state) $('sector').value = state.sector || '';
    tell(error instanceof TypeError || error instanceof SyntaxError ? 'Não consegui ler o piloto nesta página. Verifique se o servidor local está rodando e clique em Atualizar estado.' : error.message,true);
    action = null;
  } finally {
    busy = false;
    enable();
    if (action && next[action] && !$(next[action]).disabled) $(next[action]).focus();
  }
}
for (const key of keys.filter(key=>!['sector','reset'].includes(key))) $(key).addEventListener('click',()=>request(key));
$('sector').addEventListener('change',event=>{
  const sector=event.currentTarget.value;
  if (sector) request('sector',sector);
  else event.currentTarget.value=state?.sector || '';
});
$('refresh').addEventListener('click',()=>request());
$('reset').addEventListener('click',()=>{
  const dialog=$('reset-dialog');
  dialog.returnValue='';
  dialog.showModal();
});
$('reset-dialog').addEventListener('close',()=>{
  if ($('reset-dialog').returnValue==='confirm') request('reset');
});
request();
