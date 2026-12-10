// Ancho con notas publicadas (la tabla de Mi progreso no debe ensanchar la pantalla). Modo demo.
// Uso: npx vite build --mode demo && node pruebas/probar_ancho_notas.mjs
import { ir } from './ir.mjs';
import { chromium } from 'playwright'; import { spawn } from 'node:child_process';
const srv = spawn('python3', ['-m', 'http.server', '4195', '-d', 'dist-demo'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));
const b = await chromium.launch(); let bien = true;
for (const W of [360, 390, 412]) {
const p = await (await b.newContext({ viewport: { width: W, height: 800 }, deviceScaleFactor: 2 })).newPage();
const entrar = async (u, c) => { await p.waitForSelector('#f-ingreso'); await p.fill('#usuario', u); await p.fill('#clave', c); await p.click('text=Entrar'); };
await p.goto('http://localhost:4195/');
await entrar('203001', 'Inicial23'); await p.waitForSelector('#f-clave'); await p.fill('#nueva', 'Mandarina27'); await p.fill('#repetida', 'Mandarina27'); await p.click('text=Guardar clave');
await ir(p, 'clases'); await p.waitForSelector('#mis-clases .cuatri'); await p.waitForTimeout(1200); await p.click('#btn-salir');
await entrar('docente@demo', 'Docente2027'); await ir(p, 'materias'); await p.click('.curso >> nth=0');
await p.click('#tab-notas'); await p.waitForSelector('.planilla summary'); await p.click('.planilla summary');
await p.fill('.editor-nota >> nth=0 >> [name=carpeta]', '9'); await p.fill('.editor-nota >> nth=0 >> [name=examen]', '8'); await p.click('.editor-nota >> nth=0 >> button.btn');
await p.waitForTimeout(800); await p.click('#publicar'); await p.waitForSelector('text=✓ Publicado'); await p.click('#btn-salir');
await entrar('203001', 'Mandarina27'); await ir(p, 'notas'); await p.waitForSelector('.mis-notas'); await p.waitForTimeout(500);
const r = await p.evaluate(() => { const t = document.querySelector('.mis-notas'), c = document.querySelector('.tabla-notas'); window.__tc = [t.scrollWidth, c.clientWidth]; const W = window.innerWidth; const malos = [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > W + 1).map((e) => e.tagName + '.' + e.className).slice(0, 6); return { sw: document.documentElement.scrollWidth, W, tabla: window.__tc, malos: malos.length }; });
const okW = r.sw <= W && r.tabla[0] <= r.tabla[1]; bien &&= okW; console.log((okW ? 'OK    ' : 'FALLA ') + `[${W}] Mi progreso con notas publicadas: ancho ${r.sw}, tabla ${r.tabla[0]}/${r.tabla[1]}`);
await p.context().close();
}
console.log(bien ? 'TODO OK' : 'HAY FALLAS');
await b.close(); srv.kill();
