// Seed idempotente: upsert por e-mail. Pode rodar quantas vezes for preciso.
import { pathToFileURL } from 'node:url';
import { hashPassword } from '../auth/passwords.js';
import { newId } from '../lib/ids.js';
import { loadConfig } from '../config.js';
import { openDatabase, transaction } from './index.js';

export const SEED_PASSWORD = 'catraca123';
export const SEED_USERS = [
  { name: 'Organizador A', email: 'org.a@catraca.dev', role: 'organizer' },
  { name: 'Organizador B', email: 'org.b@catraca.dev', role: 'organizer' },
  { name: 'Participante Seed', email: 'participante@catraca.dev', role: 'participant' },
];

export function seed(db) {
  const upsert = db.prepare(`
    INSERT INTO users (id, name, email, password_hash, role, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(email) DO UPDATE SET name = excluded.name, role = excluded.role, password_hash = excluded.password_hash
  `);
  transaction(db, () => {
    for (const u of SEED_USERS) {
      upsert.run(newId('usr'), u.name, u.email, hashPassword(SEED_PASSWORD), u.role, new Date().toISOString());
    }
  });
  return SEED_USERS.length;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const db = openDatabase(loadConfig().databasePath);
  const n = seed(db);
  db.close();
  console.log(`seed ok: ${n} contas`);
}
