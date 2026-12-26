# IA Sem Frescura

SaaS de chat com IA (somente texto), vendido por assinatura via PIX.
A mesma conta e as **mesmas conversas no celular e no computador**: tudo fica salvo no servidor (banco SQLite), não no aparelho.

- Node.js 22, Express, SQLite (better-sqlite3), HTML/CSS/JS puros. Um processo só.
- IA pela AI/ML API (compatível com OpenAI), sempre pelo servidor — a chave nunca vai ao navegador.
- Moderação obrigatória antes e depois de cada resposta.
- PIX pela PushinPay, com confirmação consultada na API (nunca só pelo webhook).
- Sem chaves no `.env`, abre em **modo de teste local** (IA e PIX simulados, com aviso na tela). Em produção esse modo é impossível: o servidor nem sobe sem as chaves.

## Rodar no seu computador

Pré-requisito: [Node.js 22+](https://nodejs.org) instalado.

```bash
git clone https://github.com/netobelarmino/ia-sem-frescura.git
cd ia-sem-frescura
npm install
cp .env.example .env   # no Windows: copy .env.example .env
npm start
```

Abra **http://localhost:3000**. Sem preencher chaves, já funciona em modo de teste: crie uma conta, converse com a IA simulada e simule o PIX.

## Preencher o .env (você mesmo, nunca no chat)

Edite o arquivo `.env` e preencha:

| Campo | O que é |
|---|---|
| `SESSION_SECRET` | Uma frase longa e aleatória, inventada por você |
| `ADMIN_EMAIL` | Seu e-mail — só ele vê a tela Admin |
| `AI_API_KEY` | Chave da AI/ML API (https://aimlapi.com, recarga mínima US$ 20) ou da OpenRouter (https://openrouter.ai, recarga mínima US$ 5 — alternativa mais barata, ver bloco comentado no `.env.example`) |
| `PUSHINPAY_TOKEN` | Token da PushinPay (só se for vender) |
| `PUSHINPAY_WEBHOOK_SECRET` | Um segredo inventado por você; configure o mesmo valor como cabeçalho personalizado `x-webhook-secret` no painel da PushinPay |
| `APP_URL` | Endereço público do site (na VPS: `https://seu-dominio`) |
| `PRICE_CENTS`, `PLAN_DAYS`, `FREE_MESSAGES`, `PLAN_MESSAGES` | Preço e limites |

**Nunca cole chave no chat, em print ou em grupo. Chave é igual senha.** O `.env` já está no `.gitignore` e não sobe para o GitHub.

Depois de preencher, rode `npm start` de novo: o aviso de modo de teste some e a IA real entra.

## Abrir no celular

- **Na mesma rede Wi-Fi do computador:** descubra o IP do computador (ex.: `192.168.0.10`) e abra no celular `http://192.168.0.10:3000`. A conversa é a mesma, porque está no servidor (seu computador).
- **Fora de casa / para vender:** precisa estar numa **VPS com domínio e HTTPS** (passo a passo abaixo) — ou um túnel. Rodando só no seu computador, o celular fora da sua rede não alcança.

## Colocar no ar (VPS + domínio + HTTPS)

1. Contrate uma VPS comum (sem GPU) com Docker instalado e aponte o DNS do seu domínio (registro A) para o IP dela.
2. Na VPS:
   ```bash
   git clone https://github.com/netobelarmino/ia-sem-frescura.git
   cd ia-sem-frescura
   cp .env.example .env
   ```
3. Edite o `.env`: preencha as chaves, `APP_URL=https://seu-dominio` e acrescente a linha `DOMAIN=seu-dominio`.
4. Suba:
   ```bash
   docker compose up -d --build
   ```
   O Caddy tira o certificado HTTPS sozinho. Abra `https://seu-dominio`.
5. No painel da PushinPay, configure o cabeçalho personalizado do webhook: nome `x-webhook-secret`, valor igual ao `PUSHINPAY_WEBHOOK_SECRET` do `.env`.
6. Faça um PIX real de teste e confira se o acesso libera antes de vender.

## Backup do banco

O banco fica no volume `app-data` do Docker. Para copiar:

```bash
docker compose exec app node -e "require('better-sqlite3')('/data/app.db').backup('/data/backup.db').then(()=>console.log('ok'))"
docker compose cp app:/data/backup.db ./backup-$(date +%F).db
```

Guarde a cópia fora da VPS. Para restaurar, pare o app, copie o arquivo de volta como `/data/app.db` e suba de novo.

Rodando local sem Docker, o banco é o arquivo `data/app.db` — copie esse arquivo.

## Testes

```bash
npm test
```

Provam: cota grátis barrando e assinante usando; pagamento repetido sem somar dias; webhook falso/valor errado/não pago sem liberar; isolamento entre usuários; falha de moderação sem deixar passar; mensagens simultâneas sem furar a cota.

## Antes de vender

- Confirme com a AI/ML API se pode vender assinatura usando a API deles.
- Confirme com a PushinPay se o seu tipo de produto é aceito.
- Troque os textos provisórios em `content/termos.md` e `content/privacidade.md` pelos seus, revisados (LGPD). A privacidade precisa citar que as mensagens vão ao provedor de IA — o Admin avisa se não citar.
- O aviso obrigatório da PushinPay (cláusula 4.10) já aparece na página de venda e antes do pagamento.
- "Sem censura" não é "vale tudo": você responde pelo que coloca no ar.

## Agente pessoal (pasta `agente/`)

Separado do site de chat: um agente que roda **no seu computador**, conversa em
português e age — lê, escreve e edita arquivos e roda comandos em ciclo, com o
modelo que você escolher (Venice, OpenRouter ou outro compatível com OpenAI).
É ferramenta sua, sem moderação; o site para vender continua com a dele.
Como instalar, rodar e trocar de modelo: [agente/README.md](agente/README.md).
