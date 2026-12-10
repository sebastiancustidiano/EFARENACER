// Prueba de pantallas con Playwright y Supabase SIMULADO (no toca la base real).
// Uso: npm run build && node pruebas/probar_pantallas.mjs   → debe terminar en "TODO OK" y "Errores de pagina: ninguno".
import { ir } from './ir.mjs';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const BASE = 'http://localhost:4173/';
const CAPTURAS = new URL('./capturas/', import.meta.url).pathname;
mkdirSync(CAPTURAS, { recursive: true });

const servidor = spawn('npx', ['vite', 'preview', '--port', '4173', '--strictPort'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (sub, ver) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, ver, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.firma`;
const verDe = (token) => { try { return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).ver; } catch { return -1; } };
const USUARIOS = {
  '203001@alumnos.profeseba.com.ar': { id: 'a-1', ver: 0, clave: 'Inicial23', app_metadata: { rol: 'alumno', debe_cambiar_clave: true } },
  'sebastiancustidiano@gmail.com': { id: 'd-1', ver: 0, clave: 'ClaveDocente1', app_metadata: {} },
  'otro@docente.ar': { id: 'd-2', ver: 0, clave: 'ClaveDocente2', app_metadata: {} },
};
// Alumnos por curso que "devuelve la base" al docente
const POR_CURSO = { '1': [{ estado: 'regular', alumnos: { id: 1, legajo: '203001', activo: true, perfiles: { nombre: 'Ana', apellido: 'Ficticia' } } }] };
const DATOS = {
  'a-1': {
    perfiles: [{ nombre: 'Ana', apellido: 'Ficticia', rol: 'alumno' }],
    alumnos: [{ legajo: '203001' }],
    inscripciones: [{ estado: 'regular', cursos: { nombre: '4.° año 2027', dictados: [{ materias: { nombre: 'Economía' } }], ciclos_lectivos: { anio: 2027 } } }],
    dictados: [{ cursos: { nombre: '4.° año 2027', anio_curso: 4 }, materias: { nombre: 'Economía' } }],
  },
  'd-1': {
    perfiles: [{ nombre: 'Sebastián', apellido: 'Custidiano', rol: 'docente' }],
    alumnos: [], inscripciones: [],
    dictados: [
      ['4.° año 2027', 'Economía'], ['5.° año 2027', 'Derecho del Trabajador y de la Seguridad Social'],
      ['6.° año 2027', 'Comercialización de Productos Agropecuarios'],
      ['7.° año 2027', 'Economía Agropecuaria Solidaria, Sociocomunitaria y Desarrollo Local'],
    ].map(([c, m], i) => ({ cursos: { id: i + 1, nombre: c }, materias: { nombre: m } })),
    docentes: [{ es_admin: true }],
  },
  'd-2': {
    perfiles: [{ nombre: 'Otra', apellido: 'Docente', rol: 'docente' }],
    dictados: [{ cursos: { id: 1, nombre: '4.° año 2027' }, materias: { nombre: 'Economía' } }],
    docentes: [{ es_admin: false }],
  },
};

const resultados = [];
const erroresPagina = [];
const ok = (cond, nombre) => resultados.push([Boolean(cond), nombre]);

async function nuevaPagina(navegador) {
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => erroresPagina.push(e.message));
  // Los rechazos de Auth (clave incorrecta, sesión revocada) los provocan las pruebas a propósito.
  // Cualquier otra respuesta con error sí cuenta como error de página.
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) erroresPagina.push(m.text()); });
  page.on('response', (r) => {
    const esperado = /\/auth\/v1\/(token|user)/.test(r.url());
    if (r.status() >= 400 && !esperado) erroresPagina.push(`${r.status()} ${r.url()}`);
  });
  let actual = null; // usuario con sesión en este contexto
  const pedidos = [];
  await page.route('**/*.supabase.co/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    pedidos.push(`${req.method()} ${url.pathname}${url.search}`);
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    // Las sesiones "viven" mientras no cambie la versión del usuario (cambio o reinicio de clave las revoca, como Supabase).
    const sesion = (u) => ({
      access_token: jwt(u.id, u.ver), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
      refresh_token: `r-${u.id}-${u.ver}`,
      user: { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: u.app_metadata, user_metadata: {}, created_at: '2026-11-29T00:00:00Z' },
    });
    if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
      const { email, password } = req.postDataJSON();
      const u = USUARIOS[email];
      if (!u || u.clave !== password) return json(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      actual = u; u.email = email;
      return json(200, sesion(actual));
    }
    const token = (req.headers()['authorization'] ?? '').replace('Bearer ', '');
    if (url.pathname === '/auth/v1/token') {
      const rt = req.postDataJSON()?.refresh_token ?? '';
      return actual && rt === `r-${actual.id}-${actual.ver}` ? json(200, sesion(actual)) : json(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' });
    }
    if (url.pathname === '/auth/v1/user') {
      return actual && verDe(token) === actual.ver ? json(200, sesion(actual).user) : json(403, { code: 403, error_code: 'session_not_found', msg: 'Session from session_id claim in JWT does not exist' });
    }
    if (url.pathname === '/auth/v1/logout') { actual = null; return route.fulfill({ status: 204 }); }
    if (url.pathname === '/functions/v1/cambiar-clave') {
      const { clave_nueva } = req.postDataJSON();
      if (!actual) return json(401, { error: 'Sesión vencida: volvé a entrar' });
      if (verDe(token) !== actual.ver) return json(401, { error: 'Sesión vencida: volvé a entrar' });
      actual.app_metadata = { ...actual.app_metadata, debe_cambiar_clave: false };
      actual.clave = clave_nueva;
      actual.ver += 1; // Supabase cierra todas las sesiones al cambiar la clave
      return json(200, { ok: true });
    }
    if (url.pathname === '/functions/v1/admin-usuarios') {
      const cuerpo = req.postDataJSON();
      if (!actual || actual.id !== 'd-1') return json(403, { error: 'Solo el docente administrador puede hacer esto' });
      if (cuerpo.accion === 'alta_alumnos') {
        let n = 1;
        const creados = cuerpo.alumnos.map((a) => ({ ...a, legajo: '2030' + String(++n).padStart(2, '0'), clave: 'abcd' + n + 'xyz' }));
        return json(200, { creados, errores: [] });
      }
      if (cuerpo.accion === 'resetear_clave') {
        const al = USUARIOS[`${cuerpo.legajo}@alumnos.profeseba.com.ar`];
        if (al) { al.clave = 'nueva234'; al.ver += 1; al.app_metadata = { ...al.app_metadata, debe_cambiar_clave: true }; }
        return json(200, { legajo: cuerpo.legajo, clave: 'nueva234' });
      }
    }
    const tabla = url.pathname.replace('/rest/v1/', '');
    if (tabla === 'inscripciones' && actual?.id?.startsWith('d-')) {
      return json(200, POR_CURSO[(url.searchParams.get('curso_id') ?? '').replace('eq.', '')] ?? []);
    }
    if (actual && DATOS[actual.id]?.[tabla]) return json(200, DATOS[actual.id][tabla]);
    return json(200, []);
  });
  return { page, ctx, pedidos };
}

const navegador = await chromium.launch();
try {
  // 1. Portada / ingreso
  let { page, ctx } = await nuevaPagina(navegador);
  await page.goto(BASE);
  await page.waitForSelector('#f-ingreso');
  ok(await page.isVisible('text=Aula virtual'), 'ingreso: muestra la pantalla de ingreso');
  ok(await page.isHidden('#btn-salir'), 'ingreso: sin sesión no se ve "Salir"');
  ok(await page.evaluate(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0)), 'ingreso: logo y emblema cargan');
  await page.screenshot({ path: CAPTURAS + '1_ingreso.png' });

  // 2. Usuario con formato inválido
  await page.fill('#usuario', '123'); await page.fill('#clave', 'x'); await page.click('text=Entrar');
  ok((await page.textContent('#err')).includes('6 números'), 'ingreso: avisa si el legajo no tiene 6 números');

  // 3. Clave incorrecta
  await page.fill('#usuario', '203001'); await page.fill('#clave', 'mal'); await page.click('text=Entrar');
  await page.waitForSelector('#err:not([hidden])');
  ok((await page.textContent('#err')).includes('Usuario o clave incorrectos'), 'ingreso: clave incorrecta da mensaje claro');
  await page.screenshot({ path: CAPTURAS + '2_ingreso_error.png' });

  // 4. Mostrar/ocultar clave
  await page.click('.ojo');
  ok((await page.getAttribute('#clave', 'type')) === 'text', 'ingreso: botón Ver muestra la clave');
  await page.click('.ojo');

  // 5. Primer ingreso del alumno → cambio de clave obligatorio
  await page.fill('#clave', 'Inicial23'); await page.click('text=Entrar');
  await page.waitForSelector('#f-clave');
  ok(await page.isVisible('text=Es tu primer ingreso'), 'alumno: primer ingreso obliga a cambiar la clave');
  ok((await page.locator('#cancelar').count()) === 0, 'alumno: en el primer ingreso no se puede saltear');
  await page.screenshot({ path: CAPTURAS + '3_primer_ingreso.png' });

  const probar = async (n, r, esperado, nombre) => {
    await page.fill('#nueva', n); await page.fill('#repetida', r); await page.click('text=Guardar clave');
    ok((await page.textContent('#err')).includes(esperado), nombre);
  };
  await probar('corta', 'corta', '8 caracteres', 'clave: rechaza menos de 8 caracteres');
  await probar('12345678', '12345678', 'solo números', 'clave: rechaza solo números');
  await probar('ana203001', 'ana203001', 'legajo', 'clave: rechaza si contiene el legajo');
  await probar('Mandarina27', 'Mandarina28', 'no coinciden', 'clave: rechaza si no coinciden');
  await page.screenshot({ path: CAPTURAS + '4_clave_error.png' });
  await page.fill('#nueva', 'Mandarina27'); await page.fill('#repetida', 'Mandarina27'); await page.click('text=Guardar clave');

  // 6. Inicio del alumno
  await page.waitForSelector('text=Hola, Ana');
  ok(await page.isVisible('text=4.° año 2027'), 'alumno: inicio muestra su curso');
  ok(await page.isVisible('text=Economía'), 'alumno: inicio muestra su materia');
  ok(await page.isVisible('#btn-salir'), 'alumno: con sesión se ve "Salir"');
  await page.screenshot({ path: CAPTURAS + '5_inicio_alumno.png' });

  // 7. Cambiar clave voluntario (se puede volver)
  await ir(page, 'datos');
  ok(await page.isVisible('text=203001'), 'alumno: Mis datos muestra su legajo');
  await page.click('text=Cambiar mi clave');
  await page.waitForSelector('#f-clave');
  ok(await page.isVisible('#cancelar'), 'alumno: cambio voluntario tiene "Volver"');
  await page.click('#cancelar');
  await page.waitForSelector('#cambiar');

  // 8. Salir borra la sesión del celular
  await page.click('#btn-salir');
  await page.waitForSelector('#f-ingreso');
  ok((await page.evaluate(() => localStorage.getItem('aula-efa-sesion'))) === null, 'salir: no queda sesión guardada en el celular');
  await ctx.close();

  // 9. Docente
  ({ page, ctx } = await nuevaPagina(navegador));
  await page.goto(BASE);
  await page.waitForSelector('#f-ingreso');
  await page.fill('#usuario', 'SebastianCustidiano@gmail.com '); await page.fill('#clave', 'ClaveDocente1'); await page.click('text=Entrar');
  await page.waitForSelector('text=Hola, Sebastián');
  ok((await page.locator('.lista.materias li').count()) === 4, 'docente: ve sus 4 materias');
  ok(await page.isHidden('text=Es tu primer ingreso'), 'docente: no se le pide cambio de clave');
  await page.screenshot({ path: CAPTURAS + '6_inicio_docente.png', fullPage: true });

  // 10. Recargar mantiene la sesión
  await page.reload();
  await page.waitForSelector('text=Hola, Sebastián');
  ok(true, 'docente: al recargar sigue logueado');

  // 11. Curso: lista de alumnos
  await ir(page, 'materias'); await page.click('.curso >> nth=0');
  await page.waitForSelector('#tab-alumnos');
  ok(await page.waitForSelector('text=Todavía no hay clases cargadas').then(() => true, () => false), 'curso: abre en la pestaña Clases');
  await page.click('#tab-alumnos');
  await page.waitForSelector('text=Alumnos (1)');
  ok(await page.isVisible('text=Ficticia, Ana'), 'curso: muestra los alumnos inscriptos');
  ok(await page.isVisible('#alta'), 'curso: el admin ve "Dar de alta alumnos"');
  await page.screenshot({ path: CAPTURAS + '7_curso.png', fullPage: true });

  // 12. Alta: revisión marca errores y no deja crear
  await page.click('#alta');
  await page.fill('#texto', 'Pérez, Ana María\nGomez Juan\nPérez, Ana María\nRíos\tCarlos');
  await page.click('#revisar');
  ok((await page.locator('.revision li.mal').count()) === 2, 'alta: marca línea sin coma y repetida');
  ok((await page.locator('#crear').count()) === 0, 'alta: con errores no deja crear');
  await page.screenshot({ path: CAPTURAS + '8_alta_errores.png', fullPage: true });

  // 13. Alta corregida (incluye columnas de Excel con tabulador)
  await page.fill('#texto', 'Pérez, Ana María\nGómez, Juan Ignacio\nRíos\tCarlos');
  await page.click('#revisar');
  ok((await page.textContent('#crear')).includes('Crear 3 cuentas'), 'alta: lista corregida habilita crear 3 cuentas');
  await page.click('#crear');
  await page.waitForSelector('text=Cuentas creadas: 3');
  ok((await page.locator('.papelito').count()) === 3, 'alta: genera un papelito por alumno');
  ok(await page.isVisible('text=Ríos, Carlos'), 'alta: toma bien las columnas pegadas de Excel');
  await page.screenshot({ path: CAPTURAS + '9_papelitos.png', fullPage: true });
  await page.click('#listo');
  await page.waitForSelector('text=Alumnos (1)');

  // 14. Reiniciar clave con doble toque (con la alumna conectada en otro celular)
  const otro = await nuevaPagina(navegador);
  await otro.page.goto(BASE); await otro.page.waitForSelector('#f-ingreso');
  await otro.page.fill('#usuario', '203001'); await otro.page.fill('#clave', 'Mandarina27'); await otro.page.click('text=Entrar');
  await otro.page.waitForSelector('text=Hola, Ana');
  await page.locator('.alumnos li', { hasText: 'Legajo 203001' }).locator('[data-editar]').click();
  await page.click('[data-legajo="203001"]');
  ok((await page.textContent('[data-legajo="203001"]')).includes('Seguro'), 'clave nueva: pide confirmar con un segundo toque');
  await page.click('[data-legajo="203001"]');
  await page.waitForSelector('#reseteo .papelito');
  ok((await page.textContent('#reseteo')).includes('nueva234'), 'clave nueva: muestra la clave una vez en un papelito');
  await page.screenshot({ path: CAPTURAS + '10_nueva_clave.png', fullPage: true });
  await page.click('#listo-clave');
  await page.waitForSelector('text=Alumnos (1)');
  ok(true, 'clave nueva: "Listo" vuelve a la lista');
  await otro.page.reload();
  await otro.page.waitForSelector('#f-ingreso');
  ok(true, 'clave nueva: la alumna conectada en otro celular queda afuera');
  await otro.page.fill('#usuario', '203001'); await otro.page.fill('#clave', 'nueva234'); await otro.page.click('text=Entrar');
  await otro.page.waitForSelector('text=Es tu primer ingreso');
  ok(true, 'clave nueva: con la clave reiniciada vuelve a pedir elegir clave');
  await otro.ctx.close();
  await ctx.close();

  // 15. Docente NO admin: ve alumnos pero no da altas
  ({ page, ctx } = await nuevaPagina(navegador));
  await page.goto(BASE);
  await page.waitForSelector('#f-ingreso');
  await page.fill('#usuario', 'otro@docente.ar'); await page.fill('#clave', 'ClaveDocente2'); await page.click('text=Entrar');
  await page.waitForSelector('text=Hola, Otra');
  await ir(page, 'materias'); await page.click('.curso >> nth=0');
  await page.waitForSelector('#tab-alumnos');
  ok(await page.waitForSelector('text=Todavía no hay clases cargadas').then(() => true, () => false), 'curso: abre en la pestaña Clases');
  await page.click('#tab-alumnos');
  await page.waitForSelector('text=Alumnos (1)');
  ok((await page.locator('#alta').count()) === 0 && (await page.locator('[data-legajo]').count()) === 0, 'docente no admin: sin alta ni nueva clave');
  await ctx.close();
} catch (e) {
  ok(false, 'excepción: ' + e.message.split('\n')[0]);
} finally {
  await navegador.close();
  servidor.kill();
}

for (const [b, n] of resultados) console.log(b ? 'OK   ' : 'FALLA', n);
const fallas = resultados.filter(([b]) => !b).length;
console.log(`\n${resultados.length - fallas}/${resultados.length} pruebas OK`);
console.log(fallas ? 'HAY FALLAS' : 'TODO OK');
console.log('Errores de pagina:', erroresPagina.length ? '\n  ' + erroresPagina.join('\n  ') : 'ninguno');
process.exit(fallas || erroresPagina.length ? 1 : 0);
