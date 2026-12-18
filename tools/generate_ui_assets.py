"""Generate HamComms UI style guide reference images (SVG) and icon files."""
import math
import os
from xml.sax.saxutils import escape

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'Docs', 'ui-assets')
os.makedirs(f'{OUT}/icons', exist_ok=True)
os.makedirs(f'{OUT}/reference', exist_ok=True)

D = dict(mode='dark', bg='#0B0B0C', panel='#141416', lcd='#1C1407', screen='#120D05', track='#1A1309',
         line='#3A3122', line2='#2E2A22', acc='#FFB000', accT='#FFB000', fill='#FFB000', onAcc='#140E00',
         lab='#C99A3A', txt='#F2E6CF', soft='#CDBF9F', ok='#4FD1E8', alert='#FF6B5B', off='#3A3122',
         key='#1E1E21', keyE='#050505', keyB='#34343A', knobA='#26262B', knobB='#141416', bezel='#1A1A1D',
         phone='#2A2A2E', glow=True,
         ramp=[(28, 20, 7), (92, 58, 0), (184, 126, 0), (255, 176, 0), (255, 231, 168)])
L = dict(mode='light', bg='#F3EFE6', panel='#FFFFFF', lcd='#FFF1CF', screen='#FFF8E8', track='#F6EBD3',
         line='#D6C8A8', line2='#E4DAC4', acc='#FFB000', accT='#8A5200', fill='#C47A00', onAcc='#140E00',
         lab='#6B4E12', txt='#1C1407', soft='#4A3A1C', ok='#00718A', alert='#B3261E', off='#EADDBF',
         key='#FBF8F1', keyE='#BDB09A', keyB='#CFC3AA', knobA='#E6DFD0', knobB='#CFC5B0', bezel='#E2DACB',
         phone='#3A332A', glow=False,
         ramp=[(255, 248, 232), (246, 214, 140), (226, 160, 40), (168, 100, 0), (92, 52, 0)])

ICONS = [
    ('handy-talkie', 'Handy talkie', '<rect x="7" y="8" width="10" height="14" rx="2"/><path d="M9.5 8V2.5"/><path d="M14.5 8V6"/><rect x="9.5" y="10.5" width="5" height="3.5" rx=".5"/><path d="M10 17h4M10 19.5h4"/>'),
    ('mobile-rig', 'Mobile rig', '<rect x="2" y="8" width="20" height="9" rx="1.5"/><rect x="4.5" y="10.5" width="8" height="4" rx=".5"/><circle cx="17.5" cy="12.5" r="2.2"/><path d="M5 17v2.5M19 17v2.5"/>'),
    ('base-station-rig', 'Base station rig', '<rect x="2" y="5" width="20" height="14" rx="1.5"/><rect x="4.5" y="7.5" width="9" height="4" rx=".5"/><circle cx="16.8" cy="13" r="3.4"/><circle cx="6.5" cy="15.5" r="1.2"/><circle cx="10.5" cy="15.5" r="1.2"/><path d="M5 19v1.5M19 19v1.5"/>'),
    ('vertical-antenna', 'Vertical antenna', '<path d="M12 2.5V17"/><rect x="10.5" y="8" width="3" height="4" rx=".5"/><path d="M12 17l-6.5 4.5M12 17l6.5 4.5M12 17v4.5"/>'),
    ('yagi-antenna', 'Yagi antenna', '<path d="M2.5 12h19"/><path d="M5.5 5.5v13M10.5 7v10M15 8v8M19.5 9.5v5"/>'),
    ('mast-tripod', 'Mast / tripod', '<path d="M12 4v10"/><path d="M8.5 4h7"/><path d="M12 14l-6 7.5M12 14l6 7.5M12 14v7.5"/>'),
    ('coax', 'Coax / feedline', '<circle cx="11" cy="11" r="7.5"/><circle cx="11" cy="11" r="3.5"/><path d="M16.5 16.5l3 3"/><path d="M18.5 21.5l3-3"/>'),
    ('power-supply', 'Power supply', '<rect x="2.5" y="6" width="19" height="12" rx="1.5"/><rect x="5" y="8.5" width="7" height="4.5" rx=".5"/><circle cx="15" cy="14.5" r="1.3"/><circle cx="19" cy="14.5" r="1.3"/><path d="M15 9.5h4"/>'),
    ('battery', 'Battery', '<rect x="3" y="7" width="18" height="13" rx="1.5"/><path d="M6.5 7V4.5h3V7M14.5 7V4.5h3V7"/><path d="M6.5 13.5h4M8.5 11.5v4M13.5 13.5h4"/>'),
    ('solar-panel', 'Solar panel', '<path d="M5 3.5h15.5l-2.5 11H2.5z"/><path d="M3.8 9h15.6M10.2 3.5l-2.4 11M15.3 3.5l-2.4 11"/><path d="M10.5 14.5v5.5M7 20h7"/>'),
    ('generator', 'Generator', '<path d="M3 18V7h18v11"/><path d="M2 18h20"/><circle cx="9" cy="12.5" r="3"/><rect x="14.5" y="10.5" width="4" height="4" rx=".5"/><path d="M6 7V4.5h12V7"/><path d="M5 18v2M19 18v2"/>'),
    ('laptop', 'Laptop', '<rect x="4.5" y="4.5" width="15" height="10.5" rx="1"/><path d="M2 19.5h20l-2-4.5H4z"/>'),
    ('headset', 'Headset', '<path d="M4.5 14v-2a7.5 7.5 0 0 1 15 0v2"/><rect x="3" y="13" width="4" height="6.5" rx="1.5"/><rect x="17" y="13" width="4" height="6.5" rx="1.5"/><path d="M7 18.5c.5 2 2.5 3 5 3h1"/>'),
    ('canopy', 'Pop-up canopy', '<path d="M2 9.5L12 4l10 5.5z"/><path d="M2.5 9.5v2h19v-2"/><path d="M4 11.5v10M20 11.5v10"/>'),
    ('portable-table', 'Portable table', '<rect x="2" y="7.5" width="20" height="3" rx=".5"/><path d="M6 10.5l12 10M18 10.5L6 20.5"/>'),
    ('folding-chair', 'Folding chair', '<path d="M8 3v9M16 3v9M8 6.5h8"/><path d="M5.5 12h13"/><path d="M7 12l10 9.5M17 12L7 21.5"/>'),
    ('gmrs-repeater', 'GMRS repeater', '<rect x="4" y="12" width="16" height="9" rx="1.5"/><path d="M12 12V3"/><path d="M8.5 4.5a5 5 0 0 0 0 5M15.5 4.5a5 5 0 0 1 0 5"/><circle cx="8" cy="16.5" r="1.2"/><circle cx="12" cy="16.5" r="1.2"/><path d="M15 16.5h2"/>'),
    ('first-aid-kit', 'First aid kit', '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4.5h6V7"/><path d="M12 10.5v6M9 13.5h6"/>'),
]
ICON = {slug: body for slug, _, body in ICONS}

STATIONS = [
    ('01', 'Start / Finish', 'START', 5, 23, 2, 2),
    ('02', 'Cold Creek', 'COLD CK', 5.75, 10.5, 2, 2),
    ('03', 'Saddle Gap', 'SADDLE', 6.5, 13, 1, 2),
    ('04', 'Lookout Tower', 'LOOKOUT', 7.5, 16, 0, 3),
    ('05', 'Pine Flat', 'PINE FLAT', 9, 19.5, 2, 3),
    ('06', 'Net Control', 'NET CTL', 4.5, 23.5, 1, 1),
]

STYLE = """<style>
.d{font-family:'Chakra Petch','Arial Narrow',Arial,sans-serif;font-weight:700}
.s{font-family:'Chakra Petch','Arial Narrow',Arial,sans-serif;font-weight:600;letter-spacing:.12em}
.m{font-family:'Share Tech Mono',Consolas,'Courier New',monospace}
.b{font-family:'IBM Plex Sans','Segoe UI',Arial,sans-serif}
</style>"""
DEFS = """<defs>
<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="0" stdDeviation="3" flood-color="#FFB000" flood-opacity=".55"/></filter>
<filter id="shadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="4" stdDeviation="5" flood-color="#000" flood-opacity=".45"/></filter>
</defs>"""


def svg(w, h, body, bg, title):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img">'
            f'<title>{escape(title)}</title>{STYLE}{DEFS}<rect width="{w}" height="{h}" fill="{bg}"/>{body}</svg>')


def save(name, content):
    with open(f'{OUT}/reference/{name}', 'w') as f:
        f.write(content)


def rect(x, y, w, h, fill='none', stroke=None, rx=0, sw=1, dash=None, extra=''):
    s = f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ''
    d = f' stroke-dasharray="{dash}"' if dash else ''
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}"{s}{d}{extra}/>'


def text(x, y, s, cls, size, fill, anchor='start', extra=''):
    return f'<text x="{x}" y="{y}" class="{cls}" font-size="{size}" fill="{fill}" text-anchor="{anchor}"{extra}>{escape(s)}</text>'


def glow(t):
    return ' filter="url(#glow)"' if t['glow'] else ''


def label(x, y, s, t, size=11):
    return text(x, y, s.upper(), 's', size, t['lab'])


def ramp(t, v):
    stops = t['ramp']
    x = max(0, min(1, v)) * (len(stops) - 1)
    i = min(len(stops) - 2, int(x))
    f = x - i
    a, b = stops[i], stops[i + 1]
    return 'rgb(' + ','.join(str(round(a[k] + (b[k] - a[k]) * f)) for k in range(3)) + ')'


def icon(slug, x, y, size, color, t=None):
    s = size / 24
    g = ' filter="url(#glow)"' if t and t['glow'] else ''
    return (f'<g transform="translate({x} {y}) scale({s})" fill="none" stroke="{color}" stroke-width="1.75" '
            f'stroke-linecap="round" stroke-linejoin="round"{g}>{ICON[slug]}</g>')


def key(x, y, w, h, t, content=''):
    return (rect(x, y + 2, w, h, t['keyE'], rx=4) + rect(x, y, w, h - 1, t['key'], t['keyB'], rx=4) + content)


def knob(cx, cy, size, t, value, n=20):
    r = size / 2
    out = []
    major = 5 if n % 5 == 0 else (4 if n % 4 == 0 else 1)
    for i in range(n):
        ln = size * (0.065 if i % major == 0 else 0.04)
        c = t['ok'] if i == value else t['lab']
        out.append(f'<line x1="{cx}" y1="{cy - r}" x2="{cx}" y2="{cy - r + ln:.1f}" stroke="{c}" stroke-width="2" '
                   f'transform="rotate({i * 360 / n:.2f} {cx} {cy})"/>')
    ring_r = r - size * 0.09
    cap_r = r - size * 0.18
    w = ring_r - cap_r
    mid = cap_r + w / 2
    circ = 2 * math.pi * mid
    dash = circ / 240
    deg = value * 360 / n
    out.append(f'<circle cx="{cx}" cy="{cy}" r="{ring_r:.1f}" fill="{t["knobB"]}" stroke="{t["keyE"]}" stroke-width="2" filter="url(#shadow)"/>')
    out.append(f'<circle cx="{cx}" cy="{cy}" r="{mid:.1f}" fill="none" stroke="{t["knobA"]}" stroke-width="{w:.1f}" '
               f'stroke-dasharray="{dash:.2f} {dash:.2f}" transform="rotate({deg:.1f} {cx} {cy})"/>')
    out.append(f'<g transform="rotate({deg:.1f} {cx} {cy})">'
               f'<circle cx="{cx}" cy="{cy}" r="{cap_r:.1f}" fill="{t["key"]}" stroke="{t["keyB"]}"/>'
               f'<circle cx="{cx}" cy="{cy - cap_r * 0.62:.1f}" r="{cap_r * 0.18:.1f}" fill="{t["bg"]}" stroke="{t["keyE"]}"/>'
               f'{rect(cx - 2, round(cy - cap_r + 3, 1), 4, round(cap_r * 0.14, 1), t["fill"], rx=2)}</g>')
    return ''.join(out)


# ---------- icons as standalone files ----------
for slug, name, body in ICONS:
    with open(f'{OUT}/icons/{slug}.svg', 'w') as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" '
                f'stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" '
                f'aria-hidden="true">{body}</svg>\n')


# ---------- general app icons (not gear), in their own folder ----------
APP_ICONS = [
    # About HamComms: an "i" in a circle (Style Guide §5.4).
    ('info', 'About', '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><path d="M12 7.6v.01"/>'),
]
os.makedirs(f'{OUT}/icons/app', exist_ok=True)
for slug, name, body in APP_ICONS:
    with open(f'{OUT}/icons/app/{slug}.svg', 'w') as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" '
                f'stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" '
                f'aria-hidden="true">{body}</svg>\n')


# ---------- palette ----------
def palette(t):
    if t['mode'] == 'dark':
        items = [('Chassis', 'bg', t['bg']), ('Panel', 'panel', t['panel']), ('LCD field', 'lcd', t['lcd']),
                 ('Bezel line', 'line', t['line']), ('Amber', 'accent', t['acc']), ('Amber dim', 'label', t['lab']),
                 ('Key face', 'key', t['key']), ('Phosphor', 'text', t['txt']), ('Cyan signal', 'ok', t['ok']),
                 ('Alert', 'alert', t['alert'])]
    else:
        items = [('Paper', 'bg', t['bg']), ('Panel', 'panel', t['panel']), ('LCD field', 'lcd', t['lcd']),
                 ('Bezel line', 'line', t['line']), ('Amber fill', 'accent', t['acc']), ('Amber deep', 'accent-text', t['accT']),
                 ('Meter amber', 'accent-fill', t['fill']), ('Ink', 'text', t['txt']), ('Teal signal', 'ok', t['ok']),
                 ('Alert', 'alert', t['alert'])]
    body = [label(24, 34, f'Palette · {t["mode"]} mode', t, 12)]
    for i, (name, tok, hexv) in enumerate(items):
        x = 24 + (i % 5) * 176
        y = 52 + (i // 5) * 150
        body.append(rect(x, y, 160, 70, hexv, t['line'], rx=4))
        body.append(text(x, y + 92, name, 'b', 15, t['txt'], extra=' font-weight="600"'))
        body.append(text(x, y + 112, f'--ro-{tok}', 'm', 13, t['lab']))
        body.append(text(x, y + 130, hexv, 'm', 13, t['lab']))
    save(f'palette-{t["mode"]}.svg', svg(904, 360, ''.join(body), t['panel'], f'HamComms palette, {t["mode"]} mode'))


# ---------- controls ----------
def controls(t):
    b = []
    # buttons
    b.append(label(24, 34, 'Buttons', t))
    b.append(rect(24, 48, 128, 44, t['acc'], rx=4) + text(88, 75, 'REQUEST', 'd', 14, t['onAcc'], 'middle', ' letter-spacing=".1em"'))
    b.append(rect(164, 48, 136, 44, 'none', t['accT'], rx=4) + text(232, 75, 'VIEW DOCS', 's', 14, t['accT'], 'middle'))
    b.append(rect(312, 48, 136, 44, 'none', t['alert'], rx=4) + text(380, 75, 'WITHDRAW', 's', 14, t['alert'], 'middle'))
    dis_bg = '#1A1712' if t['mode'] == 'dark' else '#EFE8DA'
    dis_fg = '#8A7A5C' if t['mode'] == 'dark' else '#8C7C5E'
    b.append(rect(460, 48, 148, 44, dis_bg, t['line2'], rx=4) + text(534, 75, 'SUBMIT AAR', 's', 14, dis_fg, 'middle'))
    b.append(text(620, 66, 'primary · secondary ·', 'b', 12, t['lab']))
    b.append(text(620, 82, 'danger · disabled', 'b', 12, t['lab']))

    # status tags
    b.append(label(24, 134, 'Status tags', t))
    x = 24
    for txt_, col, filled in [('STAFFED', t['ok'], False), ('SHORT 1', t['accT'], False), ('UNSTAFFED', t['alert'], False),
                              ('ASSIGNED', t['acc'], True), ('ARCHIVED', t['lab'], None)]:
        w = len(txt_) * 9 + 22
        if filled:
            b.append(rect(x, 146, w, 28, col, rx=2) + text(x + w / 2, 165, txt_, 'm', 14, t['onAcc'], 'middle'))
        elif filled is None:
            b.append(rect(x, 146, w, 28, 'none', col, rx=2, dash='4 3') + text(x + w / 2, 165, txt_, 'm', 14, col, 'middle'))
        else:
            b.append(rect(x, 146, w, 28, 'none', col, rx=2) + text(x + w / 2, 165, txt_, 'm', 14, col, 'middle'))
        x += w + 10

    # softkeys
    b.append(label(24, 216, 'Softkeys (active key has a lit LED)', t))
    for i, name in enumerate(['ROSTER', 'GEAR', 'PRINT']):
        x = 24 + i * 112
        on = i == 0
        led = t['fill'] if on else t['off']
        c = (f'<circle cx="{x + 14}" cy="{246}" r="3" fill="{led}"{glow(t) if on else ""}/>'
             + text(x + 22, 250, f'F{i + 1}', 'm', 11, t['lab'])
             + text(x + 10, 272, name, 's', 13, t['txt']))
        b.append(key(x, 228, 100, 56, t, c))

    # LED switch
    b.append(label(380, 216, 'LED switch', t))
    b.append(rect(380, 236, 64, 32, t['lcd'], t['fill'], rx=4) + rect(414, 240, 26, 24, t['fill'], rx=2, extra=glow(t)))
    b.append(text(456, 248, 'ON', 'm', 12, t['lab']))
    b.append(rect(380, 278, 64, 32, t['lcd'], t['line'], rx=4) + rect(384, 282, 26, 24, t['off'], rx=2))
    b.append(text(456, 300, 'OFF', 'm', 12, t['lab']))
    b.append(text(500, 258, 'Share my contact info', 'b', 14, t['txt']))
    b.append(text(500, 276, 'with my event team', 'b', 14, t['txt']))

    # rotary band switch
    b.append(label(24, 334, 'Rotary band switch', t))
    cx, cy = 76, 404
    b.append(f'<circle cx="{cx}" cy="{cy}" r="52" fill="{t["knobB"]}" filter="url(#shadow)"/>')
    circ = 2 * math.pi * 45
    b.append(f'<circle cx="{cx}" cy="{cy}" r="45" fill="none" stroke="{t["knobA"]}" stroke-width="14" stroke-dasharray="{circ / 72:.2f} {circ / 72:.2f}"/>')
    b.append(f'<g transform="rotate(-45 {cx} {cy})"><circle cx="{cx}" cy="{cy}" r="38" fill="{t["key"]}" stroke="{t["keyB"]}"/>'
             f'{rect(cx - 3, cy - 34, 6, 22, t["fill"], rx=3)}</g>')
    for i, name in enumerate(['MONTH', 'LIST', 'MINE']):
        y = 356 + i * 44
        on = i == 0
        b.append(rect(150, y, 130, 36, t['lcd'] if on else t['key'], t['fill'] if on else t['keyB'], rx=4))
        b.append(f'<circle cx="{166}" cy="{y + 18}" r="3.5" fill="{t["fill"] if on else t["off"]}"/>')
        b.append(text(178, y + 23, name, 's', 13, t['accT'] if on else t['txt']))

    # callsign + stepper
    b.append(label(320, 334, 'Callsign field', t))
    b.append(rect(320, 348, 200, 48, t['lcd'], t['line'], rx=4) + rect(320, 394, 200, 2, t['fill']))
    b.append(text(334, 381, 'N0CALL', 'm', 24, t['accT'], extra=' letter-spacing=".12em"' + glow(t)))
    b.append(label(320, 428, 'Stepper', t))
    b.append(key(320, 440, 44, 48, t, text(342, 471, '−', 'b', 22, t['accT'], 'middle')))
    b.append(rect(372, 440, 84, 48, t['lcd'], t['line'], rx=4) + text(414, 475, '03', 'm', 30, t['accT'], 'middle', glow(t)))
    b.append(key(464, 440, 44, 48, t, text(486, 471, '+', 'b', 22, t['accT'], 'middle')))

    # s-meter
    b.append(label(560, 334, 'S-meter · slots filled', t))
    b.append(rect(560, 348, 360, 92, t['lcd'], t['line'], rx=4))
    seg_w = (360 - 28 - 12 * 3) / 13
    for i in range(13):
        x = 574 + i * (seg_w + 3)
        if i % 2 == 0:
            b.append(text(x, 370, str(i + 1), 'm', 11, t['lab']))
        col = (t['fill'] if i < 6 else t['accT']) if i < 8 else t['off']
        b.append(rect(round(x, 1), 378, round(seg_w, 1), 18, col))
    b.append(text(574, 424, 'SLOTS FILLED', 'm', 14, t['txt']) + text(906, 424, '8 / 13', 'm', 14, t['accT'], 'end'))

    save(f'controls-{t["mode"]}.svg', svg(944, 512, ''.join(b), t['panel'], f'HamComms controls, {t["mode"]} mode'))


# ---------- VFO knob anatomy ----------
def knob_sheet():
    b = []
    for j, t in enumerate([D, L]):
        ox = j * 470
        b.append(rect(ox, 0, 470, 430, t['panel']))
        b.append(label(ox + 24, 34, f'VFO knob · {t["mode"]}', t, 12))
        b.append(rect(ox + 24, 50, 240, 64, t['lcd'], t['line'], rx=4))
        b.append(text(ox + 38, 98, '10:00', 'm', 40, t['accT'], extra=glow(t)))
        b.append(text(ox + 250, 76, 'ON DUTY', 'm', 12, t['lab'], 'end') + text(ox + 250, 100, '6 / 11', 'm', 18, t['txt'], 'end'))
        b.append(knob(ox + 144, 262, 220, t, 6))
        for i, (txt_, y) in enumerate([('Tick ring · active tick lit', 150), ('Knurled ring', 196),
                                         ('Cap with finger dimple', 240), ('Pointer', 282)]):
            b.append(f'<line x1="{ox + 262}" y1="{y - 4}" x2="{ox + 300}" y2="{y - 4}" stroke="{t["lab"]}" stroke-dasharray="2 3"/>')
            b.append(text(ox + 306, y, txt_, 'b', 13, t['txt']))
        b.append(text(ox + 24, 404, 'Wheel · drag · arrow keys · step buttons', 'b', 13, t['lab']))
    save('vfo-knob.svg', svg(940, 430, ''.join(b), D['panel'], 'VFO knob anatomy in dark and light modes'))


# ---------- icon sheet ----------
def icon_sheet(t):
    b = [label(24, 34, f'Gear icons · {t["mode"]} · 24 px grid, 1.75 stroke', t, 12)]
    for i, (slug, name, _) in enumerate(ICONS):
        x = 24 + (i % 8) * 116
        y = 52 + (i // 8) * 122
        b.append(rect(x, y, 106, 110, t['lcd'], t['line'], rx=4))
        b.append(icon(slug, x + 35, y + 18, 36, t['accT'], t))
        words = name.upper().split(' ')
        lines = [name.upper()] if len(name) <= 12 else [' '.join(words[:-1]), words[-1]]
        for k, ln in enumerate(lines):
            b.append(text(x + 53, y + 82 + k * 14 - (len(lines) - 1) * 7, ln, 's', 10, t['txt'], 'middle', ' letter-spacing=".04em"'))
    rows = math.ceil(len(ICONS) / 8)
    save(f'icons-{t["mode"]}.svg', svg(976, 64 + rows * 122, ''.join(b), t['panel'], f'HamComms gear icons, {t["mode"]} mode'))


# ---------- coverage screen ----------
def coverage(t):
    W = 1000
    b = [rect(0, 0, W, 900, t['bezel'], t['line2'], rx=14), rect(14, 14, W - 28, 872, t['screen'], t['line'], rx=6)]
    x0, x1 = 32, W - 32
    b.append(text(x0, 50, 'RIDGELINE 100K · COVERAGE', 'd', 20, t['accT'], extra=' letter-spacing=".06em"'))
    b.append(text(x0, 70, 'SAT 14 JUN 2027 · APRS · T-195D · 8 OF 13 SLOTS FILLED', 'm', 13, t['lab']))
    b.append(f'<line x1="14" y1="86" x2="{W - 14}" y2="86" stroke="{t["line"]}"/>')
    # tuner row
    b.append(rect(15, 87, W - 30, 160, t['lcd']))
    idx = 6
    start, span = 4, 20
    hours = []
    for h in range(span):
        mid = start + h + 0.5
        f = sum(s[5] for s in STATIONS if s[3] <= mid < s[4])
        n = sum(s[6] for s in STATIONS if s[3] <= mid < s[4])
        hours.append((f, n))
    b.append(label(x0, 112, 'Time cursor · turn the knob', t))
    b.append(text(x0, 164, '10:00', 'm', 48, t['accT'], extra=glow(t)))
    b.append(text(x0 + 170, 160, 'ON DUTY', 'm', 15, t['lab']) + text(x0 + 245, 160, f'{hours[idx][0]} / {hours[idx][1]}', 'm', 20, t['txt']))
    open_now = [s for s in STATIONS if s[3] <= start + idx + 0.5 < s[4]]
    b.append(text(x0 + 340, 160, 'OPEN', 'm', 15, t['lab']) + text(x0 + 390, 160, str(len(open_now)), 'm', 20, t['txt']))
    cx = x0
    for s in open_now:
        col = t['alert'] if s[5] == 0 else (t['accT'] if s[5] < s[6] else t['ok'])
        lbl = f'{s[0]} {s[2]} {s[5]}/{s[6]}'
        w = len(lbl) * 7.4 + 16
        b.append(rect(cx, 186, round(w), 26, 'none', col, rx=3) + text(cx + 8, 204, lbl, 'm', 12, t['txt']))
        cx += w + 6
    b.append(knob(W - 110, 167, 132, t, idx))
    # scope
    sy = 290
    b.append(label(x0, 274, 'Scope · operators on duty vs needed', t))
    b.append(text(x1, 274, '■ FILLED  ▢ NEEDED', 's', 11, t['lab'], 'end'))
    bw = (x1 - x0 - 19 * 4) / 20
    unit = 10
    for i, (f, n) in enumerate(hours):
        x = x0 + i * (bw + 4)
        b.append(rect(round(x, 1), sy + 150 - n * unit, round(bw, 1), n * unit, 'none', t['lab'], dash='3 3'))
        b.append(rect(round(x + 3, 1), sy + 150 - f * unit, round(bw - 6, 1), f * unit, t['ok'] if i == idx else t['fill']))
    b.append(f'<line x1="{x0}" y1="{sy + 150}" x2="{x1}" y2="{sy + 150}" stroke="{t["fill"]}"/>')
    cur = x0 + (idx + 0.5) / span * (x1 - x0)
    b.append(rect(round(cur - 1, 1), sy, 2, 150, t['ok']))
    for k in range(11):
        b.append(text(x0 + k * (x1 - x0) / 10, sy + 168, f'{4 + k * 2:02d}', 'm', 11, t['lab'], 'middle'))
    # waterfall
    wy = sy + 206
    b.append(label(x0, wy - 12, 'Waterfall · station open windows', t))
    b.append(text(x1, wy - 12, 'BRIGHTER = MORE SLOTS FILLED', 's', 11, t['lab'], 'end'))
    tx0 = x0 + 150
    for r, s in enumerate(STATIONS):
        y = wy + r * 32
        no, name, _, o, c, f, n = s
        b.append(text(x0, y + 19, no, 'm', 13, t['accT']) + text(x0 + 24, y + 19, name, 'b', 13, t['txt']))
        b.append(rect(tx0, y, x1 - tx0, 28, t['track'], rx=2))
        bx = tx0 + (o - start) / span * (x1 - tx0)
        bwid = (c - o) / span * (x1 - tx0)
        col = t['alert'] if f == 0 else (t['accT'] if f < n else t['ok'])
        if f == n:
            bg, fg, tag = ramp(t, 1), ('#FFF8E8' if t['mode'] == 'light' else '#140E00'), ''
        elif f > 0:
            bg, fg, tag = ramp(t, 0.45 if t['mode'] == 'light' else 0.55), (t['txt'] if t['mode'] == 'light' else '#140E00'), f' · SHORT {n - f}'
        else:
            bg, fg, tag = ramp(t, 0.08), t['txt'], ' · UNSTAFFED'
        hh = lambda v: f'{int(v):02d}:{round((v % 1) * 60):02d}'
        b.append(rect(round(bx, 1), y + 2, round(bwid, 1), 24, bg, col, rx=2))
        b.append(text(round(bx + 8, 1), y + 18, f'{hh(o)}–{hh(c)} · {f}/{n}{tag}', 'm', 12, fg))
    cur2 = tx0 + (idx + 0.5) / span * (x1 - tx0)
    b.append(rect(round(cur2 - 1, 1), wy - 2, 2, 6 * 32, t['ok']))
    # softkeys
    ky = 812
    b.append(rect(15, ky - 12, W - 30, 85, t['bezel']))
    kw = (W - 30 - 24 - 5 * 8) / 6
    for i, name in enumerate(['COVERAGE', 'ROSTER', 'GEAR', 'DOCS', 'PRINT', 'AAR']):
        x = 27 + i * (kw + 8)
        led = t['fill'] if i == 0 else t['off']
        c = f'<circle cx="{x + 16:.1f}" cy="{ky + 23}" r="3" fill="{led}"/>' + text(round(x + 26, 1), ky + 28, name, 's', 12, t['txt'])
        b.append(key(round(x, 1), ky, round(kw, 1), 46, t, c))
    save(f'coverage-{t["mode"]}.svg', svg(W, 900, ''.join(b), t['bg'], f'Coordinator coverage screen, {t["mode"]} mode'))


# ---------- phone ----------
def phone(t):
    b = [rect(0, 0, 414, 860, t['phone'], rx=46), rect(12, 12, 390, 836, t['bg'], rx=36)]
    b.append(text(32, 58, 'HAMCOMMS', 'd', 18, t['accT'], extra=' letter-spacing=".12em"'))
    b.append(rect(290, 38, 92, 30, 'none', t['accT'], rx=3) + text(336, 59, 'N0CALL', 'm', 15, t['accT'], 'middle'))
    b.append(rect(28, 84, 358, 210, t['lcd'], t['line'], rx=6))
    b.append(text(42, 108, 'MY ASSIGNMENT · RIDGELINE 100K', 'm', 12, t['lab']))
    b.append(text(42, 140, '04 · LOOKOUT TOWER', 'd', 26, t['txt'], extra=' letter-spacing=".04em"'))
    b.append(text(42, 190, '07:30–16:00', 'm', 40, t['accT'], extra=glow(t)))
    b.append(text(42, 214, 'SAT 14 JUN 2027', 'm', 13, t['lab']) + text(372, 214, 'T-195D', 'm', 13, t['lab'], 'end'))
    for i in range(3):
        b.append(rect(42 + i * 111, 232, 108, 10, t['fill'] if i == 0 else t['off']))
    b.append(text(42, 268, 'TEAM 1 / 3 · 2 REQUESTS PENDING', 'm', 12, t['lab']))
    for i, (f, name) in enumerate([('F1', 'DIRECTIONS'), ('F2', 'STATION DOCS'), ('F3', 'MY TEAM'), ('F4', 'SUBMIT AAR')]):
        x = 28 + (i % 2) * 183
        y = 310 + (i // 2) * 68
        b.append(key(x, y, 175, 58, t, text(x + 12, y + 22, f, 'm', 11, t['lab']) + text(x + 12, y + 42, name, 's', 15, t['txt'])))
    b.append(label(28, 466, 'Bring · required for this station', t))
    for i, (slug, name, on) in enumerate([('mobile-rig', 'VHF/UHF mobile, 25 W+', True), ('battery', 'Power for 10 hours', True),
                                           ('portable-table', 'Portable table', False)]):
        y = 478 + i * 56
        b.append(rect(28, y, 358, 48, t['panel'], t['line2'], rx=4))
        b.append(rect(42, y + 13, 22, 22, t['fill'] if on else t['panel'], t['fill'], rx=3, sw=2))
        if on:
            b.append(f'<path d="M47 {y + 24}l4 4 8-9" fill="none" stroke="{t["panel"]}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>')
        b.append(icon(slug, 76, y + 12, 24, t['accT']))
        b.append(text(112, y + 30, name, 'b', 16, t['txt']))
    b.append(rect(12, 760, 390, 88, t['panel'], extra=' clip-path="inset(0 round 0 0 36px 36px)"'))
    b.append(f'<line x1="12" y1="760" x2="402" y2="760" stroke="{t["line"]}"/>')
    for i, name in enumerate(['EVENTS', 'CALENDAR', 'MINE', 'PROFILE']):
        x = 12 + i * 97.5 + 48.75
        on = name == 'MINE'
        if on:
            b.append(rect(round(x - 48.75, 1), 760, 97.5, 3, t['fill']))
        b.append(text(round(x, 1), 800, name, 's', 13, t['accT'] if on else t['lab'], 'middle'))
    save(f'phone-{t["mode"]}.svg', svg(414, 860, ''.join(b), 'none', f'Phone assignment screen, {t["mode"]} mode'))


for theme in (D, L):
    palette(theme)
    controls(theme)
    icon_sheet(theme)
    coverage(theme)
    phone(theme)
knob_sheet()
print('done')
