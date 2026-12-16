"""Arma portadas (600x900) y logos para juegos que no estan en Steam, a partir de imagenes locales
o logos oficiales. Se corre una sola vez; el resultado queda en datos\\arte\\<id del juego>\\."""
import os
from PIL import Image, ImageDraw

ARTE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'datos', 'arte')


def degradado(arriba, abajo, tam=(600, 900)):
    img = Image.new('RGB', tam)
    d = ImageDraw.Draw(img)
    for y in range(tam[1]):
        t = y / (tam[1] - 1)
        d.line([(0, y), (tam[0], y)], fill=tuple(int(a + (b - a) * t) for a, b in zip(arriba, abajo)))
    return img


def sin_fondo(img, color, tolerancia=14):
    """Vuelve transparente el color de fondo (para recortar el logo de la pantalla de inicio)."""
    img = img.convert('RGBA')
    datos = [(r, g, b, 0) if abs(r - color[0]) < tolerancia and abs(g - color[1]) < tolerancia and abs(b - color[2]) < tolerancia else (r, g, b, a)
             for r, g, b, a in img.get_flattened_data()]
    img.putdata(datos)
    return img


def pegar_ancho(base, img, ancho, y):
    img = img.convert('RGBA')
    alto = round(img.height * ancho / img.width)
    img = img.resize((ancho, alto), Image.LANCZOS)
    base.paste(img, ((base.width - ancho) // 2, y), img)
    return alto


def guardar(clave, portada, logo):
    os.makedirs(os.path.join(ARTE, clave), exist_ok=True)
    portada.save(os.path.join(ARTE, clave, 'library_600x900.jpg'), quality=90)
    logo.save(os.path.join(ARTE, clave, 'logo.png'))


# Minecraft: logo y creeper de la pantalla de inicio del launcher instalado
splash = Image.open(r'C:\XboxGames\Minecraft Launcher\Content\SplashScreen.png').convert('RGB')
fondo_splash = splash.getpixel((20, 20))
logo = sin_fondo(splash.crop((440, 90, 1480, 285)), fondo_splash)
creeper = splash.crop((635, 330, 1285, 980))
p = degradado((24, 24, 24), (22, 44, 20))
pegar_ancho(p, logo, 520, 140)
pegar_ancho(p, creeper, 330, 430)
guardar('minecraft', p, logo)

# Hytale y Fortnite: logo oficial (Wikipedia) sobre un degradado
for clave, archivo, arriba, abajo, ancho in (('hytale', 'hytale_logo.png', (20, 58, 102), (6, 16, 34), 470),
                                              ('fortnite', 'fortnite_logo.png', (66, 38, 160), (12, 20, 64), 500)):
    logo = Image.open(os.path.join(ARTE, '_web', archivo)).convert('RGBA')
    if clave == 'fortnite':   # el logo viene negro: se pasa a blanco conservando la transparencia
        blanco = Image.new('RGBA', logo.size, (255, 255, 255, 255))
        blanco.putalpha(logo.getchannel('A'))
        logo = blanco
    p = degradado(arriba, abajo)
    alto = round(logo.height * ancho / logo.width)
    pegar_ancho(p, logo, ancho, (900 - alto) // 2)
    guardar(clave, p, logo)
print('listo')
