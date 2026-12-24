# Consultas SQL do piloto Python

Três consultas de leitura para entender o banco do EnvioPro e reproduzir as decisões do fluxo fictício. Este guia usa o **piloto Python + SQLite** deste diretório, não a vitrine React publicada nem o protótipo privado.

## Preparar os dados

Na raiz do repositório, com Python 3.10 ou mais recente, execute:

```sh
python -m pilot.server --db pilot/consulta-sql.sqlite3
```

No Windows, se necessário, substitua `python` por `py`. Use um nome de arquivo novo se já existir uma sessão com esse nome. Abra [http://127.0.0.1:8765](http://127.0.0.1:8765/) e siga esta sequência:

1. Carregar planilha fictícia → selecionar **Imóveis** → confirmar revisão.
2. Simular campanha duas vezes.
3. Simular respostas → simular descadastro → simular segunda campanha duas vezes.
4. Deixe o retorno da Ana pendente. Encerre o servidor com Ctrl+C.

Nenhum e-mail é enviado. O arquivo SQLite é local, ignorado pelo Git.

Abra o interpretador Python na mesma pasta raiz com `python` (ou `py`) e conecte somente para leitura:

```python
import sqlite3
db = sqlite3.connect("file:pilot/consulta-sql.sqlite3?mode=ro", uri=True)
```

## 1. Quantas tentativas houve por campanha?

```sql
SELECT campaign, COUNT(*) AS tentativas
FROM attempts
GROUP BY campaign
ORDER BY campaign;
```

No interpretador, use:

```python
db.execute("SELECT campaign, COUNT(*) AS tentativas FROM attempts GROUP BY campaign ORDER BY campaign").fetchall()
```

Resultado esperado: `[(1, 2), (2, 1)]`. Mesmo repetindo cada simulação, a quantidade não aumenta. A chave primária composta de campanha e endereço impede duplicações.

## 2. O descadastro preservou o histórico?

```sql
SELECT a.campaign, a.email
FROM attempts AS a
JOIN blocked AS b ON b.email = a.email
ORDER BY a.campaign, a.email;
```

No interpretador:

```python
db.execute("SELECT a.campaign, a.email FROM attempts AS a JOIN blocked AS b ON b.email = a.email ORDER BY a.campaign, a.email").fetchall()
```

Resultado esperado: `[(1, 'bia@example.test')]`. Bia aparece no histórico da primeira campanha, mas não na segunda. O bloqueio muda o comportamento futuro sem apagar a tentativa anterior.

## 3. Quem ainda precisa de retorno?

```sql
SELECT email
FROM followups
WHERE complete = 0
ORDER BY email;
```

No interpretador:

```python
db.execute("SELECT email FROM followups WHERE complete = 0 ORDER BY email").fetchall()
```

Resultado esperado: `[('ana@example.test',)]`. Uma resposta útil abre pendência, uma automática não. Se o retorno for concluído pela interface, esta consulta fica vazia.

Ao terminar, execute `db.close()` e `exit()`. As consultas não alteram o banco.

## Verificação

Os três resultados foram conferidos em 22/12/2026 após executar as ações pela API do servidor local com uma base temporária fictícia. Os quatro testes de `python -m unittest pilot.test_pilot -v` também passaram. Consulte a [implementação das regras](service.py), os [testes](test_pilot.py) e o [README principal](../README.md).

### Teste automatizado do relatório

A partir da revisão de 24/12/2026, o teste `test_read_only_sql_guide` reproduz estas três consultas em um SQLite temporário. Também confirma que a conexão de leitura não consegue apagar tentativas, e que concluir e reabrir o retorno da Ana atualiza a consulta de pendências sem alterar as três tentativas registradas. Uma escrita rejeitada pode deixar uma transação aberta: o teste usa `rollback()` antes de voltar a consultar.

```sh
python -m unittest pilot.test_pilot.PilotTest.test_read_only_sql_guide -v
```

Este cenário usa o piloto Python (Bia pede descadastro). Na edição local React/Node, Ana pede descadastro em um banco independente. Os resultados não devem ser misturados.
