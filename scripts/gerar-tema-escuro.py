"""Gera src/app/dark.css a partir das cores fixas do painel e da página pública.

Cada declaração de cor vira uma regra em html[data-theme="dark"], com a cor
"invertida" em luminosidade (mantém o tom): fundo claro vira escuro, texto
escuro vira claro. Rode de novo depois de mudar cores nesses arquivos:
    python scripts/gerar-tema-escuro.py
"""
import colorsys
import re
from pathlib import Path

APP = Path(__file__).resolve().parent.parent / 'src' / 'app'
SOURCES = ['globals.css', 'theme.css', 'operations.css', 'health.css', 'panel.css']
PROPS = re.compile(r'^(color|background|background-color|border(-top|-right|-bottom|-left)?(-color)?|outline(-color)?|box-shadow|fill|stroke|caret-color|accent-color|text-decoration-color)$')
HEX = re.compile(r'#([0-9a-fA-F]{3,8})\b')
RGBA = re.compile(r'rgba?\(([^)]*)\)')
# Cores escritas por nome viram código antes da conversão.
NAMED = {'white': '#ffffff', 'black': '#000000'}
NAMED_RE = re.compile(r'(?<![-\w])(white|black)(?![-\w])', re.I)
PREFIX = 'html[data-theme="dark"]'

VARS = """html[data-theme="dark"]{color-scheme:dark;--ink:#efebe4;--muted:#a49d93;--line:#34312c;--paper:#141311;--green:#efebe4;--soft:#1f1d1a;--accent:#2a2723;--danger:#e0857b}"""


def invert(r, g, b, text=False):
    h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    # Luminosidade invertida, sem chegar ao preto/branco puros; cores vivas perdem um pouco de saturação.
    l2 = 0.08 + (1 - l) * 0.86
    if text and l < 0.85:
        l2 = max(l2, 0.74)  # texto escuro vira texto claro bem legível (texto branco de botão escuro segue invertido)
    s2 = s * (0.75 if s > 0.4 else 1)
    r2, g2, b2 = colorsys.hls_to_rgb(h, l2, s2)
    return round(r2 * 255), round(g2 * 255), round(b2 * 255)


def map_hex(m, text=False):
    v = m.group(1)
    if len(v) in (3, 4):
        v = ''.join(c * 2 for c in v)
    r, g, b = (int(v[i:i + 2], 16) for i in (0, 2, 4))
    alpha = v[6:8] if len(v) == 8 else ''
    # Véus e sombras escuros semitransparentes (fundo de janela, por exemplo) continuam escuros.
    if alpha and max(r, g, b) < 90:
        return m.group(0)
    r2, g2, b2 = invert(r, g, b, text)
    return f'#{r2:02x}{g2:02x}{b2:02x}{alpha}'


def map_rgba(m, text=False):
    parts = [p.strip() for p in m.group(1).replace('/', ',').split(',')]
    try:
        r, g, b = (float(x) for x in parts[:3])
    except ValueError:
        return m.group(0)
    if len(parts) > 3 and max(r, g, b) < 90:
        return m.group(0)
    r2, g2, b2 = invert(r, g, b, text)
    rest = f',{parts[3]}' if len(parts) > 3 else ''
    return f'rgba({r2},{g2},{b2}{rest})'


def convert(value, prop):
    value = NAMED_RE.sub(lambda m: NAMED[m.group(1).lower()], value)
    if prop == 'box-shadow':
        # Sombra no escuro: sempre preta, um pouco mais forte.
        return RGBA.sub(lambda m: 'rgba(0,0,0,.45)', HEX.sub('#0009', value))
    text = prop in ('color', 'fill', 'caret-color')
    return RGBA.sub(lambda m: map_rgba(m, text), HEX.sub(lambda m: map_hex(m, text), value))


def scope(selectors):
    out = []
    for sel in selectors.split(','):
        sel = sel.strip()
        if not sel:
            continue
        if sel.startswith(':root') or sel in ('html',):
            continue
        if sel.startswith('body'):
            out.append(f'{PREFIX} {sel}')
        else:
            out.append(f'{PREFIX} {sel}')
    return ','.join(out)


def walk(css):
    """Devolve (contexto, seletores, corpo) para cada regra, com @media guardado no contexto."""
    i, n = 0, len(css)
    stack = []
    start = 0
    while i < n:
        c = css[i]
        if css.startswith('/*', i):
            j = css.find('*/', i + 2)
            i = n if j < 0 else j + 2
            start = i
            continue
        if c == '{':
            head = css[start:i].strip()
            if head.startswith('@media') or head.startswith('@supports'):
                stack.append(head)
                i += 1
                start = i
                continue
            if head.startswith('@'):
                # @keyframes, @font-face etc.: pula o bloco inteiro.
                depth, j = 1, i + 1
                while j < n and depth:
                    depth += {'{': 1, '}': -1}.get(css[j], 0)
                    j += 1
                i = start = j
                continue
            j = css.find('}', i)
            yield list(stack), head, css[i + 1:j]
            i = start = j + 1
            continue
        if c == '}':
            if stack:
                stack.pop()
            i += 1
            start = i
            continue
        i += 1


def main():
    rules = [VARS]
    for name in SOURCES:
        css = (APP / name).read_text(encoding='utf-8')
        for context, selectors, body in walk(css):
            decls = []
            for decl in body.split(';'):
                if ':' not in decl:
                    continue
                prop, value = decl.split(':', 1)
                prop = prop.strip().lower()
                if not PROPS.match(prop) or not (HEX.search(value) or RGBA.search(value) or NAMED_RE.search(value)):
                    continue
                decls.append(f'{prop}:{convert(value.strip(), prop)}')
            sel = scope(selectors)
            if not decls or not sel:
                continue
            rule = f'{sel}{{{";".join(decls)}}}'
            for media in reversed(context):
                rule = f'{media}{{{rule}}}'
            rules.append(rule)
    header = '/* Gerado por scripts/gerar-tema-escuro.py. Não edite à mão: ajuste as cores na origem e rode o script. */\n'
    # A página inicial tem o próprio tema escuro (home.css); estas regras não valem lá.
    (APP / 'dark.css').write_text(header + '\n'.join(rules) + '\n', encoding='utf-8')
    print(len(rules), 'regras')


main()
