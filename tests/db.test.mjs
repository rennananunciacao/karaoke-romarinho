// Testa o db/supabase.sql num Postgres de verdade (PGlite, roda dentro do Node).
// Confere: instalação do zero, atualização por cima de versões antigas e as regras da fila.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SQL = fs.readFileSync(path.join(here, '..', 'db', 'supabase.sql'), 'utf8');
const OLD = { onda2: 'fixtures/supabase-onda2.sql', onda4: 'fixtures/supabase-onda4.sql' };
let fails = 0;
async function t(name, fn) { try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FALHOU', name, '\n   ', e.message); } }

async function fresh(base) {
  const db = new PGlite();
  // Papéis e publicação que o Supabase já tem
  await db.exec('create role anon; create role authenticated; create publication supabase_realtime;');
  if (base) { await db.exec(fs.readFileSync(path.join(here, OLD[base]), 'utf8')); await db.query(`select fazer_pedido('Velho','1','Antiga')`); }
  await db.exec(SQL); await db.exec(SQL); // rodar duas vezes não pode quebrar
  return db;
}
const pedir = (db, s, mesa, t, extra = {}) => db.query(
  `select * from fazer_pedido($1,$2,$3,$4,$5,$6,$7,$8)`,
  [s, mesa, t, extra.artist || '', extra.code || '', extra.yt || '', !!extra.fura, extra.comanda || '']).then(r => r.rows[0]);
const erro = async p => { try { await p; return ''; } catch (e) { return e.message; } };
const fila = async db => (await db.query(`select singer, title from pedidos where status='fila' order by pos`)).rows.map(r => r.singer + ':' + r.title).join(' > ');

for (const base of [null, 'onda2', 'onda4']) {
  const nome = base ? 'atualizando da ' + base : 'instalação do zero';
  await t(nome + ': mantém pedidos antigos', async () => {
    const db = await fresh(base);
    const n = Number((await db.query('select count(*) from pedidos')).rows[0].count);
    assert.equal(n, base ? 1 : 0);
    assert.equal((await db.query('select count(*) from pg_proc where proname=$1', ['fazer_pedido'])).rows[0].count, 1);
  });
}

const db = await fresh(null);
await t('rodízio por cantor', async () => {
  for (const [s, m] of [['Ana', 'A1'], ['Ana', 'A2'], ['Bia', 'B1'], ['Caio', 'C1']]) await pedir(db, s, '1', m);
  assert.equal(await fila(db), 'Ana:A1 > Bia:B1 > Caio:C1 > Ana:A2');
});
await t('limite por cantor', async () => {
  assert.match(await erro(pedir(db, 'Ana', '1', 'A3')), /limite é 2/);
});
await t('não repete música na noite', async () => {
  assert.match(await erro(pedir(db, 'Duda', '1', 'B1')), /já foi pedida/);
});
await t('filtro de nomes (e não bloqueia Cunha/Enviado)', async () => {
  assert.match(await erro(pedir(db, 'P.O.R.R.A', '1', 'X1')), /nome não pode/);
  assert.equal(await erro(pedir(db, 'Cunha', '1', 'X2')), '');
  assert.equal(await erro(pedir(db, 'Enviado', '1', 'X3')), '');
});
await t('horário da fila', async () => {
  await db.exec(`update config set abre_as=((now() at time zone 'America/Sao_Paulo')::time + interval '1 hour'), fecha_as=((now() at time zone 'America/Sao_Paulo')::time + interval '2 hour')`);
  assert.match(await erro(pedir(db, 'Edu', '1', 'E1')), /funcionam das/);
  await db.exec('update config set abre_as=null, fecha_as=null');
});
await t('fura-fila pede comanda e fica pendente', async () => {
  await db.exec('update config set fura_ativo=true');
  assert.match(await erro(pedir(db, 'Fe', '1', 'F1', { fura: true })), /comanda/);
  await pedir(db, 'Fe', '1', 'F1', { fura: true, comanda: '12' });
  assert.equal((await db.query(`select fura_status from pedidos where singer='Fe'`)).rows[0].fura_status, 'pendente');
});
await t('votação: um voto por aparelho, pode mudar, fecha depois', async () => {
  const id = (await db.query(`select id from pedidos where singer='Ana' and title='A1'`)).rows[0].id;
  assert.match(await erro(db.query(`select * from votar($1,'aparelho1',5)`, [id])), /fechou/);
  await db.exec(`update pedidos set status='cantando' where id=${id}`);
  assert.ok((await db.query('select started_at from pedidos where id=$1', [id])).rows[0].started_at, 'cronômetro marca início');
  await db.query(`select * from votar($1,'aparelho1',5)`, [id]);
  await db.query(`select * from votar($1,'aparelho2',3)`, [id]);
  const r = (await db.query(`select * from votar($1,'aparelho1',1)`, [id])).rows[0];
  assert.equal(Number(r.votos), 2); assert.equal(Number(r.media), 2);
  await db.exec(`update pedidos set status='cantou', done_at=now()-interval '5 minutes' where id=${id}`);
  assert.match(await erro(db.query(`select * from votar($1,'aparelho3',4)`, [id])), /fechou/);
});
await t('permissões: cliente só lê, apresentador altera', async () => {
  const p = await fresh(null);
  const como = async (papel, sql) => {
    await p.exec('set role ' + papel);
    try { return await erro(p.query(sql)); } finally { await p.exec('reset role'); }
  };
  for (const tab of ['config', 'musicas', 'pedidos', 'promos', 'player']) assert.equal(await como('anon', 'select * from ' + tab), '', tab);
  assert.match(await como('anon', 'select * from filtro'), /permission denied/);
  assert.match(await como('anon', "update pedidos set status='removido'"), /permission denied/);
  assert.equal(await como('anon', "select * from fazer_pedido('Ana','1','Evidências')"), '');
  for (const tab of ['config', 'musicas', 'pedidos', 'promos', 'player', 'filtro', 'votos']) assert.equal(await como('authenticated', 'select * from ' + tab), '', tab);
  assert.equal(await como('authenticated', "update pedidos set status='cantando'"), '');
  assert.equal(await como('authenticated', "insert into promos (titulo) values ('Teste')"), '');
});
await t('tabelas em tempo real', async () => {
  const pub = (await db.query(`select string_agg(tablename, ',' order by tablename) t from pg_publication_tables where pubname='supabase_realtime'`)).rows[0].t;
  assert.equal(pub, 'config,pedidos,player,promos');
});

console.log(fails ? `\n${fails} teste(s) falharam` : '\nTodos os testes do banco passaram');
process.exit(fails ? 1 : 0);
