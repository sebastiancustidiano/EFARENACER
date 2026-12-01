// 016: el material (PDF/imagen) se descarga con su nombre en cada toque, sin abrir una pestaña. Modo demo.
// Uso: npx vite build --mode demo && node pruebas/probar_descarga.mjs
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const srv = spawn('python3', ['-m', 'http.server', '4185', '-d', 'dist-demo'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
const res = []; const errores = []; const ok = (c, n) => res.push([Boolean(c), n]);
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
const p = await ctx.newPage();
p.on('pageerror', (e) => errores.push(e.message));
let pestañas = 0; ctx.on('page', () => pestañas++);
const entrar = async (u, c) => { await p.waitForSelector('#f-ingreso'); await p.fill('#usuario', u); await p.fill('#clave', c); await p.click('text=Entrar'); };
try {
  await p.goto('http://localhost:4185/');
  await entrar('203001', 'Inicial23');
  await p.waitForSelector('#f-clave'); await p.fill('#nueva', 'Mandarina27'); await p.fill('#repetida', 'Mandarina27'); await p.click('text=Guardar clave');
  await p.waitForSelector('#mis-clases .cuatri'); await p.click('#mis-clases .cuatri summary >> nth=0'); await p.click('#mis-clases .curso');
  await p.waitForSelector('[data-archivo]');
  for (const vez of [1, 2]) {
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-archivo]')]);
    ok(d.suggestedFilename().startsWith('Apunte'), `toque ${vez}: descarga con el nombre del material (${d.suggestedFilename()})`);
    await p.waitForSelector('[data-archivo] small.estado >> text=Listo');
  }
  ok(pestañas === 0, 'no abre pestañas nuevas');
} catch (e) { errores.push(e.message); }
await b.close(); srv.kill();
for (const [c, n] of res) console.log(c ? 'OK ' : 'MAL', n);
console.log(errores.length ? 'errores: ' + errores.join(' | ') : 'sin errores', `${res.filter((r) => r[0]).length}/${res.length}`);
