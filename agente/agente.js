#!/usr/bin/env node
// Agente pessoal do Neto: conversa + ferramentas (arquivos e terminal) em ciclo.
// Node 22+, sem dependências. Modelo via API compatível com OpenAI (Venice, OpenRouter, etc.).
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { exec } = require('child_process');

const AGENTE_DIR = __dirname;
const HISTORICO = path.join(AGENTE_DIR, '.historico.json');

// ---------- .env ----------
function carregarEnv(arquivo) {
  try {
    for (const linha of fs.readFileSync(arquivo, 'utf8').split(/\r?\n/)) {
      const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch {}
}
carregarEnv(path.join(AGENTE_DIR, '.env'));

function configPadrao() {
  return {
    baseUrl: (process.env.AI_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/$/, ''),
    apiKey: process.env.AI_API_KEY || '',
    modelo: process.env.AI_MODEL || 'z-ai/glm-5.3-flash',
    maxPassos: parseInt(process.env.AGENT_MAX_STEPS || '30', 10),
    autoApprove: String(process.env.AGENT_AUTO_APPROVE || '').toLowerCase() === 'true',
    timeoutComandoMs: parseInt(process.env.AGENT_COMMAND_TIMEOUT_MS || '120000', 10),
  };
}

// ---------- ferramentas ----------
const IGNORAR = new Set(['node_modules', '.git', 'data']);
function truncar(s, n = 8000) { s = String(s); return s.length > n ? s.slice(0, n) + `\n[...cortado, ${s.length} caracteres no total]` : s; }
function dentroDaPasta(cwd, alvo) { const rel = path.relative(cwd, alvo); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)); }

const FERRAMENTAS = [
  { nome: 'listar_arquivos', descricao: 'Lista arquivos e pastas de um caminho relativo à pasta de trabalho.', parametros: { type: 'object', properties: { caminho: { type: 'string', description: 'Pasta relativa, ex: "." ou "src"' } }, required: [] } },
  { nome: 'ler_arquivo', descricao: 'Lê o conteúdo de um arquivo de texto.', parametros: { type: 'object', properties: { caminho: { type: 'string' } }, required: ['caminho'] } },
  { nome: 'escrever_arquivo', descricao: 'Cria ou sobrescreve um arquivo com o conteúdo dado. Cria as pastas se preciso.', parametros: { type: 'object', properties: { caminho: { type: 'string' }, conteudo: { type: 'string' } }, required: ['caminho', 'conteudo'] } },
  { nome: 'editar_arquivo', descricao: 'Substitui um trecho exato de um arquivo por outro (primeira ocorrência).', parametros: { type: 'object', properties: { caminho: { type: 'string' }, trecho_antigo: { type: 'string' }, trecho_novo: { type: 'string' } }, required: ['caminho', 'trecho_antigo', 'trecho_novo'] } },
  { nome: 'rodar_comando', descricao: 'Roda um comando no terminal, na pasta de trabalho, e devolve a saída.', parametros: { type: 'object', properties: { comando: { type: 'string' } }, required: ['comando'] } },
  { nome: 'buscar_texto', descricao: 'Busca um texto nos arquivos da pasta (ignora node_modules e .git).', parametros: { type: 'object', properties: { texto: { type: 'string' }, caminho: { type: 'string' } }, required: ['texto'] } },
];

async function executarFerramenta(nome, args, ctx) {
  const { cwd, config, confirmar, log } = ctx;
  const resolver = (p) => path.resolve(cwd, p || '.');
  log(`  ⚙ ${nome} ${JSON.stringify(args).slice(0, 160)}`);
  try {
    if (nome === 'listar_arquivos') {
      const dir = resolver(args.caminho);
      const itens = fs.readdirSync(dir, { withFileTypes: true })
        .filter((i) => !IGNORAR.has(i.name))
        .map((i) => (i.isDirectory() ? i.name + '/' : i.name));
      return itens.join('\n') || '(pasta vazia)';
    }
    if (nome === 'ler_arquivo') return truncar(fs.readFileSync(resolver(args.caminho), 'utf8'));
    if (nome === 'escrever_arquivo' || nome === 'editar_arquivo') {
      const alvo = resolver(args.caminho);
      if (!config.autoApprove) {
        const fora = dentroDaPasta(cwd, alvo) ? '' : ' (FORA da pasta atual)';
        const detalhe = nome === 'escrever_arquivo'
          ? `${fs.existsSync(alvo) ? 'Sobrescrever' : 'Criar'} arquivo${fora}: ${args.caminho} (${(args.conteudo || '').length} caracteres)\n--- início do conteúdo ---\n${truncar(args.conteudo || '', 600)}\n--- fim da prévia ---`
          : `Editar arquivo${fora}: ${args.caminho}\n- trocar: ${truncar(args.trecho_antigo, 300)}\n- por:    ${truncar(args.trecho_novo, 300)}`;
        if (!(await confirmar(detalhe))) return 'Usuário recusou esta alteração. Não insista nela; pergunte o que ele prefere ou siga para outra parte do pedido.';
      }
      fs.mkdirSync(path.dirname(alvo), { recursive: true });
      if (nome === 'escrever_arquivo') { fs.writeFileSync(alvo, args.conteudo ?? ''); return `Arquivo escrito: ${args.caminho} (${(args.conteudo || '').length} caracteres)`; }
      const atual = fs.readFileSync(alvo, 'utf8');
      if (!atual.includes(args.trecho_antigo)) return 'ERRO: trecho_antigo não encontrado no arquivo. Leia o arquivo e tente com o trecho exato.';
      fs.writeFileSync(alvo, atual.replace(args.trecho_antigo, args.trecho_novo));
      return `Arquivo editado: ${args.caminho}`;
    }
    if (nome === 'rodar_comando') {
      if (!config.autoApprove && !(await confirmar(`Rodar comando no terminal:\n  ${args.comando}`))) return 'Usuário recusou o comando. Não insista nele; pergunte o que ele prefere ou siga para outra parte do pedido.';
      return await new Promise((resolve) => {
        exec(args.comando, { cwd, timeout: config.timeoutComandoMs, maxBuffer: 1024 * 1024 }, (erro, stdout, stderr) => {
          resolve(truncar(`código de saída: ${erro ? (erro.code ?? 1) : 0}\n${stdout || ''}${stderr ? '\n[stderr]\n' + stderr : ''}`));
        });
      });
    }
    if (nome === 'buscar_texto') {
      const achados = [];
      const andar = (dir, prof) => {
        if (prof > 6 || achados.length >= 60) return;
        for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
          if (IGNORAR.has(item.name)) continue;
          const p = path.join(dir, item.name);
          if (item.isDirectory()) andar(p, prof + 1);
          else if (item.isFile() && fs.statSync(p).size < 512 * 1024) {
            try {
              fs.readFileSync(p, 'utf8').split(/\r?\n/).forEach((linha, i) => {
                if (linha.includes(args.texto) && achados.length < 60) achados.push(`${path.relative(cwd, p)}:${i + 1}: ${linha.trim().slice(0, 160)}`);
              });
            } catch {}
          }
        }
      };
      andar(resolver(args.caminho), 0);
      return achados.join('\n') || 'Nada encontrado.';
    }
    return `ERRO: ferramenta desconhecida: ${nome}`;
  } catch (e) { return `ERRO: ${e.message}`; }
}

// ---------- conversa com o modelo ----------
function sistema(modoJson) {
  const base = `Você é o agente pessoal do Neto, rodando no computador dele, na pasta de trabalho atual.
Fale português do Brasil, direto e simples. Você CONSEGUE agir: tem ferramentas para listar, ler, escrever e editar arquivos, buscar texto e rodar comandos no terminal.
Trabalhe em ciclo: use uma ferramenta, veja o resultado, continue até concluir o pedido. Não peça para o Neto fazer o que você pode fazer com as ferramentas. Antes de editar, leia o arquivo. Depois de mudar código, rode o teste/comando que prova que funcionou. Se der erro, leia a saída, corrija e tente de novo.
Não invente conteúdo de arquivo que você não leu. Ao concluir, resuma em poucas linhas o que fez e o que provou.`;
  if (!modoJson) return base;
  const lista = FERRAMENTAS.map((f) => `- ${f.nome}(${Object.keys(f.parametros.properties).join(', ')}): ${f.descricao}`).join('\n');
  return base + `\n\nIMPORTANTE — formato de ação: responda SOMENTE com um JSON válido, sem texto fora dele.
Para usar uma ferramenta: {"acao":"ferramenta","ferramenta":"NOME","argumentos":{...}}
Para responder ao Neto e encerrar: {"acao":"final","resposta":"seu texto"}
Ferramentas disponíveis:\n${lista}`;
}

async function chamarModelo(mensagens, config, fetchFn, modoJson) {
  const corpo = { model: config.modelo, messages: mensagens, temperature: 0.4 };
  if (!modoJson) {
    corpo.tools = FERRAMENTAS.map((f) => ({ type: 'function', function: { name: f.nome, description: f.descricao, parameters: f.parametros } }));
    corpo.tool_choice = 'auto';
  }
  const resp = await fetchFn(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify(corpo),
  });
  const texto = await resp.text();
  let dados; try { dados = JSON.parse(texto); } catch { dados = null; }
  if (!resp.ok) {
    const erro = new Error(`API respondeu ${resp.status}: ${truncar(texto, 500)}`);
    erro.status = resp.status; erro.corpo = texto;
    throw erro;
  }
  return dados.choices[0].message;
}

function extrairJson(texto) {
  if (!texto) return null;
  const limpo = texto.replace(/```(?:json)?/gi, '').trim();
  const ini = limpo.indexOf('{'); const fim = limpo.lastIndexOf('}');
  if (ini < 0 || fim <= ini) return null;
  try { return JSON.parse(limpo.slice(ini, fim + 1)); } catch { return null; }
}

// Roda um pedido até concluir. Devolve { resposta, passos, modoJson }.
async function runAgent({ pedido, historico = [], config = configPadrao(), cwd = process.cwd(), fetchFn = fetch, confirmar = async () => true, log = console.log }) {
  let modoJson = config.modoJson || false;
  const mensagens = [{ role: 'system', content: sistema(modoJson) }, ...historico, { role: 'user', content: pedido }];
  for (let passo = 1; passo <= config.maxPassos; passo++) {
    let msg;
    try {
      msg = await chamarModelo(mensagens, config, fetchFn, modoJson);
    } catch (e) {
      // Modelo sem suporte a tools nativas: cai para o modo JSON e tenta de novo.
      if (!modoJson && (e.status === 400 || e.status === 404 || e.status === 422 || /tool/i.test(e.corpo || ''))) {
        log('  (modelo sem tools nativas — usando modo JSON)');
        modoJson = true;
        mensagens[0] = { role: 'system', content: sistema(true) };
        passo--; continue;
      }
      throw e;
    }
    if (!modoJson && msg.tool_calls && msg.tool_calls.length) {
      mensagens.push(msg);
      for (const chamada of msg.tool_calls) {
        let args = {}; try { args = JSON.parse(chamada.function.arguments || '{}'); } catch {}
        const resultado = await executarFerramenta(chamada.function.name, args, { cwd, config, confirmar, log });
        mensagens.push({ role: 'tool', tool_call_id: chamada.id, content: resultado });
      }
      continue;
    }
    if (modoJson) {
      const acao = extrairJson(msg.content);
      if (acao && acao.acao === 'ferramenta') {
        mensagens.push({ role: 'assistant', content: msg.content });
        const resultado = await executarFerramenta(acao.ferramenta, acao.argumentos || {}, { cwd, config, confirmar, log });
        mensagens.push({ role: 'user', content: `Resultado da ferramenta ${acao.ferramenta}:\n${resultado}\nContinue: próximo JSON de ferramenta ou {"acao":"final",...}.` });
        continue;
      }
      if (acao && acao.acao === 'final') return { resposta: acao.resposta || '', passos: passo, modoJson };
      // Resposta fora do formato: trata como resposta final em texto.
      return { resposta: msg.content || '', passos: passo, modoJson };
    }
    return { resposta: msg.content || '', passos: passo, modoJson };
  }
  return { resposta: `Parei no limite de ${config.maxPassos} passos. Peça para continuar ou aumente AGENT_MAX_STEPS no .env.`, passos: config.maxPassos, modoJson };
}

// ---------- histórico local ----------
function salvarHistorico(papel, texto) {
  let lista = [];
  try { lista = JSON.parse(fs.readFileSync(HISTORICO, 'utf8')); } catch {}
  lista.push({ data: new Date().toISOString(), papel, texto });
  fs.writeFileSync(HISTORICO, JSON.stringify(lista.slice(-500), null, 2));
}

// ---------- CLI ----------
async function main() {
  const config = configPadrao();
  if (!config.apiKey) {
    console.log('Falta a chave: copie agente/.env.example para agente/.env e preencha AI_API_KEY com a sua chave (Venice ou OpenRouter). Nunca cole a chave no chat.');
    process.exit(1);
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const perguntar = (q) => new Promise((r) => rl.question(q, r));
  const confirmar = async (descricao) => {
    const r = await perguntar(`\n⚠ O agente quer fazer isto:\n${descricao}\nAprova? (s/n): `);
    return ['s','sim','y'].includes(r.trim().toLowerCase());
  };
  console.log(`Agente pronto. Modelo: ${config.modelo} | Pasta: ${process.cwd()}`);
  console.log('Digite o pedido em português. Comandos: "limpar" (nova conversa), "sair".');
  let historico = [];
  for (;;) {
    const pedido = (await perguntar('\nVocê: ')).trim();
    if (!pedido) continue;
    if (pedido.toLowerCase() === 'sair') break;
    if (pedido.toLowerCase() === 'limpar') { historico = []; console.log('Conversa limpa.'); continue; }
    salvarHistorico('user', pedido);
    try {
      const { resposta } = await runAgent({ pedido, historico, config, confirmar });
      console.log(`\nAgente: ${resposta}`);
      salvarHistorico('assistant', resposta);
      historico.push({ role: 'user', content: pedido }, { role: 'assistant', content: resposta });
      historico = historico.slice(-20);
    } catch (e) { console.log(`\nErro: ${e.message}`); }
  }
  rl.close();
}

if (require.main === module) main();
module.exports = { runAgent, executarFerramenta, extrairJson, configPadrao, FERRAMENTAS };
