import { buyerHandler } from './buyer-handler.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function createBuyerRequests(file, { siteOrigin } = {}) {
  mkdirSync(dirname(resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS buyer_requests (id TEXT PRIMARY KEY, owner TEXT NOT NULL, due TEXT NOT NULL, payload TEXT NOT NULL, updated TEXT NOT NULL)');
  const list = db.prepare('SELECT payload FROM buyer_requests WHERE due >= ? ORDER BY updated DESC LIMIT 100');
  const mine = db.prepare('SELECT payload FROM buyer_requests WHERE owner=? AND due >= ? ORDER BY updated DESC');
  const write = db.prepare('INSERT INTO buyer_requests VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET due=excluded.due,payload=excluded.payload,updated=excluded.updated WHERE buyer_requests.owner=excluded.owner');
  const remove = db.prepare('DELETE FROM buyer_requests WHERE id=? AND owner=?');
  const count = db.prepare('SELECT count(*) AS total FROM buyer_requests WHERE owner=?');
  const total = db.prepare('SELECT count(*) AS total FROM buyer_requests');
  const expire = db.prepare('DELETE FROM buyer_requests WHERE due < ?');
  const handler = buyerHandler((method, owner, today, id, record) => {
    if (method === 'GET') {
      const rows = owner ? mine.all(owner, today) : list.all(today);
      return rows.map(row => JSON.parse(row.payload));
    }
    if (method === 'DELETE') return remove.run(id, owner).changes ? 200 : 404;
    expire.run(today);
    const existing = db.prepare('SELECT owner FROM buyer_requests WHERE id=?').get(id);
    if (existing && existing.owner !== owner) return 404;
    if (!existing && (count.get(owner).total >= 100 || total.get().total >= 2000)) return 429;
    write.run(id, owner, record.readyDate, JSON.stringify(record), new Date().toISOString());
    return 200;
  }, siteOrigin);
  handler.close = () => db.close();
  return handler;
}
