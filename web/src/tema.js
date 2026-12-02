// Modo claro / oscuro. Se guarda en este celular; si nunca eligió, sigue al celular.
const meta = () => document.querySelector('meta[name="theme-color"]');
function aplicar(t) {
  document.documentElement.dataset.tema = t;
  meta()?.setAttribute('content', t === 'oscuro' ? '#121413' : '#03390a');
  const b = document.getElementById('btn-tema');
  if (b) {
    b.textContent = t === 'oscuro' ? '☀️' : '🌙';
    b.setAttribute('aria-label', t === 'oscuro' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro');
  }
}
export function prepararTema() {
  let elegido = null;
  try { elegido = localStorage.getItem('aula-tema'); } catch { /* sin almacenamiento */ }
  const sistema = matchMedia('(prefers-color-scheme: dark)');
  aplicar(elegido || (sistema.matches ? 'oscuro' : 'claro'));
  sistema.addEventListener?.('change', (e) => {
    let fijo = null; try { fijo = localStorage.getItem('aula-tema'); } catch { /* */ }
    if (!fijo) aplicar(e.matches ? 'oscuro' : 'claro');
  });
  document.getElementById('btn-tema')?.addEventListener('click', () => {
    const t = document.documentElement.dataset.tema === 'oscuro' ? 'claro' : 'oscuro';
    try { localStorage.setItem('aula-tema', t); } catch { /* */ }
    aplicar(t);
  });
}
