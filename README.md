# EnvioPro

| O que você quer ver | Onde abrir |
| --- | --- |
| Usar a interface React no navegador, sem instalar | [Abrir o EnvioPro](https://gabrielcfreitas123.github.io/GabrielCFreitas123/enviopro/app/) |
| Ver a ideia em 60 segundos | [Demo no navegador](https://gabrielcfreitas123.github.io/GabrielCFreitas123/enviopro/) |
| Rodar a interface original de revisão e rascunhos | [App web em React e TypeScript](app-web/) |
| Testar a lógica de campanha e retorno | [Piloto Python + SQLite](#piloto-python--sqlite) |

A cópia pública roda localmente, sem credenciais e sem disparo. O app web preserva a interface original e adapta a persistência de rascunhos para Node.js e SQLite locais. A interface React e o piloto Python são partes separadas, com bancos locais independentes.

## Piloto Python + SQLite

Um amigo que vende consórcios queria preparar campanhas sem revisar toda a planilha à mão. Comecei o EnvioPro para resolver também o que vem depois da campanha: **identificar quem respondeu e ainda precisa de retorno**.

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

- **Entregue:** demo pública e piloto local com fila persistente, histórico e bloqueio por descadastro.
- **Em desenvolvimento:** ligar a fila de atenção do app aos eventos simulados; as duas partes ainda rodam separadamente.
- **Proposto:** testar a integração no aplicativo privado e, só depois, homologar um envio controlado para contatos que autorizaram.
