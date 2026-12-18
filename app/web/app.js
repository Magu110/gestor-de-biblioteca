/* Gestor de biblioteca: el arranque. Va ultimo: la apertura mide el encabezado ya armado, y la primera carga
   de juegos usa funciones de todos los archivos. */
'use strict';

$('#destacado').innerHTML = `<div class="cargando">Buscando tus juegos…</div>`;
cargar(false, true).then(() => {
  const [id, pestana] = decodeURIComponent(location.hash.slice(1)).split('/');   // ej. #minecraft/mods
  if (id) abrirFicha(id, pestana || 'resumen');
  else if (!localStorage.bienvenidaVista) setTimeout(abrirBienvenida, MENOS_MOVIMIENTO ? 300 : 3400);   // despues de la apertura
});

// la apertura: una animacion corta (2,2 s) la primera vez que se abre la app en la sesion. Termina con el logo
// en el lugar del encabezado y se funde con la app. Tocandola se saltea.
async function intro(otraVez) {
  if (otraVez) {   // la app de Tauri volvio de estar escondida: la caja se arma de nuevo
    if ($('#intro') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    document.documentElement.classList.remove('sin-intro');
    document.body.insertAdjacentHTML('afterbegin', '<div id="intro" aria-hidden="true"></div>');
  }
  const caja = $('#intro'); if (!caja) return;
  if (document.documentElement.classList.contains('sin-intro')) return caja.remove();
  sessionStorage.introVista = 1;
  try {
    const claro = document.documentElement.classList.contains('claro');
    let svg = await (await fetch(claro ? '/web/intro-claro.svg' : '/web/intro.svg')).text();
    const W = caja.clientWidth || innerWidth, H = caja.clientHeight || innerHeight, dx = W / 2 - 960, dy = H / 2 - 540;   // sin la barra de desplazamiento (innerWidth la cuenta y el SVG quedaba achicado)
    // el logo aterriza justo sobre el del encabezado (que cambia con el ancho de la ventana): el marco del logo del SVG mide 951 x 215
    await Promise.all([document.fonts.load('700 23px Unbounded'), document.fonts.ready]).catch(() => { });   // fonts.ready solo no alcanza si la letra todavia no se pidio
    // con la letra definitiva: antes la barra mide distinto y el logo caia corrido
    const m = $('.barra .marca')?.getBoundingClientRect(), b = $('.barra')?.getBoundingClientRect();
    // el marco del logo del SVG mide 951 x 215 por fuera (941 + el trazo de 10) y su borde izquierdo esta en x = -83
    const k = m?.width ? m.width / 951 : 0.205;
    const fin = m?.width ? `translate(${(m.left + 83 * k).toFixed(1)}px,${(m.top + m.height / 2 - 49.5 * k).toFixed(1)}px) scale(${k.toFixed(4)})` : 'translate(73px,34.9px) scale(0.205)';
    const linea = b ? (b.bottom - .5).toFixed(1) : '90.5';
    // a tamaño real (asi el logo cae justo sobre el del encabezado) y con el centro en el medio de la ventana
    svg = svg.replace('viewBox="0 0 1920 1080"', `viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"`)
      .replace('<g transform="translate(160 40) scale(1.25)">', `<g transform="translate(${160 + dx} ${40 + dy}) scale(1.25)">`)
      .replace('translate(685.2px,505.4px)', `translate(${(685.2 + dx).toFixed(1)}px,${(505.4 + dy).toFixed(1)}px)`)
      .replace('d="M0 90.5H1920"', `d="M0 ${linea}H${W}"`)
      .replaceAll('translate(73px,34.9px) scale(0.205)', fin);
    // las tres cajas de la intro caen justo sobre las del encabezado: se miden las de verdad y se pasan a unidades del logo
    if (m?.width) {
      const tx = m.left + 83 * k, ty = m.top + m.height / 2 - 49.5 * k;
      [['translate(-369px,50px) rotate(-17deg)', '.mi-c'], ['translate(-267px,50px) rotate(15deg)', '.mi-b'], ['translate(-318px,50px) rotate(-2deg)', '.mi-a']].forEach(([viejo, sel]) => {
        const c = $('#marca-icono ' + sel); if (!c?.offsetWidth) return;
        const r = c.getBoundingClientRect(), ang = viejo.match(/rotate\(([-\d.]+)deg\)/)[1];
        const u = (r.left + r.width / 2 - tx) / k, v = (r.top + r.height / 2 - ty) / k, s = c.offsetWidth / (153 * k);
        svg = svg.replaceAll(viejo, `translate(${u.toFixed(1)}px,${v.toFixed(1)}px) rotate(${ang}deg) scale(${s.toFixed(3)})`);
      });
    }
    // al final el logo y las cajas de la intro se desvanecen junto con el fondo: debajo ya estan los del encabezado
    // (con el color del juego y sus portadas), asi el cambio es un fundido y no un salto
    svg = svg.replace('</style>', '.jg .w{animation-name:w,jgsale}@keyframes jgsale{0%,87%{opacity:1}to{opacity:0}}</style>');
    caja.innerHTML = svg; caja.classList.add('con-svg');
  } catch { return caja.remove(); }
  // se saca cuando termina el fundido del fondo (3,1 s); de respaldo, a los 3,3 s. Tocandola se saltea.
  let hecho = false;
  const sacar = () => { if (hecho) return; hecho = true; clearTimeout(reloj); caja.remove(); };
  const reloj = setTimeout(sacar, MENOS_MOVIMIENTO ? 250 : 3300);
  caja.querySelector('.bg')?.addEventListener('animationend', sacar);
  caja.addEventListener('click', () => { clearTimeout(reloj); caja.classList.add('fuera'); setTimeout(sacar, 320); });
}
intro();
if (window.__TAURI__?.event) window.__TAURI__.event.listen('mostrada', () => intro(true));
