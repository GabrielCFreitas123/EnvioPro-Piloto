# EnvioPro · App web local

Esta pasta contém uma cópia para portfólio da **interface original do EnvioPro em React e TypeScript**, com configuração independente para rodar no próprio computador. O app importa CSV/Excel, valida destinatários, alterna prévias e guarda rascunhos no banco local. Não envia mensagens nem pede credenciais.

[Ver a demo rápida no navegador](https://gabrielcfreitas123.github.io/GabrielCFreitas123/enviopro/) · [Ver o piloto Python + SQLite](../README.md) · [Roadmap](docs/ROADMAP.md)

## Experimentar no portfólio

[**Abrir o EnvioPro no navegador**](https://gabrielcfreitas123.github.io/GabrielCFreitas123/enviopro/app/) e clicar em **Carregar caso de exemplo**. A interface React é a mesma: importe CSV/Excel de teste, confira duplicados, alterne a prévia por destinatário e salve o rascunho. Na vitrine, os rascunhos ficam no navegador; **não** usam o banco SQLite, não são compartilhados com outros visitantes e não enviam e-mails.

Para gerar a versão estática: `npm ci && npm run build:portfolio`. O resultado fica em `dist/portfolio`; sirva a pasta por HTTP. Já a execução abaixo usa servidor e banco locais.

## Rodar

Na pasta `app-web`, com **Node.js 24** e npm:

```sh
npm ci
npm test
npm run build
npm start
```

Abra `http://127.0.0.1:8787`. O aplicativo cria o banco SQLite local em `.local/` no primeiro uso. Não é necessário criar conta nem configurar um banco remoto. Use Ctrl+C para encerrar.

## Testar o fluxo

1. Baixe **Exemplo fictício de consórcio** dentro da tela e importe a planilha. O resultado esperado é **4 válidos, 1 repetido e 1 inválido**.
2. Preencha nome da campanha, assunto e mensagem. Use `{{nome}}` na mensagem e alterne os destinatários na prévia.
3. Clique em **Salvar campanha como rascunho**. Recarregue a página e abra o rascunho em **Campanhas salvas**.
4. Explore a **Fila de atenção** separadamente. Ela organiza contatos editáveis por tipo e prazo na tela; as edições da fila não são gravadas nessa cópia, nem recebem respostas reais.

## Do rascunho à campanha simulada

Na **edição local**, clique em **Carregar caso de exemplo**, revise a mensagem e salve o rascunho. Em **Simular campanha por setor**, selecione esse rascunho e registre a simulação de **Imóveis**. Ana e Bia entram; Caio não deu consentimento fictício; Dani escolheu Veículos.

- A decisão usa somente o catálogo fictício fornecido com o código. Um endereço fora dele não pode participar da simulação.
- O histórico fica no SQLite. Repetir o mesmo rascunho e setor recupera o registro anterior. No banco, a chave da execução é `(draft_id, sector)`, e a chave de cada decisão também inclui o e-mail.
- A mesma execução guarda tanto as tentativas simuladas quanto os motivos de exclusão. A vitrine pública continua servindo apenas para preparar rascunhos. A simulação do app local permite registrar respostas sem depender do piloto em Python.

## Da resposta à fila de retorno

Na simulação local de **Imóveis**, clique em **Resposta útil** para Ana e **Resposta automática** para Bia. O histórico passa a mostrar as duas respostas, mas só Ana aparece na **Fila de retorno da campanha**. Repetir uma resposta do mesmo tipo ou reiniciar o app conserva o resultado. Contatos sem tentativa simulada não podem responder.

A fila desta campanha é lida do histórico persistido, filtrando apenas respostas úteis. Não existe uma segunda cópia da pendência para ficar fora de sincronia. A fila editável de atenção segue separada. Não há recebimento real.

## Do descadastro à próxima campanha

Na campanha já simulada, clique em **Simular descadastro** para Ana. A resposta útil e a decisão original continuam no histórico; Ana não recebe mais retorno pendente. Salve **outro rascunho** com os mesmos contatos e simule Imóveis: Ana fica de fora por descadastro, Bia continua elegível. Voltar ao primeiro rascunho não altera as tentativas anteriores.

O SQLite mantém o descadastro por endereço, separado do histórico de cada campanha. Repetir o mesmo descadastro não duplica o registro. O app só aceita o evento para um contato fictício com tentativa simulada.

## Por dentro

- **React / TypeScript:** importação, normalização de contatos, editor, revisão e fila experimental.
- **Node.js / SQLite local:** esquema de rascunhos, validação no servidor e acesso restrito ao ambiente local.
- **Python / SQLite:** o piloto na raiz usa o importador original e simula respostas e descadastros. É executado à parte; não compartilha o banco deste app.

O repositório privado e seu histórico não foram exportados. Esta versão inclui apenas arquivos revistos, dados fictícios e configuração local. Não é uma instalação de produção. Use as planilhas de exemplo e não inclua contatos reais.

## Fluxograma

```mermaid
flowchart TD
    A["Planilha fictícia · CSV ou XLSX"] --> B["React · valida e separa contatos"]
    B --> C["React · personaliza e pré-visualiza"]
    C --> D["Node.js · confirma os dados no servidor"]
    D --> E["SQLite · guarda e reabre o rascunho"]
    E --> H["App local · simula campanha por setor"]
    H --> I["SQLite · mantém histórico de respostas"]
    I --> J["App local · lista respostas úteis de contatos ativos"]
    H --> K["SQLite · grava descadastro por endereço"]
    K --> L["Campanhas futuras excluem o contato"]
    A --> F["Piloto Python · roda à parte e usa o CSV"]
    F --> G["SQLite do piloto · registra eventos simulados e fila de retorno"]
```

A prévia no app não depende de e-mail real. O piloto usa a mesma planilha CSV de exemplo, mas a fila do app e os eventos do piloto não estão integrados.
