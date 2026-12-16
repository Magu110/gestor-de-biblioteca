"""Minecraft: versiones instaladas, perfiles del launcher y si cada mod sirve para una version."""
import os, re, json, time
import plataforma

MC = plataforma.carpeta_minecraft()


def _num(v):
    """'26.2.1' -> (26,2,1); '26.3-snapshot-3' -> (26,3,0); '1.21' -> (1,21,0)."""
    m = re.match(r'(\d+)\.(\d+)(?:\.(\d+))?', v or '')
    if not m:
        return None
    return (int(m.group(1)), int(m.group(2)), int(m.group(3) or 0))


def versiones():
    """Versiones en .minecraft\\versions: [{id, mc, tipo, cargador}]."""
    res = []
    base = os.path.join(MC, 'versions')
    if not os.path.isdir(base):
        return res
    for e in os.scandir(base):
        js = os.path.join(e.path, e.name + '.json')
        if not e.is_dir() or not os.path.isfile(js):
            continue
        try:
            with open(js, encoding='utf-8') as f:
                d = json.load(f)
        except (OSError, ValueError):
            continue
        hereda = d.get('inheritsFrom')
        cargador = None
        if 'fabric' in e.name.lower():
            cargador = 'Fabric'
        elif 'quilt' in e.name.lower():
            cargador = 'Quilt'
        elif 'neoforge' in e.name.lower():
            cargador = 'NeoForge'
        elif 'forge' in e.name.lower():
            cargador = 'Forge'
        res.append({'id': e.name, 'mc': hereda or d.get('id', e.name), 'tipo': d.get('type', ''), 'cargador': cargador,
                    'fecha': int(os.stat(js).st_mtime)})
    res.sort(key=lambda v: (_num(v['mc']) or (0,), v['id']), reverse=True)
    return res


def perfiles():
    try:
        with open(os.path.join(MC, 'launcher_profiles.json'), encoding='utf-8') as f:
            ps = json.load(f).get('profiles', {})
    except (OSError, ValueError):
        return []
    vers = {v['id']: v for v in versiones()}
    res = []
    for pid, p in ps.items():
        vid = p.get('lastVersionId', '')
        nombre = p.get('name') or {'latest-release': 'Última versión', 'latest-snapshot': 'Última snapshot'}.get(p.get('type'), vid)
        v = vers.get(vid)
        usado = 0
        try:
            usado = int(time.mktime(time.strptime(p.get('lastUsed', '')[:19], '%Y-%m-%dT%H:%M:%S')) - time.timezone)
        except ValueError:
            pass
        res.append({'id': pid, 'nombre': nombre, 'version': vid, 'mc': v['mc'] if v else vid,
                    'cargador': v['cargador'] if v else None, 'carpeta': p.get('gameDir') or MC, 'usado': usado})
    res.sort(key=lambda p: -p['usado'])
    return res


def para_jugar():
    """Las versiones que tenes para jugar: las de tus perfiles del launcher (no todas las de la carpeta versions).
    'Ultima version' y 'Ultima snapshot' se traducen a la mas nueva que este bajada."""
    vers = versiones()
    res = {}
    for p in perfiles():
        v = p['version']
        if v in ('latest-release', 'latest-snapshot'):
            tipo = 'release' if v == 'latest-release' else 'snapshot'
            v = next((x for x in vers if x['tipo'] == tipo and not x['cargador']), None)
            if not v:
                continue
            mc, cargador, tipo_v = v['mc'], None, v['tipo']
        else:
            x = next((x for x in vers if x['id'] == v), None)
            mc, cargador, tipo_v = p['mc'], p['cargador'], (x or {}).get('tipo', '')
        if not _num(mc):
            continue
        actual = res.get(mc)
        if not actual or (cargador and not actual['cargador']):
            res[mc] = {'mc': mc, 'cargador': cargador, 'tipo': tipo_v, 'perfil': p['nombre']}
    return sorted(res.values(), key=lambda v: _num(v['mc']), reverse=True)


def version_actual():
    """La version de Minecraft del perfil con cargador de mods usado mas recientemente."""
    for p in perfiles():
        if p['cargador'] and _num(p['mc']):
            return p['mc']
    for p in perfiles():
        if _num(p['mc']):
            return p['mc']
    return None


def _cumple(op, req, v):
    if req is None:
        return True
    if op in ('', '='):
        return v[:len(req)] == req
    if op == '>=':
        return v >= req
    if op == '>':
        return v > req
    if op == '<=':
        return v <= req
    if op == '<':
        return v < req
    if op == '~':   # misma version menor
        return v[:2] == req[:2] and v >= req
    if op == '^':
        return v[0] == req[0] and v >= req
    return True


def compatible(spec, version):
    """'si', 'no' o None (sin dato). spec puede ser '~26.2', '>=26.2 <26.3', '26.2.x', '[1.20,1.21)', 'a || b'."""
    v = _num(version)
    if not spec or not v:
        return None
    spec = spec.strip()
    if spec == '*':
        return 'si'
    for alternativa in spec.split('||'):
        alternativa = alternativa.strip()
        m = re.match(r'^([\[\(])\s*([^,]*)\s*,\s*([^\]\)]*)\s*([\]\)])$', alternativa)   # rango estilo Forge
        if m:
            lo, hi = _num(m.group(2)), _num(m.group(3))
            ok = (lo is None or (v >= lo if m.group(1) == '[' else v > lo)) and \
                 (hi is None or (v <= hi if m.group(4) == ']' else v < hi))
            if ok:
                return 'si'
            continue
        ok = True
        for parte in alternativa.split():
            pm = re.match(r'^(>=|<=|>|<|~|\^|=)?\s*v?([\d.x*]+)', parte)
            if not pm:
                continue
            texto = pm.group(2).rstrip('.')
            if texto in ('*', 'x'):
                continue
            partes = []
            for t in texto.split('.'):
                if t in ('x', '*', ''):
                    break
                partes.append(int(t))
            req = tuple(partes)
            op = pm.group(1) or ''
            if op in ('>=', '>', '<=', '<', '~', '^'):
                req = tuple(list(req) + [0] * (3 - len(req)))
            if not _cumple(op, req, v):
                ok = False
                break
        if ok:
            return 'si'
    return 'no'


def version_en_nombre(nombre):
    """Version de Minecraft escrita en el nombre del archivo: 'mc26.2', '-26.2-', '+1.21.1', 'fabric-1.19.2-'."""
    for m in re.finditer(r'(?<![\d.])((?:1\.\d{1,2}(?:\.\d{1,2})?)|(?:2\d\.\d(?:\.\d{1,2})?))(?![\d])', nombre):
        return m.group(1)
    return None


def evaluar(info, archivo, version):
    """Que tan seguro es que el mod sirva en `version`. Devuelve (estado, motivo).
    estado: 'si', 'no', 'dudoso' o None (sin datos)."""
    if not version:
        return None, ''
    info = info or {}
    v = _num(version)
    por_nombre = version_en_nombre(archivo)
    pn = _num(por_nombre) if por_nombre else None
    misma_linea = pn is not None and pn[:2] == v[:2]
    c = compatible(info.get('mc'), version)
    if c == 'no':
        return 'no', f"El mod pide Minecraft {info['mc']}."
    if c == 'si':
        if pn and pn[0] != v[0] and '>=' in (info.get('mc') or '') and '<' not in info['mc'].replace('<=', ''):
            return 'dudoso', f"Dice {info['mc']}, pero el archivo es para {por_nombre}: seguramente no funcione."
        if pn and not misma_linea:
            return 'si', f"Pide Minecraft {info['mc']} (el archivo se hizo para {por_nombre})."
        return 'si', f"Pide Minecraft {info['mc']}."
    if pn:
        return ('si' if misma_linea else 'no'), f"Según el nombre del archivo es para {por_nombre}."
    return None, 'El mod no dice para qué versión es.'
