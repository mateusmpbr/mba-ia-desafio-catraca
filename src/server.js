import { createServer } from 'node:http';
import { loadConfig } from './config.js';
import { openDatabase } from './db/index.js';
import { seed } from './db/seed.js';
import { createApp } from './app.js';
import { features } from './features/index.js';

const config = loadConfig();
const db = openDatabase(config.databasePath);
seed(db);

const { handler, deps } = createApp({ db, config, features });
for (const feature of features) await feature.start?.(deps);

const server = createServer(handler);
server.listen(config.port, () => {
  console.log(`Catraca ouvindo em http://localhost:${config.port}`);
});

function shutdown(signal) {
  console.log(`${signal} recebido, encerrando`);
  for (const feature of features) feature.stop?.(deps);
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
