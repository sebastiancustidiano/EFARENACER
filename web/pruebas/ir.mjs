// Abre una pantalla desde las tarjetas del inicio (vuelve al inicio con el logo si hace falta).
export async function ir(p, pantalla) {
  await p.waitForSelector('.accesos2, .tarjeta', { state: 'attached' });
  if (await p.isVisible(`[data-vista="${pantalla}"] > h1`)) return;
  if (!(await p.isVisible('.accesos2'))) {
    if (await p.locator('#f-ingreso, .espera:visible').count()) await p.waitForSelector('.accesos2', { timeout: 3000 }).catch(() => {});
    if (!(await p.isVisible('.accesos2'))) await p.click('#btn-inicio');
  }
  await p.click(`.accesos2 [data-abrir="${pantalla}"]`);
  await p.waitForSelector(`[data-vista="${pantalla}"] > h1`);
}
