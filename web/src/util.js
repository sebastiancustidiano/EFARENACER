// Escapa texto que viene de la base antes de meterlo en HTML.
export function h(t) {
  return String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Lista pegada de Excel o escrita a mano: una persona por línea, "Apellido, Nombre"
// (o dos columnas de Excel separadas por tabulador). Devuelve filas con error si algo falta.
export function parsearLista(texto) {
  const limpiar = (t) => t.replace(/\s+/g, ' ').trim();
  const vistos = new Set();
  return texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((linea) => {
    const partes = linea.includes('\t') ? linea.split('\t') : linea.split(',');
    const apellido = limpiar(partes[0] ?? '');
    const nombre = limpiar(partes.slice(1).join(' '));
    let error = null;
    if (!apellido || !nombre) error = 'Falta la coma entre apellido y nombre';
    else if (/\d/.test(apellido + nombre)) error = 'Tiene números';
    const clave = (apellido + '|' + nombre).toLowerCase();
    if (!error && vistos.has(clave)) error = 'Repetido en la lista';
    vistos.add(clave);
    return { linea, apellido, nombre, error };
  });
}
