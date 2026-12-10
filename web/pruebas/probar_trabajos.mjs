// Pestaña Notas: agregar, renombrar (y nombre repetido) y eliminar trabajos. Modo demo.
// Uso: npx vite build --mode demo && node pruebas/probar_trabajos.mjs
import { ir } from './ir.mjs';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const srv = spawn('python3', ['-m', 'http.server', '4182', '-d', 'dist-demo'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
const res = []; const errores = []; const ok = (c, n) => res.push([Boolean(c), n]);
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
p.on('pageerror', (e) => errores.push(e.message));
const titulos = () => p.locator('.lista-trabajos .titulo-trabajo').allTextContents();
try {
  await p.goto('http://localhost:4182/');
  await p.waitForSelector('#f-ingreso'); await p.fill('#usuario', 'docente@demo'); await p.fill('#clave', 'Docente2027'); await p.click('text=Entrar');
  await ir(p, 'materias'); await p.locator('.curso').first().click();
  await p.waitForSelector('#tab-notas'); await p.click('#tab-notas');
  await p.waitForSelector('#nuevo-trabajo');
  for (const t of ['Carpeta', 'TP de campo']) { await p.fill('#nuevo-trabajo input', t); await p.click('#nuevo-trabajo button'); await p.waitForSelector(`.titulo-trabajo:text-is("${t}")`); }
  ok(JSON.stringify(await titulos()) === '["Carpeta","TP de campo"]', 'agrega dos trabajos');
  await p.fill('#nuevo-trabajo input', 'tp de campo'); await p.click('#nuevo-trabajo button');
  await p.waitForSelector('#err:not([hidden])');
  ok((await p.textContent('#err')).includes('Ya hay un trabajo'), 'no deja repetir nombre');
  await p.locator('.lista-trabajos li').first().locator('[data-accion=renombrar]').click();
  await p.fill('.lista-trabajos form input', 'Informe de feria'); await p.click('.lista-trabajos form >> text=Guardar');
  await p.waitForSelector('.titulo-trabajo:text-is("Informe de feria")');
  ok(JSON.stringify(await titulos()) === '["Informe de feria","TP de campo"]', 'renombra');
  ok(await p.locator('.editor-nota label', { hasText: 'Informe de feria' }).count() > 0, 'la planilla usa el nombre nuevo');
  await p.screenshot({ path: '/tmp/trabajos.png', fullPage: false });
  const elim = p.locator('.lista-trabajos li').first().locator('[data-accion=eliminar]');
  await elim.click();
  ok((await elim.textContent()).includes('¿Seguro?'), 'eliminar pide confirmación');
  ok((await titulos()).length === 2, 'sin confirmar no borra');
  await elim.click();
  await p.waitForFunction(() => document.querySelectorAll('.lista-trabajos .titulo-trabajo').length === 1);
  ok(JSON.stringify(await titulos()) === '["TP de campo"]', 'elimina con el segundo toque');
  ok(await p.locator('.editor-nota label', { hasText: 'Informe de feria' }).count() === 0, 'sale de la planilla');
} catch (e) { res.push([false, 'excepción: ' + e.message.split('\n')[0]]); }
await b.close(); srv.kill();
for (const [c, n] of res) console.log(c ? 'OK   ' : 'FALLA', n);
console.log(`${res.filter((r) => r[0]).length}/${res.length} pruebas OK`); console.log('Errores de pagina:', errores.length ? errores : 'ninguno');
process.exit(res.every((r) => r[0]) && !errores.length ? 0 : 1);
