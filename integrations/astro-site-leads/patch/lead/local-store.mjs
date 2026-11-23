import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export function openLocalStore(path, now = Date.now) {
  const database = new DatabaseSync(path);
  database.exec(
    'PRAGMA busy_timeout=2000; PRAGMA journal_mode=WAL;' +
    'CREATE TABLE IF NOT EXISTS inquiries (' +
    'id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, company TEXT NOT NULL, ' +
    'email TEXT NOT NULL, message TEXT NOT NULL, created_at INTEGER NOT NULL);' +
    'CREATE INDEX IF NOT EXISTS inquiries_replay ON inquiries(fingerprint, created_at);',
  );
  const recent = database.prepare(
    'SELECT id FROM inquiries WHERE fingerprint = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 1',
  );
  const insert = database.prepare('INSERT INTO inquiries VALUES (?, ?, ?, ?, ?, ?)');
  return {
    save(lead, fingerprint) {
      const time = now();
      database.exec('BEGIN IMMEDIATE');
      try {
        const existing = recent.get(fingerprint, time - 15 * 60 * 1000);
        if (existing) {
          database.exec('COMMIT');
          return { id: existing.id, created: false };
        }
        const id = randomUUID();
        insert.run(id, fingerprint, lead.company, lead.email, lead.message, time);
        database.exec('COMMIT');
        return { id, created: true };
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => database.close(),
  };
}
