// Pestaña Notas: Carpeta automática (promedio de tareas visadas con nota) y Carpeta a mano que la reemplaza (012). Modo demo.
// Uso: npx vite build --mode demo && node pruebas/probar_carpeta.mjs
import { ir } from './ir.mjs';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const srv = spawn('python3', ['-m', 'http.server', '4183', '-d', 'dist-demo'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
const res = []; const errores = []; const ok = (c, n) => res.push([Boolean(c), n]);
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
p.on('pageerror', (e) => errores.push(e.message));
try {
  await p.goto('http://localhost:4183/');
  await p.waitForSelector('#f-ingreso'); await p.fill('#usuario', 'docente@demo'); await p.fill('#clave', 'Docente2027'); await p.click('text=Entrar');
  await ir(p, 'materias'); await p.locator('.curso').first().click();
  await p.waitForSelector('#tab-notas'); await p.click('#tab-notas');
  await p.waitForSelector('.planilla details');
  ok((await p.locator('.estrellas').count()) === 0, 'ya no hay estrellas');
  let d = p.locator('.planilla > li > details').first(); await d.locator('summary').first().click();
  ok((await d.locator('.carpeta-auto').textContent()).includes('Carpeta automática'), 'muestra la carpeta automática');
  await d.locator('input[name=carpeta]').fill('11'); await d.locator('button.btn').click();
  ok(await p.isVisible('#err') && (await p.textContent('#err')).includes('Carpeta a mano'), 'carpeta a mano fuera de 1–10: avisa');
  await d.locator('input[name=carpeta]').fill('7,5'); await d.locator('input[name=examen]').fill('8'); await d.locator('button.btn').click();
  await p.waitForFunction(() => document.querySelector('.planilla summary small')?.textContent.includes('C 7,5 (a mano)'));
  ok(true, 'carpeta a mano: la planilla muestra C 7,5 (a mano)');
  await p.screenshot({ path: '/tmp/carpeta.png', fullPage: true });
  d = p.locator('.planilla > li > details').first(); await d.locator('summary').first().click();
  ok((await d.locator('input[name=carpeta]').inputValue()) === '7.5', 'al volver, la carpeta a mano sigue cargada');
  await d.locator('input[name=carpeta]').fill(''); await d.locator('button.btn').click();
  await p.waitForFunction(() => !document.querySelector('.planilla summary small')?.textContent.includes('a mano'));
  ok(true, 'vaciar la carpeta a mano vuelve a la automática');
} catch (e) { ok(false, 'excepción: ' + e.message.split('\n')[0]); }
for (const [c, n] of res) console.log((c ? 'OK    ' : 'FALLA ') + n);
console.log(`${res.filter((x) => x[0]).length}/${res.length} pruebas OK`); console.log(res.every((x) => x[0]) ? 'TODO OK' : 'HAY FALLAS');
console.log('Errores de pagina: ' + (errores.length ? errores.join(' | ') : 'ninguno'));
await b.close(); srv.kill();
