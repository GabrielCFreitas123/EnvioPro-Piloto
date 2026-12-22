# Roadmap do EnvioPro

[← Voltar à apresentação](../README.md)

O que está pronto, o que vem primeiro e o que ainda precisa de avaliação. Ideias não têm data de entrega.

O atalho **Roadmap** no topo do aplicativo abre esta mesma lista sem sair do editor.

## Entregue

- Importar CSV ou XLSX, conferir colunas e separar contatos válidos, repetidos e inválidos.
- Personalizar assunto e mensagem e pré-visualizar a campanha para cada destinatário válido.
- Salvar e reabrir rascunhos no SQLite local; a vitrine usa apenas o armazenamento deste navegador.
- API de rascunhos disponível somente na execução local.
- Simular um rascunho por setor na edição local, registrar as decisões no SQLite e não duplicar tentativas.
- Simular respostas no app local: a útil entra na fila da campanha; a automática fica só no histórico.
- Na edição local, registrar descadastro, retirar o retorno pendente e excluir o contato de campanhas novas sem apagar o histórico.
- Revisão da simulação local integrada à branch principal, com testes de persistência e descadastro entre campanhas.

## Em desenvolvimento

- Nenhuma nova funcionalidade iniciada após esta integração.

## Proposto

- Explicar cada descarte na planilha e facilitar a correção.
- Avaliar isolamento por conta antes de um piloto hospedado.
- Envio real não faz parte desta cópia.

## Como atualizar

Edite [a lista de entregas](../lib/roadmap.json) e rode `node scripts/atualizar-roadmap.mjs`. Use “Em desenvolvimento” só quando o trabalho já tiver começado.
