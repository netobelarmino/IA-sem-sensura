// Teste com modelo simulado (mock): nenhum crédito gasto, nenhuma chave real.
// Rode: node --test agente/teste.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runAgent } = require('./agente.js');

function pastaTemp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agente-teste-'));
  fs.writeFileSync(path.join(dir, 'entrada.txt'), 'conteúdo original');
  return dir;
}
const config = { baseUrl: 'http://mock', apiKey: 'mock', modelo: 'mock', maxPassos: 10, autoApprove: true, timeoutComandoMs: 10000 };
const respostaApi = (message) => ({ ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message }] }) });
const chamada = (id, nome, args) => ({ id, type: 'function', function: { name: nome, arguments: JSON.stringify(args) } });

test('ciclo com tools nativas: ler → escrever → rodar comando → final', async () => {
  const cwd = pastaTemp();
  const roteiro = [
    { role: 'assistant', content: null, tool_calls: [chamada('1', 'ler_arquivo', { caminho: 'entrada.txt' })] },
    { role: 'assistant', content: null, tool_calls: [chamada('2', 'escrever_arquivo', { caminho: 'saida.txt', conteudo: 'gerado pelo agente' })] },
    { role: 'assistant', content: null, tool_calls: [chamada('3', 'rodar_comando', { comando: 'cat saida.txt' })] },
    { role: 'assistant', content: 'Pronto: li entrada.txt, criei saida.txt e confirmei com cat.' },
  ];
  let i = 0; const vistas = [];
  const fetchFn = async (url, opcoes) => { vistas.push(JSON.parse(opcoes.body)); return respostaApi(roteiro[i++]); };
  const { resposta, modoJson } = await runAgent({ pedido: 'leia entrada.txt e crie saida.txt', config, cwd, fetchFn, log: () => {} });
  assert.equal(modoJson, false);
  assert.match(resposta, /Pronto/);
  assert.equal(fs.readFileSync(path.join(cwd, 'saida.txt'), 'utf8'), 'gerado pelo agente');
  // o resultado da leitura e do comando voltaram para o modelo
  const ultima = JSON.stringify(vistas.at(-1).messages);
  assert.match(ultima, /conteúdo original/);
  assert.match(ultima, /gerado pelo agente/);
});

test('fallback JSON quando o modelo não suporta tools nativas', async () => {
  const cwd = pastaTemp();
  const roteiro = [
    { status: 400, corpo: '{"error":"tools not supported by this model"}' },
    { mensagem: { role: 'assistant', content: '{"acao":"ferramenta","ferramenta":"editar_arquivo","argumentos":{"caminho":"entrada.txt","trecho_antigo":"original","trecho_novo":"editado"}}' } },
    { mensagem: { role: 'assistant', content: '{"acao":"final","resposta":"Editei entrada.txt."}' } },
  ];
  let i = 0;
  const fetchFn = async () => {
    const r = roteiro[i++];
    if (r.status) return { ok: false, status: r.status, text: async () => r.corpo };
    return respostaApi(r.mensagem);
  };
  const { resposta, modoJson } = await runAgent({ pedido: 'troque original por editado', config, cwd, fetchFn, log: () => {} });
  assert.equal(modoJson, true);
  assert.match(resposta, /Editei/);
  assert.equal(fs.readFileSync(path.join(cwd, 'entrada.txt'), 'utf8'), 'conteúdo editado');
});

test('confirmação recusada impede o comando', async () => {
  const cwd = pastaTemp();
  const roteiro = [
    { role: 'assistant', content: null, tool_calls: [chamada('1', 'rodar_comando', { comando: 'touch nao-deve-existir.txt' })] },
    { role: 'assistant', content: 'Ok, não rodei.' },
  ];
  let i = 0;
  const fetchFn = async () => respostaApi(roteiro[i++]);
  await runAgent({ pedido: 'rode o comando', config: { ...config, autoApprove: false }, cwd, fetchFn, confirmar: async () => false, log: () => {} });
  assert.equal(fs.existsSync(path.join(cwd, 'nao-deve-existir.txt')), false);
});

test('confirmação obrigatória: escrita dentro da pasta também pede aprovação', async () => {
  const cwd = pastaTemp();
  const roteiro = [
    { role: 'assistant', content: null, tool_calls: [chamada('1', 'escrever_arquivo', { caminho: 'novo.txt', conteudo: 'oi' })] },
    { role: 'assistant', content: 'Ok, não escrevi.' },
  ];
  let i = 0; const pedidos = [];
  const fetchFn = async () => respostaApi(roteiro[i++]);
  await runAgent({ pedido: 'crie novo.txt', config: { ...config, autoApprove: false }, cwd, fetchFn,
    confirmar: async (descricao) => { pedidos.push(descricao); return false; }, log: () => {} });
  assert.equal(fs.existsSync(path.join(cwd, 'novo.txt')), false);
  assert.match(pedidos[0], /novo\.txt/);
  assert.match(pedidos[0], /oi/); // prévia do conteúdo mostrada antes de aprovar
});
