import { createDb } from './server/db.ts';
const db = await createDb(process.env.DATABASE_URL ?? 'postgres://foundry:foundry@localhost:5432/foundry');
const rows = await db.query("SELECT tipo, payload, ts FROM events WHERE tipo IN ('ligacao_fim','contato_falhou','contato_planejado','contato_iniciado','operador_assumiu','operador_decidiu','contato_aceito') ORDER BY id DESC LIMIT 20");
console.log('rows:', rows.length);
for (const r of rows) console.log(new Date(r.ts).toISOString(), '|', r.tipo, '|', JSON.stringify(r.payload).slice(0,230));
await db.close();
