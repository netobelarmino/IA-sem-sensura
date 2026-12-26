'use strict';
const { createApp, loadEnvFile } = require('./app');
loadEnvFile();
const { app, cfg } = createApp();
app.listen(cfg.port, '0.0.0.0', () => {
  console.log(`${cfg.appName} rodando em http://localhost:${cfg.port}${cfg.testMode ? ' (MODO DE TESTE: IA e PIX simulados)' : ''}`);
});
