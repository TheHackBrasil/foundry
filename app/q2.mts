import { createDb } from './server/db.ts';
const db = await createDb(process.env.DATABASE_URL ?? 'postgres://foundry:foundry@localhost:5432/foundry');
const rows = await db.query("SELECT provedor, tipo_evento, payload, ts FROM webhook_eventos ORDER BY id DESC LIMIT 12");
console.log('webhooks:', rows.length);
for (const r of rows) console.log(new Date(r.ts).toISOString(), '|', r.provedor, '|', r.tipo_evento, '|', JSON.stringify(r.payload).slice(0,180));
await db.close();
