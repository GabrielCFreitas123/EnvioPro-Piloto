# EnvioPro

Criei o EnvioPro como projeto individual depois que um amigo que vende consórcios comentou que seria útil automatizar o envio de e-mails. Comecei pela preparação da campanha e explorei, no piloto, como acompanhar quem precisa de retorno.

[**Testar o EnvioPro sem instalar**](https://gabrielcfreitas123.github.io/GabrielCFreitas123/enviopro/app/) · Clique em **Carregar caso de exemplo**.

## Veja o fluxo completo em 45 segundos

[**Assistir ou baixar a demonstração da edição local (MP4, sem áudio)**](docs/enviopro-demo.mp4)

A primeira campanha fictícia de Imóveis registra duas tentativas. A resposta útil da Ana entra na fila, mas o pedido de descadastro tira Ana apenas da fila ativa e dos próximos envios simulados; a resposta e as tentativas anteriores continuam no histórico.

**Para executar a versão atual:** use Git e Node.js 24. Em uma pasta livre, baixe o código da branch principal e instale:

```sh
git clone https://github.com/GabrielCFreitas123/EnvioPro-Piloto.git
cd EnvioPro-Piloto
cd app-web
npm ci
npm test
npm run build
npm start
```

Abra [127.0.0.1:8787](http://127.0.0.1:8787/) e siga os [passos da edição local](app-web/#do-rascunho-à-campanha-simulada). Confira três resultados:

| Ação com dados fictícios | Resultado esperado |
| --- | --- |
| Registrar a campanha de Imóveis e repetir o mesmo rascunho | Ana e Bia têm duas tentativas no total, sem duplicar. |
| Registrar resposta útil da Ana e automática da Bia | As duas ficam no histórico; só Ana aparece na fila de retorno. |
| Descadastrar Ana e simular Imóveis em outro rascunho | Só Bia entra. Ao reabrir a primeira campanha, as duas tentativas e a resposta da Ana continuam no histórico. |

O fluxo local foi integrado à branch principal após a [revisão #1](https://github.com/GabrielCFreitas123/EnvioPro-Piloto/pull/1), com 30 testes passando na revisão de 22/12. O vídeo registra [uma versão anterior do mesmo fluxo](https://github.com/GabrielCFreitas123/EnvioPro-Piloto/tree/4f800e5a6f40d1bad242e62953e6564ba95e4c37). O **app público sem instalação** permite revisar e salvar rascunhos, mas não grava campanhas nem descadastros no SQLite. O piloto Python abaixo é outra forma de explorar a lógica, com banco próprio.

## O que eu fiz e por quê

- **Separei contatos repetidos de inválidos.** Um e-mail repetido não precisa ser corrigido: só deve entrar uma vez. Um e-mail inválido precisa ser revisado. No exemplo, entram **4 contatos válidos**; um repetido e um inválido ficam de fora.
- **Coloquei a revisão antes de salvar.** Um mesmo modelo produz mensagens diferentes. Alternar a prévia entre Ana e Bia ajuda a conferir se o nome e o conteúdo foram preenchidos para a pessoa certa antes de gravar o rascunho.
- **Separei descadastro de histórico.** A tentativa original explica o que aconteceu naquele momento. O descadastro é uma regra para o futuro, gravada por endereço: vale para campanhas novas e remove o retorno pendente, sem reescrever as decisões antigas.

| O que você quer ver | Onde abrir |
| --- | --- |
| Usar a interface React no navegador, sem instalar | [Abrir o EnvioPro](https://gabrielcfreitas123.github.io/GabrielCFreitas123/enviopro/app/) |
| Ver a ideia em 60 segundos | [Demo no navegador](https://gabrielcfreitas123.github.io/GabrielCFreitas123/enviopro/) |
| Reproduzir a gravação e persistir o histórico | [App local em React, TypeScript e SQLite](app-web/) |
| Testar a lógica de campanha e retorno | [Piloto Python + SQLite](#piloto-python--sqlite) |

A vitrine online salva rascunhos apenas no navegador. A edição local do app usa Node.js e SQLite; o piloto em Python tem seu próprio banco SQLite e simula respostas e retornos. Nenhuma dessas versões envia e-mails.

## Piloto Python + SQLite

[Experimentar o exemplo em 60 segundos](https://gabrielcfreitas123.github.io/GabrielCFreitas123/enviopro/) · [Ver as regras do piloto](pilot/service.py) · [Ver os testes](pilot/test_pilot.py)

> Este é um recorte executável para portfólio. Usa apenas contatos fictícios e não envia e-mails. A versão de produção não está incluída. O repositório original e seu histórico permanecem privados.

## Rode no seu computador

Use Python 3.10 ou mais recente. Não há dependências adicionais, credenciais ou serviços externos. Clone o repositório ou baixe o ZIP e abra a pasta extraída.

```sh
git clone https://github.com/GabrielCFreitas123/EnvioPro-Piloto.git
cd EnvioPro-Piloto
```

```sh
python -m pilot.server
```

No Windows, use `py -m pilot.server` se o comando `python` não estiver disponível. Abra [127.0.0.1:8765](http://127.0.0.1:8765/) enquanto o servidor estiver rodando. Para encerrar, use Ctrl+C no terminal. O servidor escuta apenas no próprio computador; não é uma instalação de produção.

## O que verificar

1. **Carregue a planilha e selecione Imóveis.** A lista tem 4 e-mails válidos, 1 repetido e 1 inválido. Só Ana e Bia entram na primeira campanha. O e-mail de Caio é válido, mas ele não autorizou o contato.
2. **Confirme a revisão, simule a campanha e depois as respostas.** A resposta útil da Ana abre um retorno. A resposta automática da Bia fica no histórico, sem criar pendência.
3. **Simule o descadastro e a segunda campanha.** A Bia fica bloqueada e só Ana entra. A primeira campanha registra 2 tentativas e a segunda, 1; repetir a mesma campanha não acrescenta novas tentativas.
4. **Recarregue a página.** A fila e o histórico continuam. Conclua ou reabra o retorno e recarregue de novo para conferir. `Reiniciar simulação` limpa só os dados fictícios do piloto após confirmação.

## Como funciona

```mermaid
flowchart LR
    A["Planilha fictícia"] --> B["Python: importar e validar"]
    B --> C["Interface: escolher setor e revisar"]
    C --> D["SQLite: registrar tentativa única"]
    D --> E{"Evento fictício"}
    E -->|Resposta útil| F["Fila de retorno"]
    E -->|Resposta automática| G["Histórico"]
    E -->|Descadastro| H["Bloquear campanha seguinte"]
    F --> I["Concluir ou reabrir"]
```

- **Importador original:** [importador_original.py](simulacao/importador_original.py) normaliza cabeçalhos e lê CSV/XLSX. O piloto carrega apenas o [CSV fixo](public/modelo-enviopro-consorcio.csv), sem campo para upload.
- **Piloto de portfólio:** [service.py](pilot/service.py) reaproveita o importador e persiste tentativas, bloqueios, eventos e retornos. A chave `PRIMARY KEY(campaign,email)` impede duplicações no banco. O [servidor local](pilot/server.py) conecta o navegador ao SQLite.
- **Escopo:** a demo pública simula o fluxo em JavaScript e não grava dados. O piloto local usa Python/SQLite de verdade e salva somente a sessão fictícia num arquivo SQLite ignorado pelo Git. Nenhuma versão se conecta ao app privado ou a um provedor de envio.

## Testes

```sh
python -m unittest pilot.test_pilot -v
python -m unittest discover -s simulacao -v
```

A primeira suíte cobre o piloto persistente e a API local. A segunda reproduz a prova original, com SQLite em memória.

### Próximos passos

- **Entregue:** demo pública, piloto Python com fila persistente e edição local React/Node com histórico, fila de retorno por campanha e descadastro. A fila de atenção editável continua separada.
- **Em desenvolvimento:** nenhuma nova funcionalidade iniciada após esta integração.
- **Proposto:** melhorar a explicação dos descartes na importação, avaliar isolamento por conta e revisar as condições de um piloto controlado com consentimento. Nenhuma destas versões envia e-mails.
