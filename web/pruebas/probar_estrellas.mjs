// Pestaña Notas: carpeta con estrellas (completitud + prolijidad, 1 a 5 c/u). Modo demo.
// Uso: npx vite build --mode demo && node pruebas/probar_estrellas.mjs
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
  await p.waitForSelector('.curso'); await p.locator('.curso').first().click();
  await p.waitForSelector('#tab-notas'); await p.click('#tab-notas');
  await p.waitForSelector('.planilla details');
  const d = p.locator('.planilla details').first(); await d.locator('summary').click();
  const comp = d.locator('.estrellas[data-nombre=completitud] label'), prol = d.locator('.estrellas[data-nombre=prolijidad] label');
  ok(await comp.count() === 5 && await prol.count() === 5, 'hay 5 estrellas en cada concepto');
  await comp.nth(3).click(); await prol.nth(2).click();
  ok(await d.locator('.estrellas[data-nombre=completitud] label.on').count() === 4, 'marca 4 estrellas de completitud');
  ok((await d.locator('[data-suma]').textContent()) === '7', 'la carpeta suma 4 + 3 = 7 en vivo');
  await prol.nth(2).click();
  ok((await d.locator('[data-suma]').textContent()) === '—' && await d.locator('.estrellas[data-nombre=prolijidad] label.on').count() === 0, 'tocar la estrella marcada la desmarca');
  await prol.nth(4).click();
  ok((await d.locator('[data-suma]').textContent()) === '9', '4 + 5 = 9');
  await d.locator('input[name=examen]').fill('8');
  await p.screenshot({ path: '/tmp/estrellas.png' });
  await d.locator('button.btn').click();
  await p.waitForFunction(() => document.querySelector('.planilla summary small')?.textContent.includes('C 9'));
  ok(true, 'guarda y la planilla muestra Carpeta 9');
  const d2 = p.locator('.planilla details').first(); await d2.locator('summary').click();
  ok(await d2.locator('.estrellas[data-nombre=prolijidad] label.on').count() === 5, 'al volver, las estrellas guardadas siguen marcadas');
} catch (e) { res.push([false, 'excepción: ' + e.message.split('\n')[0]]); }
await b.close(); srv.kill();
for (const [c, n] of res) console.log(c ? 'OK   ' : 'FALLA', n);
console.log(`${res.filter((r) => r[0]).length}/${res.length} pruebas OK`); console.log('Errores de pagina:', errores.length ? errores : 'ninguno');
process.exit(res.every((r) => r[0]) && !errores.length ? 0 : 1);
