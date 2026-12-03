"""Genera web/src/oscuro.css a partir de web/src/estilos.css.
Cada regla con colores se repite bajo html[data-tema="oscuro"] con los colores pasados a modo oscuro:
fondos claros -> oscuros, textos oscuros -> claros, colores de acento se mantienen (más claros si son texto).
Uso (desde la raíz del repo): python3 herramientas/tema_oscuro.py
Volver a correrlo cada vez que se cambie estilos.css."""
import colorsys, re, pathlib

RAIZ = pathlib.Path(__file__).resolve().parent.parent / 'web' / 'src'
PRE = 'html[data-tema="oscuro"]'
COLOR = re.compile(r'#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\([^)]*\)|\bwhite\b|\bblack\b')
PROPS_FONDO = ('background', 'background-color', 'border', 'border-color', 'border-top', 'border-bottom', 'border-left',
               'border-right', 'border-left-color', 'border-top-color', 'border-bottom-color', 'outline', 'box-shadow', 'fill', 'stroke')

def a_rgb(c):
    c = c.strip().lower()
    if c == 'white': return (255, 255, 255, None)
    if c == 'black': return (0, 0, 0, None)
    if c.startswith('#'):
        x = c[1:]
        if len(x) == 3: x = ''.join(ch * 2 for ch in x)
        return (int(x[0:2], 16), int(x[2:4], 16), int(x[4:6], 16), None)
    n = [v.strip() for v in c[c.index('(') + 1:-1].split(',')]
    return (int(float(n[0])), int(float(n[1])), int(float(n[2])), n[3] if len(n) > 3 else None)

def a_texto(r, g, b, a):
    if a is None: return '#%02x%02x%02x' % (r, g, b)
    return f'rgba({r},{g},{b},{a})'

def transformar(c, es_texto, texto_invertido):
    r, g, b, a = a_rgb(c)
    h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    if a is not None and (r, g, b) == (0, 0, 0):
        return c  # sombras: quedan igual
    acento = s > 0.45 and 0.22 < l < 0.75
    if acento:
        if es_texto and l < 0.55: l = min(0.72, l + 0.22)  # texto de color: más claro para que se lea
        elif not es_texto: return c                         # fondos/bordes de acento: igual
    elif es_texto and (r, g, b) == (255, 255, 255) and not texto_invertido:
        return c  # letra blanca sobre un color fuerte: sigue blanca
    else:
        l = 0.11 + (1 - l) * 0.82 if l >= 0.5 else 1 - l * 0.85
        s = min(s, 0.35)
    r2, g2, b2 = (round(v * 255) for v in colorsys.hls_to_rgb(h, l, s))
    return a_texto(r2, g2, b2, a)

def fondo_oscuro_neutro(decls):
    for p, v in decls:
        if p in ('background', 'background-color'):
            if 'var(--tinta)' in v or 'var(--texto)' in v: return True
            for c in COLOR.findall(v):
                r, g, b, _ = a_rgb(c)
                h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
                if l < 0.3 and s < 0.35: return True
    return False

def decls_de(cuerpo):
    out = []
    for d in re.split(r';(?![^(]*\))', cuerpo):
        if ':' in d:
            p, v = d.split(':', 1)
            out.append((p.strip().lower(), v.strip()))
    return out

def procesar(css):
    out, i = [], 0
    while i < len(css):
        j = css.find('{', i)
        if j < 0: break
        sel = css[i:j].strip()
        # buscar cierre equilibrado
        prof, k = 1, j + 1
        while prof:
            if css[k] == '{': prof += 1
            elif css[k] == '}': prof -= 1
            k += 1
        cuerpo = css[j + 1:k - 1]
        i = k
        sel = re.sub(r'/\*.*?\*/', '', sel, flags=re.S).strip()
        if sel.startswith('@keyframes') or sel.startswith('@font-face') or sel.startswith(':root'): continue
        if sel.startswith('@media print'): continue  # al imprimir, siempre claro
        if sel.startswith('@media') or sel.startswith('@supports'):
            dentro = procesar(cuerpo)
            if dentro: out.append(f'{sel} {{\n{dentro}\n}}')
            continue
        cuerpo = re.sub(r'/\*.*?\*/', '', cuerpo, flags=re.S)
        decls = decls_de(cuerpo)
        inv = fondo_oscuro_neutro(decls)
        nuevas = []
        for p, v in decls:
            es_texto = p in ('color', '-webkit-text-fill-color', 'caret-color')
            if not (es_texto or p in PROPS_FONDO or p.startswith('border')): continue
            if 'var(--tinta)' in v and p in ('background', 'background-color') and not es_texto:
                pass
            v2 = COLOR.sub(lambda m: transformar(m.group(0), es_texto, inv), v)
            if es_texto and inv and 'var(--' not in v and v2 == v:
                v2 = COLOR.sub(lambda m: transformar(m.group(0), True, True), v)
            if v2 != v or es_texto:  # el color de letra se repite siempre, para que gane sobre otras reglas oscuras
                nuevas.append(f'{p}: {v2}')
        if inv and not any(p == 'color' for p, _ in decls):
            nuevas.append('color: #1b1d1c')
        if nuevas:
            sels = ', '.join(
                (PRE + s.strip()[4:]) if s.strip().startswith('html') else
                (f'{PRE} {s.strip()}') for s in sel.split(',') if s.strip())
            out.append(f'{sels} {{ {"; ".join(nuevas)}; }}')
    return '\n'.join(out)

# Ajustes a mano que van al final (ganan sobre lo generado)
EXTRA = f'''{PRE} .pie {{ background: linear-gradient(180deg, rgba(31,66,27,0) 0%, rgba(31,66,27,.5) 45%, #1f421b 92%), url(/fotos/atardecer.webp) center 60% / cover no-repeat; opacity: 1; }}
{PRE} .marca strong, {PRE} .marca small {{ color: #e9f0e2; }}
{PRE} .marca strong span {{ color: #8fd19b; }}
{PRE} .bienv {{ background: #24401d; }}
@media (max-width: 819px) {{ {PRE} .bienv-fondo::after {{ background: linear-gradient(180deg, rgba(20,24,18,.9) 0%, rgba(20,24,18,.75) 62%, rgba(20,24,18,.25) 90%); }} }}
{PRE} .bienv-fondo::after {{ background: linear-gradient(180deg, rgba(20,24,18,.86) 0%, rgba(20,24,18,.6) 50%, rgba(20,24,18,.1) 82%); }}
{PRE} .bienv-titulo, {PRE} .bienv-lema, {PRE} .bienv-sub, {PRE} .bienv-sub b {{ color: #f2f5ec; text-shadow: 0 2px 6px rgba(0,0,0,.5); }}
{PRE} .accesos2 button {{ background: #20251d; border-color: #33402b; }}
{PRE} .accesos2 strong {{ color: #e9f0e2; }}
@media (min-width: 820px) {{ {PRE} .bienv-fondo::after {{ background: linear-gradient(90deg, rgba(20,24,18,.9) 0%, rgba(20,24,18,.65) 36%, rgba(20,24,18,0) 64%); }}
  {PRE} .bienv-fotos span {{ border-color: #20251d; }} }}
{PRE} .hero, {PRE} .hero h1, {PRE} .hero .titulo, {PRE} .hero p b, {PRE} .curso.materia-card, {PRE} .materia-card strong {{ color: #fff; }}
{PRE} .hero p {{ color: #eef3e6; }}
{PRE} .materia-card span {{ color: #dfe8d6; }}
{PRE} .materia-card .entrar {{ background: #f7f3e8; color: #2b4a23; }}
{PRE} .barra {{ background: #20251d; }}
{PRE} .wa-chat {{ background: #0b141a radial-gradient(#1a252c 1px, transparent 1px) 0 0 / 18px 18px; }}
'''
css = (RAIZ / 'estilos.css').read_text()
cab = f'''/* GENERADO por herramientas/tema_oscuro.py a partir de estilos.css. No editar a mano: volver a generar. */
{PRE} {{ color-scheme: dark;
  --tinta: #ebe8e5; --texto: #e6e4e2; --gris: #aeaba8; --rojo: #f0a04b; --verde: #8fd19b; --verde-2: #4cc23a;
  --verde-claro: #1c2e1f; --teal: #3fb7ab; --azul: #86aef0; --celeste: #5aa9ea; --sol: #f07a55; --error: #ff8a80;
  --crema: #191d17; --crema-2: #262f20; --monte: #24401d; }}
{PRE} input, {PRE} select, {PRE} textarea {{ color: var(--texto); }}
{PRE} .pie {{ opacity: .8; }}
{PRE} {{ background: #191d17; }}
{PRE} .escudo, {PRE} .logo {{ filter: drop-shadow(0 0 6px rgba(255,255,255,.25)); }}
'''
(RAIZ / 'oscuro.css').write_text(cab + procesar(css) + '\n' + EXTRA)
print('oscuro.css generado')
