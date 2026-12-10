// Pestaña Alumnos (admin): corregir, baja/reactivar, eliminar uno y varios, viñetas al dar de alta. Modo demo.
// Uso: npx vite build --mode demo && node pruebas/probar_alumnos.mjs
import { ir } from './ir.mjs';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const srv = spawn('python3', ['-m', 'http.server', '4187', '-d', 'dist-demo'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
const res = []; const errores = []; const ok = (c, n) => res.push([Boolean(c), n]);
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, isMobile: true })).newPage();
p.on('pageerror', (e) => errores.push(e.message));
const nombres = () => p.locator('.alumnos strong').allTextContents();
const fila = (t) => p.locator('.alumnos li', { hasText: t });
try {
  await p.goto('http://localhost:4187/');
  await p.waitForSelector('#f-ingreso'); await p.fill('#usuario', 'docente@demo'); await p.fill('#clave', 'Docente2027'); await p.click('text=Entrar');
  await ir(p, 'materias'); await p.locator('.curso').first().click();
  await p.waitForSelector('#tab-alumnos'); await p.click('#tab-alumnos'); await p.waitForSelector('#alta');
  // alta con viñetas
  await p.click('#alta'); await p.fill('#texto', '• Aguirre, Ulises Exequiel\n1. Benítez, Florencia\n- Cardozo, Luciana Ailen');
  await p.click('#revisar'); await p.waitForSelector('#previa');
  ok(!(await p.textContent('#previa')).includes('•'), 'alta: limpia las viñetas al revisar');
  await p.click('#crear'); await p.waitForSelector('.papelitos');
  await p.click('#listo'); await p.waitForSelector('#alta');
  ok((await nombres()).includes('Aguirre, Ulises Exequiel'), 'alta: queda sin la viñeta');
  // corregir
  await fila('Benítez').locator('[data-editar]').click();
  await p.fill('.panel-alumno:not([hidden]) input[name=nombre]', 'Florencia Belén'); await p.click('.panel-alumno:not([hidden]) >> text=Guardar nombre');
  await p.waitForSelector('.ok-texto');
  ok((await nombres()).includes('Benítez, Florencia Belén'), 'corregir: cambia el nombre');
  // baja y reactivar
  await fila('Cardozo').locator('[data-editar]').click();
  const baja = p.locator('.panel-alumno:not([hidden]) [data-baja]'); await baja.click(); await baja.click();
  await p.waitForSelector('.alumnos li.inactivo');
  ok(await fila('Cardozo').evaluate((li) => li.classList.contains('inactivo')), 'baja: queda dado de baja');
  await fila('Cardozo').locator('[data-editar]').click();
  const re = p.locator('.panel-alumno:not([hidden]) [data-baja]'); await re.click(); await re.click();
  await p.waitForFunction(() => !document.querySelector('.alumnos li.inactivo'));
  ok(true, 'reactivar: vuelve a regular');
  // eliminar uno con actividad: se niega
  await fila('Ficticia').locator('[data-editar]').click();
  const el1 = p.locator('.panel-alumno:not([hidden]) [data-eliminar]'); await el1.click(); await el1.click();
  await p.waitForSelector('#err-alumnos:not([hidden])');
  ok((await p.textContent('#err-alumnos')).includes('dalo de baja'), 'eliminar: con actividad se niega y explica');
  await p.screenshot({ path: '/tmp/alumnos_panel.png', fullPage: true });
  // eliminar varios
  await p.click('#modo-borrar'); await p.waitForSelector('.marca-borrar');
  await fila('Aguirre').locator('.marca-borrar').check(); await fila('Benítez').locator('.marca-borrar').check(); await fila('Ficticia').locator('.marca-borrar').check();
  ok((await p.textContent('#borrar-sel')).includes('Eliminar 3'), 'varios: cuenta los marcados');
  await p.click('#borrar-sel'); await p.click('#borrar-sel');
  await p.waitForSelector('.ok-texto');
  const txt = await p.textContent('.ok-texto');
  ok(txt.includes('2 eliminados') && txt.includes('Ficticia'), 'varios: borra los que puede y avisa cuál no');
  ok(!(await nombres()).some((n) => n.startsWith('Aguirre') || n.startsWith('Benítez')), 'varios: ya no figuran');
  await p.screenshot({ path: '/tmp/alumnos_varios.png', fullPage: true });
  const W = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  ok(W[0] <= W[1] + 1, 'nada se sale del ancho a 360 px');
} catch (e) { res.push([false, 'excepción: ' + e.message.split('\n')[0]]); await p.screenshot({ path: '/tmp/alumnos_error.png', fullPage: true }); }
await b.close(); srv.kill();
for (const [c, n] of res) console.log(c ? 'OK   ' : 'FALLA', n);
console.log(`${res.filter((r) => r[0]).length}/${res.length} pruebas OK`); console.log('Errores de pagina:', errores.length ? errores : 'ninguno');
process.exit(res.every((r) => r[0]) && !errores.length ? 0 : 1);
