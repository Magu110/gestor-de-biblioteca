"""El motor de cada juego instalado, para Fusiones y para la pestana Mods (22/12).

Solo mira la carpeta de instalacion por arriba (los nombres de primer nivel y unos pocos globs): nada de recorrer
el disco. Devuelve el motor, si tiene anti-trampas (con eso no se toca nada), si el ejecutable es de 32 o 64 bits
y que herramientas sirven para modearlo. Se guarda en memoria por carpeta y fecha de modificacion.
"""
import os, glob, struct

# motor -> nombre, que se puede pasar entre juegos del mismo motor, y herramientas para modearlo
MOTORES = {
    'creation': {'nombre': 'Creation Engine (Bethesda)',
                 'mezcla': 'Entre juegos de Bethesda se pasan armas, armaduras, criaturas y hasta personajes: usan el mismo formato de modelos (.nif) y de plugins. Casi todo lo que hay en Nexus para uno tiene su versión para el otro.',
                 'herramientas': [('SKSE (Skyrim)', 'https://skse.silverlock.org/'), ('F4SE (Fallout 4)', 'https://f4se.silverlock.org/'),
                                  ('Mod Organizer 2', 'https://github.com/ModOrganizer2/modorganizer/releases'), ('Vortex', 'https://www.nexusmods.com/about/vortex/')]},
    'gamebryo': {'nombre': 'Gamebryo (Bethesda viejo)',
                 'mezcla': 'Fallout 3, New Vegas y Oblivion comparten formato: con Tale of Two Wastelands se juegan Fallout 3 y New Vegas como uno solo.',
                 'herramientas': [('xNVSE (New Vegas)', 'https://github.com/xNVSE/NVSE/releases'), ('Mod Organizer 2', 'https://github.com/ModOrganizer2/modorganizer/releases')]},
    'source': {'nombre': 'Source (Valve)',
               'mezcla': "Garry's Mod monta el contenido de los otros juegos de Source que tengas (menú principal → el control abajo a la derecha → Juegos): sus mapas, modelos y armas aparecen adentro.",
               'herramientas': [('Steam Workshop', 'steam://url/SteamWorkshop'), ('GCFScape (abrir .vpk)', 'https://developer.valvesoftware.com/wiki/GCFScape')]},
    'source2': {'nombre': 'Source 2 (Valve)', 'mezcla': 'Se modea con el Workshop Tools de cada juego.',
                'herramientas': [('Steam Workshop', 'steam://url/SteamWorkshop')]},
    'unreal': {'nombre': 'Unreal Engine',
               'mezcla': 'Los mods son archivos .pak; pasar cosas de un juego de Unreal a otro pide reempaquetarlas con la misma versión del motor.',
               'herramientas': [('UE4SS (scripts y consola)', 'https://github.com/UE4SS-RE/RE-UE4SS/releases'), ('FModel (ver los .pak)', 'https://fmodel.app/')]},
    'unity': {'nombre': 'Unity',
              'mezcla': 'Con BepInEx se cargan mods en .dll; meter cosas de otro juego de Unity pide reconstruirlas (AssetRipper las saca, pero no se comparten).',
              'herramientas': [('BepInEx', 'https://github.com/BepInEx/BepInEx/releases'), ('MelonLoader', 'https://github.com/LavaGang/MelonLoader/releases')]},
    'rage': {'nombre': 'RAGE (Rockstar)',
             'mezcla': 'GTA IV y GTA V se modean con ScriptHook; hay ports de mapas y autos de un GTA al otro.',
             'herramientas': [('Script Hook V', 'http://www.dev-c.com/gtav/scripthookv/'), ('OpenIV', 'https://openiv.com/')]},
    'renderware': {'nombre': 'RenderWare (GTA III, Vice City, San Andreas)',
                   'mezcla': 'Los tres GTA clásicos comparten formato (.dff, .txd): autos, ropa y personajes pasan de uno a otro.',
                   'herramientas': [('Modloader', 'https://gtaforums.com/topic/669520-mod-loader/'), ('CLEO', 'https://cleo.li/')]},
    'java': {'nombre': 'Java (Minecraft)', 'mezcla': 'Fabric y Forge: el motor de las fusiones con Skyrim, GTA IV y New Vegas.',
             'herramientas': [('Fabric', 'https://fabricmc.net/use/installer/'), ('Modrinth', 'https://modrinth.com/')]},
    'godot': {'nombre': 'Godot', 'mezcla': 'Si el juego acepta mods, van como .pck o .zip en una carpeta mods.',
              'herramientas': [('Godot Mod Loader', 'https://github.com/GodotModding/godot-mod-loader')]},
    'gamemaker': {'nombre': 'GameMaker', 'mezcla': 'Los mods parchean data.win.',
                  'herramientas': [('UndertaleModTool', 'https://github.com/UnderminersTeam/UndertaleModTool/releases')]},
    'rpgmaker': {'nombre': 'RPG Maker', 'mezcla': 'Plugins de JavaScript en js/plugins.', 'herramientas': []},
    'paradox': {'nombre': 'Clausewitz (Paradox)', 'mezcla': 'Mods en Documentos, se eligen en el lanzador.',
                'herramientas': [('Steam Workshop', 'steam://url/SteamWorkshop')]},
    'idtech': {'nombre': 'id Tech', 'mezcla': 'Los Doom y Quake viejos tienen ports que corren hasta en el navegador.', 'herramientas': []},
}

# sitios conocidos para conseguir mods segun el motor (o el cargador de mods que usa): nombre, direccion
# ({q} = el nombre del juego) y que se encuentra ahi. Nexus no va aca: tiene su propia tienda en la ficha.
_GB = ('GameBanana', 'https://gamebanana.com/search?_sSearchString={q}', 'Mapas, skins, modelos y sonidos')
_MODDB = ('ModDB', 'https://www.moddb.com/search?q={q}', 'Mods grandes y conversiones totales')
_MODIO = ('mod.io', 'https://mod.io/search?q={q}', 'Mods que el juego instala solo, desde su menú')
SITIOS = {
    'creation': [_MODDB],
    'gamebryo': [_MODDB],
    'source': [_GB, ('Steam Workshop', 'steam://url/SteamWorkshop', 'Lo que te suscribís se instala solo'), _MODDB],
    'source2': [_GB, ('Steam Workshop', 'steam://url/SteamWorkshop', 'Lo que te suscribís se instala solo')],
    'unreal': [_MODIO, _GB],
    'unity': [('Thunderstore', 'https://thunderstore.io/?q={q}', 'Mods para BepInEx, con su gestor (r2modman)'), _GB],
    'rage': [('GTA5-Mods', 'https://www.gta5-mods.com/search/{q}', 'Autos, scripts, mapas y personajes para GTA V'), _MODDB],
    'renderware': [('GTAinside', 'https://www.gtainside.com/en/search/?q={q}', 'Autos, skins y mapas para los GTA clásicos'), _MODDB],
    'godot': [_GB, _MODDB],
    'gamemaker': [_GB],
    'rpgmaker': [_GB],
    'paradox': [('Paradox Mods', 'https://mods.paradoxplaza.com/', 'Los mods oficiales de los juegos de Paradox'),
                ('Steam Workshop', 'steam://url/SteamWorkshop', 'Lo que te suscribís se instala solo')],
    'idtech': [('Doomworld /idgames', 'https://www.doomworld.com/idgames/index.php?search=1&field=title&word={q}', 'Mapas (WAD) para los Doom y Quake viejos'), _MODDB],
}
SITIOS_DOMINIOS = ('https://gamebanana.com/', 'https://www.moddb.com/', 'https://mod.io/', 'https://thunderstore.io/',
                   'https://www.gta5-mods.com/', 'https://www.gtainside.com/', 'https://mods.paradoxplaza.com/',
                   'https://www.doomworld.com/idgames/')


def sitios(motor, juego):
    """[{t, url, que}] para ese motor; sin motor conocido, GameBanana y ModDB, que tienen de casi todo."""
    from urllib.parse import quote
    lista = SITIOS.get(motor or '') or [_GB, _MODDB]
    return [{'t': t, 'url': u.replace('{q}', quote(juego or '')), 'que': que} for t, u, que in lista]


# ejecutables que delatan el motor (en minusculas)
POR_EXE = {
    'skyrimse.exe': 'creation', 'skyrim.exe': 'creation', 'fallout4.exe': 'creation', 'starfield.exe': 'creation',
    'falloutnv.exe': 'gamebryo', 'fallout3.exe': 'gamebryo', 'oblivion.exe': 'gamebryo',
    'gtaiv.exe': 'rage', 'gta5.exe': 'rage', 'playgtav.exe': 'rage', 'rdr2.exe': 'rage',
    'gta_sa.exe': 'renderware', 'gta-sa.exe': 'renderware', 'gta-vc.exe': 'renderware', 'gta3.exe': 'renderware',
    'hl2.exe': 'source', 'doom.exe': 'idtech', 'quake.exe': 'idtech',
}
ANTITRAMPAS = ('easyanticheat', 'battleye', 'eac_launcher', 'start_protected_game', 'vanguard', 'nprotect', 'xigncode')

_cache = {}


def _bits(exe):
    """32 o 64 segun la cabecera PE del ejecutable (None si no se puede leer)."""
    try:
        with open(exe, 'rb') as f:
            cab = f.read(1024)
        pe = struct.unpack_from('<I', cab, 0x3C)[0]
        if cab[pe:pe + 4] != b'PE\0\0':
            return None
        maquina = struct.unpack_from('<H', cab, pe + 4)[0]
        return {0x14c: 32, 0x8664: 64, 0xaa64: 64}.get(maquina)
    except (OSError, struct.error, IndexError):
        return None


def detectar(inst, exe=None, jid=None):
    """{motor, nombre, antitrampas, bits} de una carpeta instalada, o None si no hay carpeta."""
    if jid == 'minecraft':
        return {'motor': 'java', 'nombre': MOTORES['java']['nombre'], 'antitrampas': False, 'bits': 64}
    if not inst or not os.path.isdir(inst):
        return None
    if os.path.isfile(os.path.join(inst, 'Content', 'MicrosoftGame.config')):   # Xbox: el juego esta en Content
        inst = os.path.join(inst, 'Content')
    try:
        clave = (os.path.normcase(inst), os.path.getmtime(inst))
    except OSError:
        return None
    if clave in _cache:
        return _cache[clave]
    try:
        nombres = os.listdir(inst)
    except OSError:
        return None
    bajo = {n.lower(): n for n in nombres}
    motor = next((POR_EXE[n] for n in bajo if n in POR_EXE), None)
    if not motor:
        data = os.path.join(inst, bajo.get('data', 'Data'))
        if os.path.isdir(data) and glob.glob(os.path.join(data, '*.esm')):
            motor = 'creation'
    if not motor and (glob.glob(os.path.join(inst, '*', 'Content', 'Paks')) or glob.glob(os.path.join(inst, '*', '*', 'Content', 'Paks'))):
        motor = 'unreal'
    if not motor and ('unityplayer.dll' in bajo or any(n.endswith('_data') for n in bajo)):
        motor = 'unity'
    if not motor:
        if os.path.isfile(os.path.join(inst, 'game', 'bin', 'win64', 'engine2.dll')):
            motor = 'source2'
        elif any(os.path.isfile(os.path.join(inst, n, 'gameinfo.txt')) for n in nombres):
            motor = 'source'
    if not motor and (os.path.isfile(os.path.join(inst, 'launcher-settings.json')) or os.path.isfile(os.path.join(inst, 'launcher', 'launcher-settings.json'))):
        motor = 'paradox'
    if not motor and (os.path.isdir(os.path.join(inst, 'www', 'js')) or os.path.isfile(os.path.join(inst, 'js', 'rmmz_core.js')) or any(n.startswith('game.rgss') for n in bajo)):
        motor = 'rpgmaker'
    if not motor and any(n.endswith('.pck') for n in bajo):
        motor = 'godot'
    if not motor and 'data.win' in bajo:
        motor = 'gamemaker'
    # anti-trampas: en el primer nivel o una carpeta mas abajo (muchos lo ponen junto al exe, en Binaries\Win64)
    anti = any(a in n for n in bajo for a in ANTITRAMPAS)
    if not anti:
        for sub in glob.glob(os.path.join(inst, '*', 'Binaries', 'Win64')) + glob.glob(os.path.join(inst, 'bin*')):
            try:
                if any(a in n.lower() for n in os.listdir(sub) for a in ANTITRAMPAS):
                    anti = True
                    break
            except OSError:
                pass
    if not exe:
        exes = [os.path.join(inst, n) for n in nombres if n.lower().endswith('.exe') and not any(x in n.lower() for x in ('unins', 'crash', 'setup', 'redist', 'launcher'))]
        exe = max(exes, key=lambda p: os.path.getsize(p) if os.path.isfile(p) else 0) if exes else None
    r = {'motor': motor, 'nombre': MOTORES[motor]['nombre'] if motor else None, 'antitrampas': anti,
         'bits': _bits(exe) if exe and os.path.isfile(exe) else None}
    _cache[clave] = r
    return r


def tiene(inst, *archivos):
    """True si alguno de esos archivos esta en la carpeta (sin importar mayusculas)."""
    if not inst or not os.path.isdir(inst):
        return False
    if os.path.isfile(os.path.join(inst, 'Content', 'MicrosoftGame.config')):
        inst = os.path.join(inst, 'Content')
    try:
        bajo = {n.lower() for n in os.listdir(inst)}
    except OSError:
        return False
    return any(a.lower() in bajo for a in archivos)
