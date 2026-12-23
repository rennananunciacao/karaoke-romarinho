// Teste de ponta a ponta: abre painel, página de pedido e TV num navegador de verdade,
// com o Supabase e o YouTube simulados (tests/mocks). Não precisa de internet nem de conta.
// Primeira vez:  npm install  &&  npx playwright install chromium
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const MOCK = fs.readFileSync(path.join(here, 'mocks/supabase-mock.js'), 'utf8');
const YT = fs.readFileSync(path.join(here, 'mocks/youtube-mock.js'), 'utf8');
const QR = fs.readFileSync(require.resolve('qrcode-generator/qrcode.js'), 'utf8');
const CFG = 'window.KARAOKE={url:"https://teste.supabase.co",key:"teste",youtubeKey:"teste"};';
// Busca simulada: o 1º vídeo "não toca fora do YouTube", os outros tocam
const SEARCH = JSON.stringify({ items: ['BLOCKED0000', 'GOODVIDEO01', 'GOODVIDEO02'].map(v => ({ id: { videoId: v }, snippet: { title: 'Karaoke ' + v, channelTitle: 'Canal', thumbnails: { default: { url: '' } } } })) });

const PORT = 5199, B = `http://localhost:${PORT}/`;
const server = await serve(PORT);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
ctx.setDefaultTimeout(5000);
await ctx.route('**/*', r => {
  const u = r.request().url();
  if (u.includes('supabase-js')) return r.fulfill({ body: MOCK, contentType: 'application/javascript' });
  if (u.includes('qrcode')) return r.fulfill({ body: QR, contentType: 'application/javascript' });
  if (u.includes('iframe_api')) return r.fulfill({ body: YT, contentType: 'application/javascript' });
  if (u.includes('googleapis.com/youtube')) return r.fulfill({ body: SEARCH, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' } });
  if (u.endsWith('/config.js')) return r.fulfill({ body: CFG, contentType: 'application/javascript' });
  if (u.startsWith(B)) return r.continue();
  return r.abort(); // nada sai para a internet
});

const errs = []; let fails = 0;
const watch = (pg, n) => pg.on('pageerror', e => errs.push(n + ': ' + e.message));
async function t(name, fn) { try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FALHOU', name, '\n   ', e.message.split('\n')[0]); } }
const wait = ms => new Promise(r => setTimeout(r, ms));
const db = pg => pg.evaluate(() => JSON.parse(localStorage.getItem('mockdb')));

const cli = await ctx.newPage(); watch(cli, 'pedido');
const host = await ctx.newPage(); watch(host, 'painel');
const tv = await ctx.newPage(); watch(tv, 'tv');

await t('cliente pede pelo celular com a mesa do QR', async () => {
  await cli.goto(B + 'pedido.html?mesa=5'); await wait(500);
  assert.equal(await cli.inputValue('#fMesa'), '5');
  await cli.fill('#fSinger', 'Ana'); await cli.fill('#fSong', 'Evidências'); await cli.click('#sendBtn'); await wait(400);
  assert.match(await cli.innerText('#msg'), /1º da fila/);
  await cli.fill('#fSong', 'Garçom'); await cli.click('#sendBtn'); await wait(400);
  assert.match(await cli.innerText('#mineBox'), /próximo/i);
});

await t('login do apresentador', async () => {
  await host.goto(B + 'painel.html'); await wait(400);
  await host.fill('#lEmail', 'a@b.c'); await host.fill('#lPass', 'errada'); await host.click('#loginForm button'); await wait(300);
  assert.match(await host.innerText('#loginMsg'), /incorretos/);
  await host.fill('#lPass', 'certa'); await host.click('#loginForm button'); await wait(700);
  assert.ok(await host.isVisible('#tab-fila'));
});

await t('pedido no balcão entra no rodízio', async () => {
  await host.fill('#fSinger', 'Bia'); await host.fill('#fSong', 'Exagerado'); await host.click('#addForm button[type=submit]'); await wait(600);
  const q = (await db(host)).pedidos.filter(p => p.status === 'fila').sort((a, b) => a.pos - b.pos).map(p => p.singer);
  assert.deepEqual(q, ['Ana', 'Bia', 'Ana']);
});

await t('fura-fila: cliente pede, apresentador aprova e vai para o 1º lugar', async () => {
  await cli.fill('#fSinger', 'Duda'); await cli.fill('#fSong', 'Sozinho'); await cli.check('#fFura'); await cli.fill('#fComanda', '12'); await cli.click('#sendBtn'); await wait(700);
  await host.click('#queue button.go[data-a=furaOk]'); await wait(200);
  assert.match(await host.innerText('#dlgText'), /comanda 12/);
  await host.click('#dlgYes'); await wait(700);
  assert.match(await host.innerText('#queue li >> nth=0'), /Duda/);
});

await t('painel acha os vídeos dos próximos sozinho', async () => {
  await wait(600);
  const sem = (await db(host)).pedidos.filter(p => p.status === 'fila').slice(0, 3).filter(p => !p.yt);
  assert.equal(sem.length, 0);
});

await t('TV conecta depois de "Começar a noite"', async () => {
  await tv.goto(B + 'tv.html'); await wait(600);
  assert.ok(await tv.isVisible('#start'));
  await tv.click('#startBtn'); await wait(2500);
  assert.equal(await host.innerText('#tvConn'), 'TV conectada');
});

await t('chamar: vídeo bloqueado é trocado sozinho e toca na TV', async () => {
  await host.click('#now [data-a=next]'); await wait(1800);
  const loaded = await tv.evaluate(() => window.__ytLoaded);
  assert.equal(loaded.at(-1), 'GOODVIDEO01');
  assert.ok(await tv.isVisible('#video'));
  assert.match(await tv.innerText('#ovl'), /Duda/);
});

await t('quem está cantando não vota em si mesmo', async () => {
  await wait(300);
  assert.match(await cli.innerText('#voteBox'), /votando em você/);
});

await t('plateia vota pelo celular', async () => {
  // Simula outro celular: esquece os pedidos deste aparelho
  await cli.evaluate(() => localStorage.removeItem('karaoke-meus-pedidos')); await cli.reload(); await wait(700);
  await cli.click('#voteBox [data-vote="4"]'); await wait(600);
  assert.match(await cli.innerText('#voteBox'), /Média 4,0 com 1 voto/);
});

await t('controles da TV: volume', async () => {
  await host.click('#tvCtl [data-p=vdown]'); await wait(1500);
  assert.equal(await tv.evaluate(() => window.__ytVol), 90);
});

await t('vídeo acaba: contagem e próximo chamado sozinho', async () => {
  // O vídeo simulado dura 3 s e o intervalo é de 2 s: espera a Ana ser chamada
  let cur = null;
  for (let i = 0; i < 40 && !(cur && cur.singer === 'Ana'); i++) { await wait(250); cur = (await db(host)).pedidos.find(p => p.status === 'cantando'); }
  assert.equal(cur && cur.singer, 'Ana');
  assert.equal((await db(host)).pedidos.find(p => p.singer === 'Duda').status, 'cantou');
  // Desliga o avanço automático para os próximos testes terem alguém no palco
  await host.click('nav [data-tab=ajustes]'); await host.uncheck('#cAuto'); await wait(400); await host.click('nav [data-tab=fila]');
});

await t('trocar vídeo colando um link', async () => {
  await host.click('#now [data-a=video]'); await wait(500);
  await host.fill('#vLink', 'https://youtu.be/GOODVIDEO02'); await host.click('#vUse'); await wait(1500);
  assert.equal(await tv.evaluate(() => window.__ytLoaded.at(-1)), 'GOODVIDEO02');
});

await t('ausente volta posições', async () => {
  const before = await host.innerText('#queue li >> nth=0');
  await host.click('#queue [data-a=absent] >> nth=0'); await wait(600);
  assert.match(await host.innerText('#queue'), /não apareceu 1x/);
  assert.notEqual(await host.innerText('#queue li >> nth=0'), before);
});

await t('histórico, ranking e comandas do fura-fila', async () => {
  await host.click('nav [data-tab=historico]'); await wait(300);
  assert.match(await host.innerText('#rankBars'), /Duda/);
  assert.match(await host.innerText('#furaBody'), /12/);
});

await t('relatórios carregam', async () => {
  await host.click('nav [data-tab=relatorios]'); await wait(800);
  assert.match(await host.innerText('#rStats'), /pedidos/);
});

await t('promoção cadastrada aparece na TV com palco livre', async () => {
  await host.click('nav [data-tab=ajustes]'); await wait(200);
  await host.fill('#pTitulo', 'Chopp em dobro'); await host.click('#pAdd'); await wait(500);
  assert.match(await host.innerText('#promoList'), /Chopp em dobro/);
});

await t('QR das mesas', async () => {
  await host.click('nav [data-tab=qr]'); await host.fill('#qrN', '4'); await host.click('#qrMake'); await wait(300);
  assert.equal(await host.locator('.qrcard svg').count(), 4);
});

await t('nenhum erro de JavaScript nas páginas', async () => { assert.deepEqual(errs, []); });

await browser.close(); server.close();
console.log(fails ? `\n${fails} teste(s) falharam` : '\nTodos os testes de tela passaram');
process.exit(fails ? 1 : 0);
