# Agente pessoal — conversa que age no seu computador

Isto **não** é o site de chat para vender (esse fica na raiz do projeto, com moderação).
Isto é a sua **ferramenta pessoal**: você digita o pedido em português no terminal e o
agente conversa **e age** — lista, lê, escreve e edita arquivos, busca texto e roda
comandos, em ciclo, até concluir ou bater o limite de passos. Igual ao jeito que o
Muse trabalha nos seus projetos, só que rodando no seu PC, com o modelo que você escolher.

## Instalar e rodar

Pré-requisito: [Node.js 22+](https://nodejs.org). Não precisa `npm install` — o agente
não tem dependência nenhuma.

```bash
git clone https://github.com/netobelarmino/IA-sem-sensura.git
cd IA-sem-sensura
cp agente/.env.example agente/.env   # no Windows: copy agente\.env.example agente\.env
```

Abra `agente/.env` e preencha **a sua chave** (Venice, que você já tem, ou OpenRouter).
Nunca cole a chave no chat, em print ou em grupo. O `.env` está no `.gitignore` e não
sobe para o GitHub.

Depois, **dentro da pasta do projeto em que quer trabalhar**:

```bash
node caminho/para/IA-sem-sensura/agente/agente.js
```

Ele trabalha na pasta onde você abriu o terminal: os caminhos dos arquivos são
relativos a ela. Comandos dentro da conversa: `limpar` (nova conversa) e `sair`.
O histórico fica salvo em `agente/.historico.json` (fora do Git).

## Exemplos de pedidos

- "Leia o README deste projeto e me diga como rodar."
- "Crie uma página simples de captura em `captura.html` com formulário de WhatsApp."
- "Ache onde está o preço no código e troque de 29,90 para 39,90. Rode o teste depois."
- "O comando `npm test` está falhando. Rode, descubra o erro e corrija."

## Confirmação (você no controle)

Por padrão (`AGENT_AUTO_APPROVE=false`), antes de **rodar comando no terminal** e de
**escrever fora da pasta atual**, o agente mostra o que vai fazer e espera você apertar
Enter (digite `n` para recusar). Escrita dentro da pasta do projeto ele faz direto,
mostrando cada ação na tela.

Se quiser que ele execute tudo sem perguntar, ponha `AGENT_AUTO_APPROVE=true` no `.env`.
**Aviso honesto:** o agente executa comandos de verdade no seu computador. Revise o que
ele propõe, trabalhe com Git (commit antes de pedir mudança grande) e tenha backup do
que importa. Um comando errado apaga arquivo de verdade.

## Trocar de modelo

É só mudar três linhas no `agente/.env`: `AI_BASE_URL`, `AI_API_KEY` e `AI_MODEL`.
Funciona com qualquer API compatível com OpenAI. Já vêm prontos no `.env.example`:

| Provedor | Recarga mínima | Modelo sugerido |
|---|---|---|
| Venice (você já tem conta) | — | `venice-uncensored-1-2` |
| OpenRouter | US$ 5 | `cognitivecomputations/dolphin-mistral-24b-venice-edition` |

**Limite honesto do modelo uncensored para código:** ele conversa solto, mas é um
modelo pequeno (24B) e fraco em programação e em usar ferramentas — erra mais, perde o
fio em tarefa longa e às vezes não segue o formato de ação (o agente tem um modo de
reserva em JSON para isso, mas não faz milagre). Para programar sério, troque no `.env`
por um modelo forte e barato em código na OpenRouter e volte para o uncensored quando
quiser conversa livre. O agente é o mesmo; quem muda é o cérebro.

## Custo estimado

Você paga por uso, direto ao provedor. No modelo Venice Uncensored via OpenRouter
(US$ 0,10 por milhão de tokens de entrada, US$ 0,45 de saída), uma tarefa típica de
agente — ler alguns arquivos, escrever código, rodar teste — gasta da ordem de
**centavos de dólar**. Tarefa longa, com muitos passos e arquivos grandes, gasta mais,
porque a cada passo o histórico inteiro volta para o modelo. O limite de passos
(`AGENT_MAX_STEPS`, padrão 30) segura o gasto por pedido.

## Teste

```bash
node --test agente/teste.test.js
```

Usa modelo simulado (mock), sem chave e sem gastar crédito. Prova o ciclo completo:
ler arquivo → escrever arquivo → rodar comando → resposta final, o modo de reserva em
JSON para modelo sem ferramentas nativas, e a confirmação recusada impedindo o comando.
