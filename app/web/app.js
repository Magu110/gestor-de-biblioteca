/* Gestor de biblioteca: el arranque. Va ultimo: la apertura mide el encabezado ya armado, y la primera carga
   de juegos usa funciones de todos los archivos. */
'use strict';

$('#destacado').innerHTML = `<div class="cargando">Buscando tus juegos…</div>`;
const primeraCarga = cargar(false, true);
let avisarFinIntro; const finIntro = new Promise(r => { avisarFinIntro = r; });   // la bienvenida espera a que termine
cargarMusica(true);   // en paralelo: la musica no espera a que se detecten los juegos (arranca durante la intro)
primeraCarga.then(() => {
  const [id, pestana] = decodeURIComponent(location.hash.slice(1)).split('/');   // ej. #minecraft/mods
  if (id) abrirFicha(id, pestana || null);
  else if (!localStorage.bienvenidaVista) finIntro.then(() => setTimeout(abrirBienvenida, MENOS_MOVIMIENTO ? 300 : 400));   // despues de la apertura
});

// la apertura, "reactor" (22/12): la app arranca toda apagada en su lugar y se prende de a poco. Dos tiempos (los
// titileos y demoras estan en estilo.css):
//  1) html.rx-va: el logo titila como un tubo que cuesta arrancar y agarra el color (1,9 s).
//  2) html.rx-abre: la barra, el panel (con la linea de luz) y el resto (1,7 s).
// Entre los dos, si los juegos o la musica todavia no estan, la espera (html.rx-espera, 23/12): un riel de luz con los
// tres pasos de verdad (musica, biblioteca, portadas), el tema que ya suena, consejos que rotan y el logo respirando.
// Como mucho ESPERA_MAX; si todo estaba listo, no se ve. Tocandola se saltea.
const ESPERA_MAX = 14000;
const CONSEJOS = [
  'Ctrl+K busca cualquier juego de tu biblioteca.',
  'Tocá el logo para el modo histórico: lo que más jugaste y lo que mejor puntuaste.',
  'El amanecer al lado de un tema lo suma a la música que suena al abrir.',
  'En la ficha de cada juego están sus partidas, respaldos, mods y capturas.',
  'La tuerca de arriba elige cómo se respaldan tus partidas.',
  ...(window.__TAURI__ ? ['Ctrl+Alt+M pone la música en una ventanita encima del juego.', 'Ctrl+Alt+J trae Save Room desde cualquier lado.'] : []),
];
// la pared de la espera: miniaturas de tus juegos guardadas en el navegador (localStorage.introTapas). Las tapas del
// servidor no sirven ahi: cada una espera a que se detecten los juegos. Se renuevan una vez por dia, ya abierta la app.
function guardarTapasIntro() {
  if (localStorage.introTapasDia === new Date().toDateString()) return;
  const js = (estado.juegos || []).filter(j => j.arte?.portada).sort((a, b) => (b.ultima_vez || 0) - (a.ultima_vez || 0)).slice(0, 21);
  if (js.length < 6) return;
  const lienzo = Object.assign(document.createElement('canvas'), { width: 110, height: 165 }), ctx = lienzo.getContext('2d');
  Promise.all(js.map(j => new Promise(ok => {
    const im = new Image();
    im.onload = () => { try { ctx.drawImage(im, 0, 0, 110, 165); ok(lienzo.toDataURL('image/jpeg', .6)); } catch { ok(null); } };
    im.onerror = () => ok(null);
    im.src = urlArte(j, 'portada');
  }))).then(l => {
    l = l.filter(Boolean);
    try { if (l.length >= 6) { localStorage.introTapas = JSON.stringify(l); localStorage.introTapasDia = new Date().toDateString(); } } catch { }
  });
}
finIntro.then(() => primeraCarga).then(() => setTimeout(guardarTapasIntro, 6000));
function paredDeTapas() {
  let l; try { l = JSON.parse(localStorage.introTapas || '[]'); } catch { l = []; }
  if (l.length < 6) return '';
  const fila = (k, n) => { const t = Array.from({ length: n }, (_, i) => l[(i * 3 + k * 5) % l.length]); const html = t.map(u => `<img src="${u}" alt="">`).join('');
    return `<div class="rx-fila" style="--v:${[70, 95, 80][k]}s;--dir:${k % 2 ? 'reverse' : 'normal'}"><div>${html}${html}</div></div>`; };
  return `<div class="rx-pared">${fila(0, 14)}${fila(1, 14)}${fila(2, 14)}</div>`;
}
// la portada del panel ya dibujada (o no hay): asi lo que se prende es lo de verdad
function portadaLista() {
  const img = $('#destacado img');
  return img ? Promise.race([img.decode().catch(() => { }), new Promise(r => setTimeout(r, 2500))]) : Promise.resolve();
}
async function intro(otraVez) {
  const h = document.documentElement;
  if (otraVez) {   // la app de Tauri volvio de estar escondida: se apaga y se vuelve a prender
    if ($('#intro') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    h.classList.remove('sin-intro', 'rx-abre');
    h.classList.add('reactor');
    document.body.insertAdjacentHTML('afterbegin', '<div id="intro" aria-hidden="true"></div>');
  }
  const caja = $('#intro'); if (!caja) return avisarFinIntro();
  if (h.classList.contains('sin-intro') || MENOS_MOVIMIENTO) { h.classList.remove('reactor'); avisarFinIntro(); return caja.remove(); }
  sessionStorage.introVista = 1;
  prepararSonido();   // sonidos.js: el audio se despierta ya, asi los sonidos salen justo con la animacion
  let hecho = false, reloj = 0, rotar = 0;
  const sacar = () => { if (hecho) return; hecho = true; clearTimeout(reloj); clearInterval(rotar); callarEspera(); h.classList.remove('reactor', 'rx-va', 'rx-espera', 'rx-abre'); caja.remove(); avisarFinIntro(); };
  caja.addEventListener('click', () => { if (hecho) return; callarSonido(); clearInterval(rotar); h.classList.remove('reactor', 'rx-va', 'rx-espera', 'rx-abre'); caja.classList.add('fuera'); setTimeout(sacar, 320); });
  const espera = ms => new Promise(r => setTimeout(r, ms));
  // lo que se espera, cada cosa por su lado (asi la espera marca cada paso cuando se cumple)
  const juegosListos = primeraCarga.catch(() => { });
  const pasos = {
    musica: musicaLista,
    juegos: juegosListos,
    portadas: juegosListos.then(portadaLista),
  };
  const todo = Promise.all(Object.values(pasos));
  let listo = false; todo.then(() => { listo = true; });

  await Promise.race([document.fonts.ready, espera(600)]).catch(() => { });
  await espera(otraVez ? 0 : 150);   // un instante a oscuras antes del primer chispazo
  if (hecho) return;
  h.classList.add('rx-va');   // 1) el logo
  sonidoLogo();
  await espera(1350);
  if (hecho) return;

  if (!listo) {   // 2) la espera
    caja.insertAdjacentHTML('beforeend', paredDeTapas() + `<div class="rx-carga">
      <div class="rx-riel"><i></i></div>
      <ol class="rx-pasos"><li data-paso="musica">Música</li><li data-paso="juegos">Biblioteca</li><li data-paso="portadas">Portadas</li></ol>
      <p class="rx-dato" aria-live="polite"></p>
      <p class="rx-consejo"></p></div>`);
    const carga = caja.querySelector('.rx-carga');
    caja.style.setProperty('--rx-c', getComputedStyle($('.marca') || h).getPropertyValue('--m1').trim() || '#6f8fe0');
    h.classList.add('rx-espera');
    sonidoEspera();
    let hechos = 0;
    const dato = t => { const p = carga.querySelector('.rx-dato'); p.classList.remove('rx-entra'); void p.offsetWidth; p.textContent = t; p.classList.add('rx-entra'); };
    for (const [k, pr] of Object.entries(pasos)) pr.then(x => {
      if (hecho) return;
      const li = carga.querySelector(`[data-paso="${k}"]`); if (li.classList.contains('si')) return;
      li.classList.add('si'); hechos++;
      carga.style.setProperty('--p', hechos / 3);
      sonidoPaso(hechos);
      if (k === 'musica' && x?.titulo) dato('♪ ' + x.titulo);
      if (k === 'juegos' && estado.juegos?.length) dato(`${estado.juegos.length} juegos en tu biblioteca`);
    });
    // consejos que rotan (arranca por uno al azar)
    let c = Math.floor(Math.random() * CONSEJOS.length);
    const consejo = () => { const p = carga.querySelector('.rx-consejo'); p.classList.remove('rx-entra'); void p.offsetWidth; p.textContent = CONSEJOS[c++ % CONSEJOS.length]; p.classList.add('rx-entra'); };
    const t0 = Date.now();
    // en la pared, cada tanto se prende una tapa (con el pulso del logo)
    const pared = caja.querySelector('.rx-pared');
    if (pared) {
      const prender = () => { if (hecho || !h.classList.contains('rx-espera')) return; const ims = [...pared.querySelectorAll('img')].filter(i => { const r = i.getBoundingClientRect(); return r.right > 0 && r.left < innerWidth; });
        const im = ims[Math.floor(Math.random() * ims.length)]; if (im) { im.classList.remove('prende'); void im.offsetWidth; im.classList.add('prende'); } setTimeout(prender, 550 + Math.random() * 500); };
      setTimeout(prender, 500);
    }
    setTimeout(() => { if (!hecho && !listo) { consejo(); rotar = setInterval(consejo, 3600); } }, 1200);   // si tarda, que haya algo para leer
    await Promise.race([todo, espera(ESPERA_MAX)]);
    await espera(Math.max(0, 900 - (Date.now() - t0)));   // que no sea un parpadeo
    if (hecho) return;
    clearInterval(rotar);
    carga.classList.add('rx-se-va'); pared?.classList.add('rx-se-va');
    callarEspera();
    await espera(380);
    if (hecho) return;
    h.classList.remove('rx-espera');
  }

  // 3) la apertura: las tapas se miden ahora, con el panel ya armado
  tapasOscuras(caja);   // encabezado.js: el panel y el resto, que se apagan por separado
  caja.querySelector('.rx-resto').addEventListener('animationend', sacar);
  caja.classList.add('rx-armado');
  h.classList.add('rx-abre');
  sonidoAbre();
  reloj = setTimeout(sacar, 3300);   // de respaldo (dura 1,7 s)
}
intro();
if (window.__TAURI__?.event) window.__TAURI__.event.listen('mostrada', () => intro(true));
