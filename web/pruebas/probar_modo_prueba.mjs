// 013: encuentro de examen destacado, modo prueba, eliminar clase, resetear consultas, eliminar alumno con actividad. Modo demo.
// Uso: npx vite build --mode demo && node pruebas/probar_modo_prueba.mjs
import { ir } from './ir.mjs';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const srv = spawn('python3', ['-m', 'http.server', '4186', '-d', 'dist-demo'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
const res = []; const errores = []; const ok = (c, n) => res.push([Boolean(c), n]);
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2 });
const p = await ctx.newPage();
p.on('pageerror', (e) => errores.push(e.message + ' @ ' + (e.stack||'').split('\n').slice(0,3).join(' ')));
const anchoOk = () => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
try {
  await p.goto('http://localhost:4186/');
  await p.waitForSelector('#f-ingreso'); await p.fill('#usuario', 'docente@demo'); await p.fill('#clave', 'Docente2027'); await p.click('text=Entrar');
  await ir(p, 'calendario');
  await p.waitForSelector('#calendario .encuentros li');
  ok(await p.locator('#calendario li.examen').count() === 1, 'calendario: el encuentro de examen se ve destacado');
  await p.locator('#calendario [data-examen]').first().click();
  await p.waitForFunction(() => document.querySelectorAll('#calendario li.examen').length === 2);
  ok(true, 'calendario: tocar "Examen" marca otro encuentro');
  await p.locator('#calendario li.examen [data-examen]').first().click();
  await p.waitForFunction(() => document.querySelectorAll('#calendario li.examen').length === 1);
  ok(true, 'calendario: "Quitar examen" lo desmarca');
  ok(await anchoOk(), 'calendario con botón Examen entra en 360 px');
  await ir(p, 'prueba'); await p.waitForSelector('#modo-prueba #cambiar-modo');
  ok((await p.textContent('#modo-prueba')).includes('apagado'), 'modo prueba: se ve apagado');
  await p.click('#cambiar-modo');
  ok((await p.textContent('#cambiar-modo')).includes('¿Seguro?'), 'prenderlo pide confirmación');
  await p.click('#cambiar-modo'); await p.waitForFunction(() => document.querySelector('#modo-prueba')?.textContent.includes('PRENDIDO'));
  ok(true, 'modo prueba: se prende con dos toques');
  await p.click('#cambiar-modo'); await p.waitForFunction(() => document.querySelector('#modo-prueba')?.textContent.includes('apagado'));
  ok(true, 'modo prueba: se apaga con un toque');
  await p.click('#cambiar-modo'); await p.click('#cambiar-modo'); await p.waitForFunction(() => document.querySelector('#modo-prueba')?.textContent.includes('PRENDIDO'));

  // Eliminar una clase
  await ir(p, 'materias'); await p.locator('.curso').first().click(); await p.waitForSelector('#tab-clases');
  await p.waitForSelector('.lista .curso');
  const antes = await p.locator('.lista .curso').count();
  const titulo = await p.locator('.lista .curso strong').first().textContent();
  await p.locator('.lista .curso').first().click(); await p.waitForSelector('#eliminar-clase');
  await p.click('#eliminar-clase'); ok((await p.textContent('#eliminar-clase')).includes('¿Seguro?'), 'eliminar clase pide confirmación');
  await p.click('#eliminar-clase'); await p.waitForSelector('#tab-clases');
  await p.waitForFunction((n) => document.querySelectorAll('.lista .curso').length === n - 1, antes);
  ok(!(await p.textContent('.tarjeta')).includes(titulo), 'la clase eliminada ya no está en la lista');

  // Resetear consultas
  await p.click('#tab-consultas'); await p.waitForSelector('#resetear-consultas');
  await p.click('#resetear-consultas'); ok((await p.textContent('#resetear-consultas')).includes('¿Seguro?'), 'resetear consultas pide confirmación');
  await p.click('#resetear-consultas'); await p.waitForSelector('#consultas .vacio');
  ok(true, 'resetear consultas deja el curso sin consultas');
  ok(await anchoOk(), 'pestaña consultas entra en 360 px');

  // Eliminar alumno con actividad (modo prueba prendido)
  await p.click('#tab-alumnos'); await p.waitForSelector('#modo-borrar');
  await p.click('#modo-borrar'); await p.waitForSelector('.marca-borrar');
  const n0 = await p.locator('.marca-borrar').count();
  await p.locator('.marca-borrar').first().check(); await p.click('#borrar-sel'); await p.click('#borrar-sel');
  await p.waitForFunction((n) => document.querySelectorAll('.lista li [data-editar], .marca-borrar').length < n || document.body.textContent.includes('Se eliminó'), n0, { timeout: 5000 });
  ok(!(await p.textContent('.tarjeta')).includes('No se eliminaron'), 'en modo prueba se elimina un alumno con actividad');
  await p.screenshot({ path: '/tmp/modo_prueba.png', fullPage: true });

  // Alumna: ve el examen destacado
  const p2 = await ctx.newPage(); p2.on('pageerror', (e) => errores.push(e.message));
  await p2.goto('http://localhost:4186/');
  await p2.evaluate(() => localStorage.clear()); await p2.reload();
  await p2.waitForSelector('#f-ingreso'); await p2.fill('#usuario', '202801'); await p2.fill('#clave', 'Mandioca28'); await p2.click('text=Entrar');
  await ir(p2, 'encuentros'); await p2.waitForSelector('#proximo .proximo', { timeout: 5000 }).catch(() => {});
  ok(await p2.isVisible('#proximo .proximo'), 'alumna: ve el próximo encuentro');
} catch (e) { ok(false, 'excepción: ' + e.message.split('\n')[0]); }
for (const [c, n] of res) console.log((c ? 'OK    ' : 'FALLA ') + n);
console.log(`${res.filter((x) => x[0]).length}/${res.length} pruebas OK`); console.log(res.every((x) => x[0]) ? 'TODO OK' : 'HAY FALLAS');
console.log('Errores de pagina: ' + (errores.length ? errores.join(' | ') : 'ninguno'));
await b.close(); srv.kill();
