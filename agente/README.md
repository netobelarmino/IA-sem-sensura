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

Abra `agente/.env` e preencha **a sua chave da OpenRouter** (recarga mínima US$ 5).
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

Por padrão (`AGENT_AUTO_APPROVE=false`), **antes de qualquer ação que altere algo** —
escrever arquivo, editar arquivo ou rodar comando — o agente mostra exatamente o que
vai fazer (o arquivo e uma prévia da mudança, ou o comando completo) e espera você
aprovar com `s` ou recusar com `n`. **Leitura** (listar, ler, buscar) é automática,
porque não altera nada.

Se um dia quiser que ele execute tudo sem perguntar, ponha `AGENT_AUTO_APPROVE=true`
no `.env`. **Aviso honesto:** o agente executa comandos de verdade no seu computador.
Revise o que ele propõe, trabalhe com Git (commit antes de pedir mudança grande) e
tenha backup do que importa. Um comando errado apaga arquivo de verdade.

## Modelos: qual usar

O padrão já vem o mais assertivo dos baratos para programar. Preços aproximados de
dezembro de 2026, por milhão de tokens — **preço muda; confira na
[OpenRouter](https://openrouter.ai) antes de recarregar.**

| Modelo | Entrada | Saída | Para que serve |
|---|---|---|---|
| `z-ai/glm-5.3-flash` **(padrão)** | ~US$ 0,074 | ~US$ 0,24 | Agente de código: feito para isso, contexto de 1M. Use este. |
| `qwen/qwen3-coder` | ~US$ 0,30 | ~US$ 1,00 | Agentic coding forte, quando o GLM não der conta. |
| `deepseek/deepseek-v4.1-flash` | bem barato | bem barato | Tarefa simples e conversa do dia a dia. |
| Venice Uncensored | ~US$ 0,10 | ~US$ 0,45 | Conversa solta, sem trava. **Fraco em código** — erra e perde o fio. |

Trocar é mudar a linha `AI_MODEL` no `agente/.env` (mesma chave da OpenRouter).
Para a Venice direto, troque também `AI_BASE_URL` e a chave — está comentado no
`.env.example`. O agente é o mesmo; quem muda é o cérebro.

## Custo estimado

Você paga por uso, direto ao provedor. No Venice (padrão, Neto já tem crédito) — GLM 5.3 Flash como alternativa assertiva (~US$ 0,074 entrada / US$ 0,24 saída por milhão de tokens),
uma tarefa típica de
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
