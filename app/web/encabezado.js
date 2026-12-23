/* Gestor de biblioteca: el encabezado. La marca y su icono, el modo claro, la barra de la ventana e instalar como app. */
'use strict';

/* ---------- la marca: cada letra entra como las estrellas y hace una ola al pasarle el mouse ---------- */
function armarMarca() {
  const m = $('#btn-historico');
  const t = m.textContent.trim();
  m.setAttribute('aria-label', t + ': modo histórico');
  // 22/12, logo B (cartel gastado): SAVE en tinta, la R y la M del color del juego y las dos O de ROOM como casilleros
  // de partida. Las rayas dobles de arriba y abajo son ::before y ::after del boton
  const [a, b = ''] = t.toUpperCase().split(' ');
  const letra = (c, k, cls = '') => `<span class="letra${cls}" aria-hidden="true" style="--k:${k}"><span class="tinta">${c}</span></span>`;
  let k = 0;
  const fila = [...a].map(c => letra(c, k++)).join('') + '<span class="marca-hueco" aria-hidden="true"></span>'
    + [...b].map(c => c === 'O' ? `<span class="letra casillero" aria-hidden="true" style="--k:${k++}"><span class="slot"></span></span>` : letra(c, k++, ' acento')).join('');
  m.innerHTML = `<span class="marca-fila">${fila}</span>`;
  m.classList.add('partida');
  const ajustar = () => $$('.letra', m).forEach(l => {   // un solo degradado repartido entre todas las letras
    l.style.setProperty('--ancho', m.scrollWidth + 'px');
    l.style.setProperty('--x', -l.offsetLeft + 'px');
  });
  ajustar();
  document.fonts.ready.then(ajustar);
  setTimeout(() => m.classList.add('lista'), 1300);
  // calor: el brillo que recorre las letras se prende solo mientras pasa (1,7 s de cada 9 s), en el mismo momento que antes
  const quieto = matchMedia('(prefers-reduced-motion: reduce)');
  const brillar = () => {
    if (document.hidden || quieto.matches || LIVIANO || !m.classList.contains('lista') || m.classList.contains('historico')) return;   // liviano: sin brillo (se repinta en cada cuadro)
    $$('.tinta', m).forEach((t, k) => t.animate(
      [{ backgroundPosition: '100% 0, 0 0' }, { backgroundPosition: '0% 0, 0 0' }],
      { duration: 1260, delay: k * 70, easing: 'ease-in-out' }));
  };
  setTimeout(() => { brillar(); setInterval(brillar, 9000); }, 1300 + 1500 + 6480);
  // historico en neon: cada 2,6 s un haz de otro color recorre el cartel y prende las letras de a una (con un
  // titileo al arrancar) y se vuelven a apagar al tono de tubo apagado. Fuera del historico no hace nada.
  const NEON = ['#ff3fa4', '#3ee6ff', '#a6ff4d', '#ffb23e', '#b56bff', '#ff5b4d'];
  let tanda = 0, vueltas = 0;
  m.insertAdjacentHTML('beforeend', '<span class="marca-haz" aria-hidden="true"></span>');
  const neon = () => {
    if (document.hidden || quieto.matches || !m.classList.contains('historico') || document.documentElement.classList.contains('reactor')) return;
    if (LIVIANO && vueltas++ % 3) return;   // liviano: una tanda cada 7,8 s en vez de cada 2,6
    const c = NEON[tanda++ % NEON.length], off = getComputedStyle(m).getPropertyValue('--neon-off').trim() || '#4f4a6b';
    const vivo = `color-mix(in oklab, ${c} 72%, #fff)`, paso = 85;
    const piezas = $$('.letra', m);
    m.style.setProperty('--neon', c);
    piezas.forEach((l, k) => {
      const slot = l.querySelector('.slot'), el = slot || l.querySelector('.tinta');
      const prendido = slot ? { color: vivo, boxShadow: `0 0 6px ${c}, 0 0 14px ${c}` } : { color: vivo, textShadow: `0 0 2px ${c}, 0 0 3px ${c}` };
      const apagado = slot ? { color: off, boxShadow: `0 0 0 transparent, 0 0 0 transparent` } : { color: off, textShadow: `0 0 0 transparent, 0 0 0 transparent` };
      el.animate([apagado, { ...prendido, offset: .14 }, { ...apagado, offset: .2 }, { ...prendido, offset: .28 }, { ...prendido, offset: .6 }, apagado],
        { duration: 950, delay: k * paso, easing: 'linear' });
    });
    const ancho = m.offsetWidth, n = piezas.length * paso + 600;
    m.querySelector('.marca-haz').animate([{ transform: 'translateX(-3.4em)', opacity: 0 }, { opacity: 1, offset: .15 }, { opacity: 1, offset: .8 }, { transform: `translateX(${ancho}px)`, opacity: 0 }],
      { duration: n, easing: 'cubic-bezier(.45, 0, .55, 1)' });
    m.animate([{ '--neon-riel': off }, { '--neon-riel': c, offset: .45 }, { '--neon-riel': off }], { duration: n, easing: 'ease-in-out' });
  };
  setInterval(neon, 2600);
  m.addEventListener('mouseenter', () => {
    if (!m.classList.contains('lista') || m.classList.contains('ola')) return;
    m.classList.add('ola');
    setTimeout(() => m.classList.remove('ola'), 1100);
  });
}
armarMarca();
mostrarModo(false);

// una barra por disco: el del sistema y cada uno donde haya juegos (con un solo disco, como siempre)
const unidadDe = j => { const m = /^([a-z]):/i.exec(j.instalacion || ''); return m ? m[1].toUpperCase() + ':' : '/'; };
function pintarDisco(inst) {
  const lista = estado.discos?.length ? estado.discos : (estado.disco ? [{ unidad: 'C:', ...estado.disco }] : []);
  if (!lista.length) return;
  const varios = lista.length > 1;
  $('#disco').innerHTML = lista.map(d => barraDisco(d, varios ? inst.filter(j => unidadDe(j) === d.unidad) : inst, varios)).join('') +
    `<button type="button" class="boton fantasma chico disco-liberar" data-espacio title="Restos, cachés, respaldos viejos y videos pesados que se pueden mandar a la Papelera">${icono('papelera')} Liberar espacio</button>`;
}
function barraDisco(d, inst, varios) {
  const usado = d.total - d.libre;
  const orden = [...inst].filter(j => j.bytes).sort((a, b) => b.bytes - a.bytes);
  const grandes = orden.slice(0, 6), resto = orden.slice(6);
  const enJuegos = orden.reduce((s, j) => s + j.bytes, 0);
  const restoB = resto.reduce((s, j) => s + j.bytes, 0);
  const colores = ['#3ee6a8', '#38c6d9', '#4f9dff', '#7b84ff', '#a78bfa', '#c58af0'];
  const pct = b => (b / d.total * 100).toFixed(3) + '%';
  const segs = grandes.map((j, i) => `<span style="width:${pct(j.bytes)};background:${colores[i]}" title="${esc(j.nombre)}: ${peso(j.bytes)}"></span>`);
  if (restoB) segs.push(`<span style="width:${pct(restoB)};background:#5a6fb0" title="Otros ${resto.length} juegos: ${peso(restoB)}"></span>`);
  segs.push(`<span class="otros" style="width:${pct(Math.max(0, usado - enJuegos))}" title="Todo lo demás: ${peso(usado - enJuegos)}"></span>`);
  segs.push(`<span class="libre" style="width:${pct(d.libre)}" title="Libre: ${peso(d.libre)}"></span>`);
  const leyenda = grandes.map((j, i) => `<span><i style="background:${colores[i]}"></i>${esc(j.nombre)} ${peso(j.bytes)}</span>`).join('') +
    (restoB ? `<span><i style="background:#5a6fb0"></i>Otros ${resto.length} juegos ${peso(restoB)}</span>` : '') +
    `<span><i style="background:#2b3f72"></i>Todo lo demás</span>`;
  const nombre = d.unidad === '/' ? 'del disco' : `del disco ${esc(d.unidad)}`;
  return `<div class="disco-uno${varios ? ' varios' : ''}">
    <div class="disco-texto"><span>Los juegos ocupan <strong>${peso(enJuegos)}</strong> ${nombre}</span><span><strong>${peso(d.libre)}</strong> libres de ${peso(d.total)}</span></div>
    <div class="disco-barra" role="img" aria-label="Disco ${esc(d.unidad)}: juegos ${peso(enJuegos)}, libres ${peso(d.libre)} de ${peso(d.total)}">${segs.join('')}</div>
    <div class="disco-leyenda">${leyenda}</div></div>`;
}

function pintarSugerencias() {
  const s = estado.sugerencias;
  const el = $('#sugerencias');
  // 23/12: las que tienen archivos de partida se suman solas (servidor.py); aca quedan las dudosas, en un solo cartel
  // compacto. "Ahora no" lo esconde una semana (localStorage.sugPospuesto)
  const pospuesto = +localStorage.sugPospuesto || 0;
  el.hidden = !s.length || Date.now() - pospuesto < 7 * 864e5;
  if (el.hidden) return;
  const abierto = el.querySelector('details')?.open;
  el.innerHTML = `<h3>${s.length === 1 ? '¿Esta carpeta es de partidas?' : `Encontré ${s.length} carpetas que podrían ser partidas`}</h3>
    <p>Tienen el nombre de un juego tuyo, pero no sé si guardan partidas. Las que sumes entran en sus respaldos.</p>
    <div class="sug-botones"><button class="boton" data-sug-todas="aceptar-todas">${s.length === 1 ? 'Sí, sumala' : 'Sumar todas'}</button>
      <button class="boton fantasma" data-sug-todas="descartar-todas">${s.length === 1 ? 'No' : 'Ninguna'}</button>
      <button class="boton fantasma" data-sug-luego>Ahora no</button></div>
    ${s.length > 1 ? `<details${abierto ? ' open' : ''}><summary>Revisar una por una</summary>
    ${s.map((x, i) => `<div class="sugerencia"><b>${esc(x.nombre)}</b><code>${esc(x.ruta)}</code>
      <button class="boton chico" data-sug="aceptar" data-i="${i}">Sí</button>
      <button class="boton fantasma chico" data-sug="descartar" data-i="${i}">No</button></div>`).join('')}</details>` : `<p><code>${esc(s[0].ruta)}</code> (${esc(s[0].nombre)})</p>`}`;
}

// tolera siglas ("hk", "gtasa") y letras salteadas ("holow", "silksng") desde 4 letras
function coincide(nombre, q) {
  nombre = nombre.toLowerCase(); q = q.toLowerCase();
  if (nombre.includes(q)) return true;
  const sin = q.replace(/\s+/g, '');
  const iniciales = nombre.split(/[^a-z0-9]+/).filter(Boolean).map(w => w[0]).join('');
  if (iniciales.startsWith(sin)) return true;
  if (sin.length < 4) return false;
  let k = 0; for (const c of nombre) if (c === sin[k] && ++k === sin.length) return true;
  return false;
}

/* ---------- modo claro (rojos, rosados y naranjas) ---------- */
// el modo nuevo se abre como un circulo desde el boton del sol
function ponerClaro(si, desde = $('#btn-config')) {
  if (!document.startViewTransition || quieto.matches) return aplicarClaro(si);
  const r = desde.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const radio = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const h = document.documentElement;
  h.classList.add('vt-tema');
  const vt = document.startViewTransition(() => aplicarClaro(si));
  vt.ready.then(() => h.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radio}px at ${x}px ${y}px)`] },
    { duration: 650, easing: 'cubic-bezier(.2, .8, .2, 1)', pseudoElement: '::view-transition-new(root)' })).catch(() => { });
  vt.finished.finally(() => h.classList.remove('vt-tema'));
}
function aplicarClaro(si) {
  const h = document.documentElement;
  h.classList.add('cambiando-tema'); h.classList.toggle('claro', si);
  localStorage.modoClaro = si ? '1' : '0';
  document.querySelectorAll('[data-aspecto]').forEach(b => b.setAttribute('aria-pressed', (b.dataset.aspecto === 'claro') === si));   // los de Configuracion
  setTimeout(() => h.classList.remove('cambiando-tema'), 500);
  $('meta[name="theme-color"]')?.setAttribute('content', si ? '#f6f3ee' : '#0d1630');   // la barra de la ventana, del mismo color
}
if (document.documentElement.classList.contains('claro')) aplicarClaro(true);   // al abrir, sin el circulo

/* =====================================================================================
   La barra de arriba de la ventana. Abierta como ventana suelta del navegador, Windows le pone su barra
   con el titulo. Instalada como app de Brave (web\app.webmanifest, con window-controls-overlay), esa barra
   desaparece: el encabezado de la pagina pasa a ser la barra (se arrastra desde ahi) y los botones de
   minimizar, maximizar y cerrar quedan arriba a la derecha, sobre el mismo fondo.
   ===================================================================================== */
let ofertaApp = null;
addEventListener('beforeinstallprompt', ev => {
  ev.preventDefault();   // sin el cartel del navegador: lo ofrecemos con un aviso propio
  ofertaApp = ev;
});
addEventListener('appinstalled', () => { localStorage.ofertaApp = 9; });
// en la barra propia, el titulo de la ventana no se ve: el encabezado avisa si la ventana esta activa (atenua un poco si no)
if (navigator.windowControlsOverlay) {
  const marcarWco = () => document.body.classList.toggle('con-wco', navigator.windowControlsOverlay.visible);
  navigator.windowControlsOverlay.addEventListener('geometrychange', marcarWco);
  marcarWco();
}
addEventListener('blur', () => document.body.classList.add('ventana-inactiva'));
addEventListener('focus', () => document.body.classList.remove('ventana-inactiva'));

// ---------- instalar como app: en la ventana suelta Brave no lo ofrece, asi que se abre una pestaña comun para eso ----------
const pidioInstalar = new URLSearchParams(location.search).has('instalar');
const conBarraPropia = () => matchMedia('(display-mode: window-controls-overlay)').matches;
if (pidioInstalar) {
  history.replaceState(null, '', '/');
  musicaArrancada = true;   // esta pestaña es solo para instalar: sin musica de arranque
  const ofrecer = () => aviso('Tocá «Instalar» y aceptá: se abre la app sin la barra de Windows. Después podés cerrar esta pestaña.',
    { ms: 120000, accion: { texto: 'Instalar', fn: instalarApp } });
  if (ofertaApp) ofrecer(); else addEventListener('beforeinstallprompt', () => setTimeout(ofrecer, 100), { once: true });
}
async function instalarApp() {
  if (ofertaApp) {
    const r = await ofertaApp.prompt?.().then(() => ofertaApp.userChoice).catch(() => null);
    ofertaApp = null;
    if (r?.outcome === 'accepted') { aviso('Listo. Desde ahora el acceso directo la abre como app.', { ms: 10000 }); if (pidioInstalar) setTimeout(() => window.close(), 2500); }
    return;
  }
  try { await api('/api/ventana/instalar', {}); aviso('Se abrió Brave en una ventana común: tocá «Instalar» ahí.', { ms: 9000 }); }
  catch (e) { fallo(e); }
}
if (!window.__TAURI__ && !pidioInstalar && !conBarraPropia()) setTimeout(async () => {
  const v = await api('/api/ventana').catch(() => null); if (!v) return;
  const n = +(localStorage.ofertaApp || 0);
  if (!v.instalada && n < 3) {
    localStorage.ofertaApp = n + 1;
    aviso('¿Sacamos la barra de Windows de arriba? Instalada como app, el encabezado pasa a ser la barra de la ventana.', { ms: 15000, accion: { texto: 'Instalar', fn: instalarApp } });
  } else if (v.instalada && navigator.windowControlsOverlay && !navigator.windowControlsOverlay.visible && +(localStorage.ofertaFlecha || 0) < 2) {
    localStorage.ofertaFlecha = +(localStorage.ofertaFlecha || 0) + 1;
    aviso('Para esconder la barra de Windows: tocá una vez la flechita ˄ de arriba a la derecha.', { ms: 12000 });
  }
}, 2500);

// La marca: al lado, tres cajas de juego en abanico; adelante, la portada del juego que pasa por el destacado
// (cambia con un giro cuando cambia el juego). Tocandola se abre su ficha.
function marcaIcono() {
  let b = $('#marca-icono'); if (b) return b;
  $('.marca-caja').insertAdjacentHTML('beforebegin', `<button type="button" id="marca-icono" class="marca-icono" aria-label="Ver la ficha del juego">
    <span class="mi-caja mi-c"></span><span class="mi-caja mi-b"></span><span class="mi-caja mi-a"></span></button>`);
  return $('#marca-icono');
}
const tapaCaja = j => !j ? '' : j.arte?.portada ? `url('${urlArte(j, 'portada')}')`
  : `linear-gradient(160deg, hsl(${tono(j.nombre)} 55% 45%), hsl(${tono(j.nombre)} 50% 16%))`;
function pintarIcono(j) {
  const b = marcaIcono(); if (!j) return;
  b.dataset.ficha = j.id; b.title = 'Ver la ficha de ' + j.nombre; b.setAttribute('aria-label', b.title);
  const ids = rot.ids || [], k = Math.max(0, ids.indexOf(j.id));
  const atras = [1, 2].map(d => estado.juegos.find(x => x.id === ids[(k + d) % (ids.length || 1)]) || j);
  const [c, bb, a] = $$('.mi-caja', b);
  const poner = () => { a.style.backgroundImage = tapaCaja(j); bb.style.backgroundImage = tapaCaja(atras[0]); c.style.backgroundImage = tapaCaja(atras[1]); };
  if (!a.style.backgroundImage || MENOS_MOVIMIENTO) return poner();
  a.classList.remove('gira'); void a.offsetWidth; a.classList.add('gira');
  clearTimeout(b._giro); b._giro = setTimeout(poner, 300);   // la tapa cambia justo cuando la caja esta de canto
}
marcaIcono();

// 16/12: dentro de la ventana de Tauri no hay barra de Windows: el encabezado hace de barra y estos son sus botones
if (window.__TAURI__) (() => {
  document.documentElement.classList.add('tauri');
  const v = window.__TAURI__.window.getCurrentWindow();
  const svg = d => `<svg viewBox="0 0 11 11" aria-hidden="true">${d}</svg>`;
  document.body.insertAdjacentHTML('beforeend', `<div class="ventana-botones">
    <button type="button" data-ventana="min" title="Minimizar" aria-label="Minimizar">${svg('<path d="M0 5.5h11"/>')}</button>
    <button type="button" data-ventana="max" title="Maximizar" aria-label="Maximizar">${svg('<rect x="1" y="1" width="9" height="9" rx="2"/>')}</button>
    <button type="button" data-ventana="cerrar" title="Cerrar (queda junto al reloj). Dos toques: salir del todo" aria-label="Cerrar">${svg('<path d="M0 0l11 11M11 0L0 11"/>')}</button></div>`);
  // la ayuda y el modo claro van en la misma pastilla, primero y separados por una rayita (17/12; la ayuda, 18/12)
  const pastilla = document.querySelector('.ventana-botones'), claro = $('#btn-config'), ayuda = $('#btn-ayuda');
  if (claro) { pastilla.prepend(claro, Object.assign(document.createElement('span'), { className: 'ventana-sep' })); }
  if (ayuda) pastilla.prepend(ayuda);
  const versiones = $('#btn-versiones');   // Actualizaciones (19/12), antes de la ayuda
  if (versiones) pastilla.prepend(versiones);
  // la X: un toque esconde la ventana junto al reloj (la musica sigue); dos toques seguidos salen del todo.
  // El toque solo espera un instante por si llega el segundo.
  let toqueCerrar = null;
  document.querySelector('.ventana-botones').addEventListener('click', e => {
    const q = e.target.closest('[data-ventana]')?.dataset.ventana;
    if (q === 'min') v.minimize(); else if (q === 'max') v.toggleMaximize();
    else if (q === 'cerrar') {
      if (toqueCerrar) { clearTimeout(toqueCerrar); toqueCerrar = null; despedirse(true).then(() => window.__TAURI__.event.emit('salir')); }
      else toqueCerrar = setTimeout(() => { toqueCerrar = null; despedirse(false).then(() => { estabaEscondida = true; v.close(); setTimeout(reencender, 350); }); }, 280);
    }
  });
  // arrastrar desde lo libre del encabezado (no desde botones, buscador ni menus); doble clic maximiza
  const libre = e => e.button === 0 && !e.target.closest('button, input, a, label, select, [role="button"], .resultados, .anuncio-tema');
  const barra = document.querySelector('.barra');
  barra.addEventListener('mousedown', e => { if (libre(e)) { e.detail === 2 ? v.toggleMaximize() : v.startDragging(); } });
})();
// la pastilla de la ventana a la altura de los botones del encabezado (el buscador); las fichas arrancan debajo
if (window.__TAURI__) (() => {
  const alinear = () => {
    const ref = $('.barra .buscador')?.getBoundingClientRect(), p = $('.ventana-botones');
    if (!ref?.height || !p) return;
    const top = Math.max(6, Math.round(ref.top + ref.height / 2 - p.offsetHeight / 2));
    p.style.top = top + 'px';
    document.documentElement.style.setProperty('--tauri-alto', top + p.offsetHeight + 8 + 'px');
  };
  alinear(); addEventListener('resize', alinear); document.fonts.ready.then(alinear);
})();

// 16/12: avisos de Windows (solo en la app de Tauri y si la ventana no esta al frente: si esta, alcanza el aviso de la pagina)
function avisoWindows(titulo, texto) {
  const n = window.__TAURI__?.notification;
  if (!n || (!document.hidden && document.hasFocus())) return;
  n.isPermissionGranted().then(si => si || n.requestPermission().then(p => p === 'granted'))
    .then(si => { if (si) n.sendNotification({ title: titulo, body: texto }); }).catch(() => { });
}
// el menu del icono junto al reloj: musica y "Jugar a lo ultimo"
if (window.__TAURI__?.event) window.__TAURI__.event.listen('bandeja', ({ payload }) => {
  if (payload === 'play') return rep.disco ? controlReproductor('play') : (typeof playFondo === 'function' && playFondo());
  if (payload === 'sig') return rep.disco && controlReproductor('sig');
  if (payload === 'jugar') {
    const j = estado.juegos.filter(x => x.instalado).sort((a, b) => (b.ultima_vez || 0) - (a.ultima_vez || 0))[0];
    if (!j) return;
    if (localStorage.pausaAlJugar !== '0') { if (!audio.paused && rep.disco) pausaJuego = Date.now(); audio.pause(); }
    api('/api/abrir', { id: j.id }).then(r => avisoWindows('Abriendo ' + j.nombre, r?.respaldo ? 'Antes guardé un respaldo de tus partidas.' : '¡A jugar!')).catch(fallo);
  }
});

/* ---------- 17/12: tirar desde arriba de todo ----------
   Con la pagina arriba de todo, seguir subiendo (dos dedos en el touchpad o la ruedita) abre un espacio arriba
   del encabezado con las tres cajas del logo. Soltando: un tiron corto actualiza la lista; uno largo prende o
   apaga el modo historico (que muestra "Tus numeros"). Para que el envion de venir subiendo no lo dispare,
   el tiron arranca con un gesto nuevo: despues de una pausa de 300 ms sin rueda. */
(() => {
  const UNO = 70, DOS = 150, MAX = 190;
  // la escena es la de Claude Design (marca/sr-tiron.html): 46 cajas en una repisa y los ultimos diez años debajo
  const cajas = Array.from({ length: 46 }, (_, k) => `<span style="--i:${Math.max(0, k - 10)}"><b></b></span>`).join('');
  const hoy = new Date().getFullYear();
  const anios = Array.from({ length: 10 }, (_, k) => `<u style="left:${4 + k * 228}px">${hoy - 9 + k}</u>`).join('');
  document.body.insertAdjacentHTML('afterbegin', `<div id="tiron" class="sr-tiron${MENOS_MOVIMIENTO ? ' sr-quieto' : ''}" aria-hidden="true"><div class="sr-escena">
    <div class="sr-pasado"></div>
    <div class="sr-titulo"><span class="ida"><b>HISTÓRICO</b><i>así jugabas antes</i></span><span class="vuelta"><b>HOY</b><i>de vuelta al presente</i></span></div>
    <div class="sr-repisa"></div>
    <div class="sr-fila"><div class="sr-cinta">${cajas}<div class="sr-anios">${anios}</div></div></div>
    <div class="sr-lector"></div>
    <div class="sr-texto">
      <p class="t0"><strong>Tirá para actualizar</strong><em>o seguí tirando para viajar al pasado</em></p>
      <p class="t1"><strong>Soltá para actualizar</strong><em>buscamos juegos nuevos en tus tiendas</em></p>
      <p class="t2"><strong>Soltá para el modo histórico</strong><em>tus juegos de antes, año por año</em></p>
      <p class="t3"><strong>Soltá para volver al presente</strong><em>salís del modo histórico</em></p>
      <p class="tc"><strong>Actualizando la lista…</strong><em>revisando Steam, Xbox, Epic y GOG</em></p>
    </div></div></div>`);
  const el = $('#tiron'), raiz = document.documentElement;
  let d = 0, tirando = false, ultimo = 0, fin = null, ocupado = false;
  const etapa = () => d >= DOS ? 'dos' : d >= UNO ? 'uno' : '';
  const pintar = () => {
    raiz.style.setProperty('--tiron', d.toFixed(1) + 'px');
    raiz.style.setProperty('--tiron-p', Math.min(1, d / MAX).toFixed(3));   // el segundo escalon (150) cae justo donde termina el viaje al pasado
    const e = etapa();
    el.dataset.etapa = e;
    el.dataset.historico = estado.historico ? 'si' : '';
    if (ocupado) el.dataset.estado = 'cargando'; else delete el.dataset.estado;
  };
  const cerrar = () => {
    d = 0; tirando = false; pintar();
    raiz.classList.add('tiron-vuelve'); raiz.classList.remove('tirando');
    setTimeout(() => raiz.classList.remove('tiron-vuelve'), 400);
  };
  const soltar = async () => {
    const e = etapa();
    if (e === 'dos') { cerrar(); return cambiarModo(); }
    if (e !== 'uno') return cerrar();
    // actualizando: queda abierto un poco, con las cajas saltando, hasta que termina
    ocupado = true; tirando = false; d = 64; raiz.classList.add('tiron-vuelve', 'tiron-cargando'); pintar();
    try { await actualizarLista(); } catch (err) { fallo(err); }
    ocupado = false; raiz.classList.remove('tiron-cargando'); cerrar();
  };
  const hayEncima = () => !$('#ficha').hidden || !$('#musica').hidden || document.querySelector('dialog[open]') || $('#intro');
  addEventListener('wheel', ev => {
    const ahora = performance.now(), pausa = ahora - ultimo; ultimo = ahora;
    if (ocupado || ev.ctrlKey || scrollY > 0 || hayEncima()) return;
    if (ev.target.closest?.('.resultados, .reproductor, select, textarea')) return;
    if (!tirando) {
      if (ev.deltaY >= 0 || pausa < 300) return;   // gesto nuevo, hacia arriba
      tirando = true; raiz.classList.add('tirando'); raiz.classList.remove('tiron-vuelve');
    }
    ev.preventDefault();
    d = Math.max(0, Math.min(MAX, d - ev.deltaY * (ev.deltaMode ? 16 : 1) * (d < DOS ? .45 : .2)));
    pintar();
    clearTimeout(fin); fin = setTimeout(soltar, 170);
    if (!d) { clearTimeout(fin); cerrar(); }
  }, { passive: false });
  pintar();
})();

/* ---------- 22/12: el overlay de la música (Ctrl + Alt + M) ----------
   Es una ventanita aparte de Tauri (web/overlay.html), encima del juego y sin tomar el foco. No reproduce nada: esta
   ventana le manda el estado ("musica-estado") cuando algo cambia y atiende sus botones ("overlay-control").
   Si estás jugando (Save Room ve el juego abierto) y cambia el tema, se muestra sola unos segundos ("overlay-auto"). */
// lo que suena, para el overlay y el widget de la Game Bar (null si no suena nada)
function estadoMusica() {
  const x = rep.disco && discoPorId(rep.disco), t = x?.formatos[rep.formato]?.[rep.i];
  if (!t) return null;
  const local = x.tapa && !String(x.id).startsWith('sp:') && !String(x.id).startsWith('yt:');
  return {
    tema: (rep.yt && ytCapActual()?.titulo) || t.titulo,
    quien: x.yt || x.sp ? subAhora(x) : (t.artista || x.corto || ''),
    desde: rep.sp ? 'Spotify' : rep.yt ? (x.ytm ? 'YouTube Music' : 'YouTube') : 'Tu música',
    fuente: rep.sp ? 'spotify' : rep.yt ? 'youtube' : 'local',
    tapa: x.tapa ? new URL(urlTapaDisco(x.id), location.href).href : null,
    tapa_id: local ? x.id : null,
    tapa_web: x.tapa && !local ? urlTapaDisco(x.id) : null,
    pausado: audio.paused, pos: posicionReal(), dura: audio.duration || 0, volumen: +$('#rep-volumen').value,
  };
}
// una orden que llega de afuera (overlay o widget): play/pausa, siguiente, anterior o volumen
function ordenMusica(p) {
  if (p?.que === 'ir') { const s = +p.v; if (rep.disco && audio.duration && s >= 0) saltarA(Math.min(s, audio.duration - 0.5)); return; }
  if (p?.que === 'volumen') return ponerVolumen(Math.max(0, Math.min(100, Math.round(+p.v || 0))));
  if (p?.que === 'play' && !rep.disco) return typeof playFondo === 'function' && playFondo();
  if (['play', 'sig', 'ant'].includes(p?.que) && rep.disco) controlReproductor(p.que);
}

if (window.__TAURI__?.event) (() => {
  const ev = window.__TAURI__.event;
  let ultimo = null, ultimoTema = null;
  function mandar() {
    const e = estadoMusica();
    ultimo = JSON.stringify([e?.tema, e?.pausado, Math.round(e?.dura || 0)]);
    ev.emit('musica-estado', e);
    // cambió el tema mientras jugás (el juego al frente): el overlay aparece solo
    if (e && !e.pausado && ultimoTema && e.tema !== ultimoTema && estado.jugando?.length && !document.hasFocus() && localStorage.overlayAuto !== '0') ev.emit('overlay-auto');
    if (e) ultimoTema = e.tema;
  }
  ev.listen('overlay-pedir', mandar);
  ev.listen('overlay-control', ({ payload: p }) => ordenMusica(p));
  ['play', 'pause', 'seeked', 'loadedmetadata', 'ended'].forEach(t => audio.addEventListener(t, () => setTimeout(mandar, 60)));
  // YouTube y Spotify no siempre avisan el cambio de tema con un evento propio: se mira en el avance
  audio.addEventListener('timeupdate', () => {
    const e = estadoMusica();
    if (JSON.stringify([e?.tema, e?.pausado, Math.round(e?.dura || 0)]) !== ultimo) mandar();
  });
})();

/* ---------- 22/12: el widget de la Xbox Game Bar (gamebar/) ----------
   El widget le pregunta al servidor; el servidor sabe lo que suena porque esta pagina se lo cuenta. Sin el widget
   abierto: un aviso cuando cambia algo y otro cada 4 s (asi se entera enseguida si alguien lo abre). Con el widget
   abierto (el servidor lo dice en la respuesta): cada segundo, para que la barra avance y sus ordenes lleguen rapido. */
(() => {
  let activo = false, ultimo = '', mandando = false;
  const clave = e => JSON.stringify([e?.tema, e?.pausado, Math.round(e?.dura || 0), e?.volumen]);
  async function contar() {
    if (mandando) return;
    const e = estadoMusica();
    mandando = true; ultimo = clave(e);
    try {
      const r = await api('/api/widget/estado', { estado: e });
      activo = !!r.widget;
      if (r.ordenes?.length) { r.ordenes.forEach(ordenMusica); setTimeout(contar, 200); }
    } catch { } finally { mandando = false; }
  }
  // un cambio de tema, pausa o volumen se cuenta en el momento
  ['play', 'pause', 'seeked', 'loadedmetadata', 'ended', 'volumechange', 'timeupdate'].forEach(t => audio.addEventListener(t, () => { if (clave(estadoMusica()) !== ultimo) contar(); }));
  (function vuelta() { contar(); setTimeout(vuelta, activo ? 1000 : 4000); })();
  // con el widget abierto queda una pregunta esperando sus ordenes: el servidor la contesta apenas tocás un boton
  let esperando = false;
  (async function escuchar() {
    if (activo && !esperando) {
      esperando = true;
      try {
        const r = await api('/api/widget/ordenes', { esperar: 20 });
        activo = !!r.widget;
        if (r.ordenes?.length) { r.ordenes.forEach(ordenMusica); setTimeout(contar, 120); }
      } catch { await new Promise(h => setTimeout(h, 2000)); }
      esperando = false;
      return escuchar();
    }
    setTimeout(escuchar, 500);
  })();
})();

/* ---------- despedidas (22/12) ----------
   Cerrar la ventana (queda junto al reloj): 0,2 s. Salir del todo (doble toque en la X o "Salir" del icono): 1,2 s
   con la neblina y el logo. Solo CSS y solo en ese momento: no gasta nada mientras la app esta abierta.
   Con menos movimiento no hay animacion. */
function despedirse(deVerdad) {
  if (MENOS_MOVIMIENTO || document.hidden) return Promise.resolve();
  const h = document.documentElement;
  if (!deVerdad) {
    h.classList.add('chau-suave');
    sonidoChau();
    return new Promise(r => setTimeout(r, 210));
  }
  // 22/12 (noche): salir del todo es el reactor al reves. Se apaga el resto, el panel (la linea de luz sube), la
  // barra y el icono; el logo pierde el color y sus letras se apagan titilando de derecha a izquierda. 1,6 s
  if ($('#despedida')) return new Promise(r => setTimeout(r, 1600));
  const d = Object.assign(document.createElement('div'), { id: 'despedida', className: 'apagar' });
  d.setAttribute('aria-hidden', 'true');
  scrollTo(0, 0);
  document.body.append(d);
  tapasOscuras(d);
  h.classList.add('rx-sale');
  sonidoOutro();   // sonidos.js
  return new Promise(r => setTimeout(r, 1600));
}
// las tapas oscuras de la intro y de la salida: el panel del juego y todo lo demas (un recorte con agujero), que se
// prenden o apagan por separado. Van debajo de la barra (z 19): el encabezado se apaga solo, con sus clases
function tapasOscuras(caja) {
  const W = caja.clientWidth || innerWidth, H = caja.clientHeight || innerHeight;
  const p = $('#destacado')?.getBoundingClientRect();
  const l = Math.floor(Math.max(0, p?.left || 0)), t = Math.floor(Math.max(0, p?.top || 0));
  const r = Math.ceil(Math.min(W, p?.right || 0)), b = Math.ceil(Math.min(H, p?.bottom || 0));
  const hayPanel = r - l > 40 && b - t > 40;
  caja.style.setProperty('--rx-c', getComputedStyle($('.marca') || document.documentElement).getPropertyValue('--m1').trim() || '#6f8fe0');
  caja.innerHTML = (hayPanel ? `<div class="rx-pieza rx-panel" style="left:${l}px;top:${t}px;width:${r - l}px;height:${b - t}px"></div>`
    + `<div class="rx-linea" style="left:${l}px;top:${t}px;width:${r - l}px;--h:${b - t}px"></div>` : '')
    + `<div class="rx-pieza rx-resto" style="inset:0${hayPanel ? `;clip-path:path(evenodd,'M0 0H${W}V${H}H0Z M${l + 1} ${t + 1}H${r - 1}V${b - 1}H${l + 1}Z')` : ''}"></div>`;
}
// el apagado de la despedida corta se saca ni bien la ventana queda escondida (y de nuevo al volver, por las dudas):
// antes quedaba puesto y al traer la ventana se veia vacia
const reencender = () => { document.documentElement.classList.remove('chau-suave'); if (!$('#despedida')) document.documentElement.classList.remove('rx-sale'); };
// la entrada corta (23/12): el par de la despedida corta. Cuando la ventana vuelve de estar escondida (la X, el icono
// junto al reloj o Ctrl+Alt+J; no al volver de minimizada) se prende en 0,35 s con un destello del logo. Si en
// Configuracion esta "Repetir la intro al volver", la intro entera la reemplaza (Tauri avisa "mostrada" antes de mostrar)
let estabaEscondida = false, ultimoHola = 0;
function holaSuave() {
  const h = document.documentElement;
  if (MENOS_MOVIMIENTO || $('#intro') || $('#despedida') || performance.now() - ultimoHola < 1500) return;
  ultimoHola = performance.now();
  h.classList.remove('hola-suave'); void h.offsetWidth; h.classList.add('hola-suave');
  sonidoHola();
  setTimeout(() => h.classList.remove('hola-suave'), 800);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    const v = window.__TAURI__?.window?.getCurrentWindow?.();
    if (v) v.isMinimized().then(m => { if (!m) estabaEscondida = true; }).catch(() => { });
    return;
  }
  volvio();
});
// 23/12: WebView2 no siempre avisa que la ventana se escondio. Por eso tambien la marca la X (justo antes de
// esconderla) y Rust avisa "vuelta" al traerla; el foco al volver la dispara aunque no llegue nada mas
function volvio() {
  reencender();
  // 23/12: la entrada corta quedo en pausa (al volver se veia trabada): la ventana vuelve tal cual. holaSuave() queda
  // escrita para retomarla; para prenderla de nuevo, llamarla aca con setTimeout(holaSuave, 60)
  estabaEscondida = false;
}
addEventListener('focus', volvio);
if (window.__TAURI__?.event) {
  window.__TAURI__.event.listen('mostrada', reencender);
  window.__TAURI__.event.listen('vuelta', () => { estabaEscondida = true; volvio(); });
  // "Salir" del icono junto al reloj: la despedida larga y despues se sale (si la pagina no contesta, sale igual)
  window.__TAURI__.event.listen('despedir', () => despedirse(true).then(() => window.__TAURI__.event.emit('salir')));
}
