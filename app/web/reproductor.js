/* Gestor de biblioteca: el reproductor. Tocar un tema, la barra de abajo, el disco de la esquina y sus esferas,
   el anuncio de arriba, la onda, los controles y las teclas de musica. */
'use strict';

// ---------- toques en el disco minimizado: 1 abre la barra, 2 pausa o sigue, 3 vuelve atras, 4 pasa al siguiente ----------
// Volver atras tiene prioridad (menos toques) porque se repiten mucho los temas. Si el tema va por mas de 4 s, vuelve a empezarlo.
const toques = { n: 0, timer: 0 };
// El disco de arriba cuenta igual; ahi un toque abre o cierra la musica en vez de la barra.
function toqueMini(desde = 'mini') {
  if (toques.desde !== desde) toques.n = 0;
  toques.desde = desde;
  toques.n++;
  clearTimeout(toques.timer);
  esconderMenuMini(true);
  const mini = desde === 'mini' ? $('#rep-mini') : $('#btn-disquito');
  mini.classList.remove('tocado'); void mini.offsetWidth; mini.classList.add('tocado');
  if (toques.n >= 4) return resolverToques();
  toques.timer = setTimeout(resolverToques, 330);
}
function resolverToques() {
  const n = toques.n; toques.n = 0;
  if (n === 1) return toques.desde === 'arriba' ? (musicaAbierta() ? cerrarMusica() : abrirMusicaArriba()) : ponerVista('barra');
  if (n === 2) { controlReproductor('play'); return gestoMini(audio.paused ? 'pausa' : 'jugar'); }
  if (n === 3) { gestoMini('anterior'); return controlReproductor('ant'); }
  gestoMini('siguiente'); controlReproductor('sig');
}
function gestoMini(ic) {
  const g = $(toques.desde === 'arriba' ? '#btn-disquito .mini-gesto' : '#rep-mini .mini-gesto');
  g.innerHTML = icono(ic);
  g.classList.remove('sale'); void g.offsetWidth; g.classList.add('sale');
}

// ---------- arriba, al lado del disquito: "Reproduciendo <tema> de <artista>", cada vez que cambia el tema ----------
let anuncioTimer = 0;
// el anuncio de arriba ("Reproduciendo ..."): si todavia se ve el del tema anterior, se apaga rapido y entra el nuevo
// (antes se reemplazaba de golpe), y no se repite el mismo dos veces seguidas (una seccion de YouTube lo pedia dos veces).
let anuncioUltimo = '', anuncioCuando = 0, anuncioCambio = 0;
function anunciarTema(titulo, artista, disco) {
  const clave = titulo + '|' + (artista || disco);
  if (clave === anuncioUltimo && Date.now() - anuncioCuando < 5000) return;
  anuncioUltimo = clave; anuncioCuando = Date.now();
  const a = $('#anuncio-tema'); clearTimeout(anuncioCambio);
  if (a.hidden || MENOS_MOVIMIENTO) return mostrarAnuncio(titulo, artista, disco);
  a.classList.add('cambia');
  anuncioCambio = setTimeout(() => { a.classList.remove('cambia'); mostrarAnuncio(titulo, artista, disco); }, 160);
}
function mostrarAnuncio(titulo, artista, disco) {
  const a = $('#anuncio-tema');
  clearTimeout(anuncioTimer);
  const palabras = (txt, clase, desde) => txt.split(' ').map((w, i) => `<span class="${clase}" style="--k:${desde + i}">${esc(w)}</span>`).join(' ');
  const quien = artista ? ['de', artista] : ['del disco', disco];
  const t = palabras('Reproduciendo', 'pal', 0), n = palabras(titulo, 'pal pal-tema', 1);
  const d = palabras(quien[0], 'pal', 1 + titulo.split(' ').length), q = palabras(quien[1], 'pal pal-quien', 2 + titulo.split(' ').length);
  a.innerHTML = `${t} ${n} ${d} ${q}`;
  a.title = `Reproduciendo ${titulo} ${quien[0]} ${quien[1]}`;
  a.hidden = false;
  a.classList.remove('entra', 'sale'); void a.offsetWidth; a.classList.add('entra');
  anuncioTimer = setTimeout(esconderAnuncio, 6500);
}
function esconderAnuncio() {
  clearTimeout(anuncioTimer);
  const a = $('#anuncio-tema');
  if (a.hidden) return;
  a.classList.remove('entra'); a.classList.add('sale');
  anuncioTimer = setTimeout(() => { a.hidden = true; a.classList.remove('sale'); }, MENOS_MOVIMIENTO ? 0 : 600);
}

// ---------- esferas alrededor del disco: solo iconos, cada una sale por su lado ----------
// Con el mouse encima un rato (o el disco de la esquina apretado sin moverlo). Salen hacia el centro de la ventana.
var menuMiniTimer = 0;   // var: ponerVista lo puede usar antes de llegar a esta linea
const ESFERAS = {
  mini: [['musica', 'nota', 'Ir a la música'], ['sacar', 'ocultar', 'Sacar el disco'], ['descartar', 'parar', 'Parar la música']],
  arriba: [['esquina', 'minimizar', 'Poner el disco en la esquina'], ['barra', 'barra', 'Mostrar la barra'], ['descartar', 'parar', 'Parar la música']],
};
function mostrarEsferas(desde) {
  const ancla = desde === 'mini' ? $('#rep-mini') : $('#btn-disquito');
  if (ancla.hidden || arrastre.activo || !rep.disco || ancla.classList.contains('tapado')) return;
  const caja = $('#esferas');
  const r = ancla.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const items = desde === 'arriba' && rep.vista !== 'oculto' ? ESFERAS.arriba.map(e => e[0] === 'esquina' ? ['sacar', 'ocultar', 'Ocultar el disco flotante'] : e) : ESFERAS[desde], radio = r.width / 2 + (desde === 'mini' ? 36 : 32);
  // el de la esquina las abre hacia el centro de la ventana; el de arriba, en abanico hacia abajo (esquina a la izquierda, descartar a la derecha)
  const base = desde === 'mini' ? Math.atan2(innerHeight * .55 - cy, innerWidth / 2 - cx) : Math.PI / 2, paso = desde === 'mini' ? .8 : -.95;
  caja.innerHTML = items.map(([que, ic, et], i) => {
    const ang = base + (i - (items.length - 1) / 2) * paso;
    const x = cx + Math.cos(ang) * radio, y = cy + Math.sin(ang) * radio;
    return `<button class="esfera${que === 'descartar' ? ' roja' : ''}" data-mini="${que}" aria-label="${et}" style="left:${x}px; top:${y}px; --dx:${cx - x}px; --dy:${cy - y}px; --k:${i}">${icono(ic)}</button>`;
  }).join('');
  caja.dataset.desde = desde;
  caja.classList.remove('sale');
  caja.hidden = false;
  document.body.classList.add('esferas-abiertas');
}
function esconderMenuMini(ya) {
  clearTimeout(menuMiniTimer);
  const caja = $('#esferas');
  if (!caja || caja.hidden) return;
  const cerrar = () => {
    caja.classList.add('sale'); document.body.classList.remove('esferas-abiertas');
    menuMiniTimer = setTimeout(() => { caja.hidden = true; caja.classList.remove('sale'); }, MENOS_MOVIMIENTO ? 0 : 220);
  };
  if (ya) return cerrar();
  menuMiniTimer = setTimeout(() => {
    const ancla = caja.dataset.desde === 'mini' ? '#rep-mini' : '#btn-disquito';
    if (!caja.matches(':hover') && !$(ancla).matches(':hover')) cerrar();
  }, 380);
}
const mostrarMenuMini = () => mostrarEsferas('mini');
for (const [sel, desde] of [['#rep-mini', 'mini'], ['#btn-disquito', 'arriba']]) {
  $(sel).addEventListener('pointerenter', ev => {
    if (ev.pointerType !== 'mouse') return;
    clearTimeout(menuMiniTimer);
    if (!$('#esferas').hidden && $('#esferas').dataset.desde === desde) return;
    menuMiniTimer = setTimeout(() => mostrarEsferas(desde), 975);
  });
  $(sel).addEventListener('pointerleave', () => esconderMenuMini());
}
$('#esferas').addEventListener('pointerover', () => clearTimeout(menuMiniTimer));
$('#esferas').addEventListener('pointerleave', () => esconderMenuMini());
document.addEventListener('pointerdown', ev => { if (!ev.target.closest('#esferas, #rep-mini, #btn-disquito')) esconderMenuMini(true); }, true);
addEventListener('keydown', ev => { if (ev.key === 'Escape') esconderMenuMini(true); });
document.addEventListener('keydown', ev => {
  const a = ev.target.closest?.('[data-arranque]');
  if (a && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); a.click(); }
});

// ---------- el disco de la esquina sigue a mano con una ficha abierta: se corre al costado si hay lugar, si no se esconde ----------
const lugarGuardado = () => { try { return JSON.parse(localStorage.lugarMini || 'null'); } catch { return null; } };
function acomodarMini() {
  const mini = $('#rep-mini');
  const panel = [$('#ficha'), $('#musica')].find(e => e && !e.hidden);
  mini.classList.add('moviendo'); setTimeout(() => mini.classList.remove('moviendo'), 400);
  if (!panel) { mini.classList.remove('tapado', 'apartado'); return ponerLugarMini(lugarGuardado()); }
  const borde = panel.getBoundingClientRect().left, ancho = mini.offsetWidth || 92;
  if (borde < ancho + 28) { mini.classList.add('tapado'); esconderMenuMini(true); return; }   // la ventana es angosta: no se pone encima de la ficha
  mini.classList.remove('tapado');
  const r = mini.getBoundingClientRect();
  if (r.width && r.right <= borde - 12) return;
  mini.classList.add('apartado');
  Object.assign(mini.style, { left: Math.max(8, Math.min(r.left || 22, borde - 12 - ancho)) + 'px' });
}
for (const sel of ['#ficha', '#musica']) new MutationObserver(acomodarMini).observe($(sel), { attributes: true, attributeFilter: ['hidden'] });
addEventListener('resize', acomodarMini);

// ---------- la onda de la tarjeta "sonando ahora": senos superpuestos que respiran ----------
// Su altura y su grosor siguen al volumen (fina con volumen bajo, plana en pausa o en silencio).
// No escucha el audio: es una animacion liviana, a 30 cuadros por segundo y solo mientras suena y se ve.
var onda = { raf: 0, amp: 0, t: 0, ultimo: 0 };
function moverOnda() { if (onda && !onda.raf) onda.raf = requestAnimationFrame(cuadroOnda); }
function cuadroOnda(ts) {
  onda.raf = 0;
  const c = document.getElementById('ahora-onda');
  if (!c) { onda.ultimo = 0; return; }
  if (onda.ultimo && ts - onda.ultimo < 32) { onda.raf = requestAnimationFrame(cuadroOnda); return; }
  const dt = onda.ultimo ? Math.min(.1, (ts - onda.ultimo) / 1000) : 0; onda.ultimo = ts;
  const suena = !!rep.disco && !audio.paused;
  const meta = suena && !audio.muted ? audio.volume : 0;
  if (MENOS_MOVIMIENTO) onda.amp = meta;
  else { onda.amp += (meta - onda.amp) * Math.min(1, dt * 3.5); onda.t += dt; }
  dibujarOnda(c, onda.amp, onda.t);
  if (!MENOS_MOVIMIENTO && (suena || onda.amp > .004)) onda.raf = requestAnimationFrame(cuadroOnda);
  else onda.ultimo = 0;
}
function dibujarOnda(c, amp, t) {
  const k = devicePixelRatio || 1, w = Math.round(c.clientWidth * k), h = Math.round(c.clientHeight * k);
  if (!w || !h) return;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = c.getContext('2d');
  g.clearRect(0, 0, w, h);
  const capas = [   // vueltas a lo ancho, velocidad, desfase, opacidad, tono (verdes si suena Spotify)
    [1.6, 1.1, 0, .9, rep.sp ? '30,215,96' : '167,139,250'],
    [2.4, -1.5, 1.7, .55, rep.sp ? '130,240,170' : '196,181,253'],
    [3.3, 1.9, 3.1, .35, '90,169,255'],
  ];
  const paso = 3 * k, mitad = h / 2, alto = h * .4 * Math.sqrt(amp);
  capas.forEach(([vueltas, vel, fase, alfa, tono], i) => {
    const respira = .7 + .3 * Math.sin(t * (.5 + i * .23) + fase);
    g.beginPath();
    for (let x = 0; x <= w; x += paso) {
      const u = x / w, borde = Math.sin(Math.PI * u) ** 1.6;   // se apaga en las puntas
      const y = mitad + alto * respira * borde * Math.sin(u * vueltas * 2 * Math.PI + t * vel + fase);
      x ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.lineWidth = (.6 + amp * 2.2) * k;
    g.strokeStyle = `rgba(${tono},${(.25 + .75 * Math.min(1, amp * 1.4)) * alfa})`;
    g.stroke();
  });
}

// pone la tapa de lo que suena en el disquito, el disco flotante, la barra y la ficha de musica, todos juntos.
// La nueva se pone recien cuando cargo (sin hueco entre tema y tema)
function refrescarTapas() {
  const x = rep.disco && discoPorId(rep.disco); if (!x?.tapa) return;
  const u = urlTapaDisco(rep.disco); if (!u) return;
  const turno = window.turnoTapa = (window.turnoTapa || 0) + 1;
  const pre = new Image(); pre.src = u;
  pre.decode().then(() => {
    if (window.turnoTapa !== turno) return;
    $$('.disquito-tapa, .mini-tapa').forEach(e => { e.style.backgroundImage = `url('${u}')`; });
    const img = $('#rep-tapa'); img.src = u; img.hidden = false;
    if ('mediaSession' in navigator && navigator.mediaSession.metadata) navigator.mediaSession.metadata.artwork = [{ src: u }];
    if (typeof refrescarAhora === 'function') refrescarAhora();
  }).catch(() => { });
}

// la tapa del disquito de arriba (y la de la barra): se cambia recien cuando la nueva cargo, y si un tema no trae
// imagen queda la anterior (antes quedaba un hueco roto entre tema y tema de Spotify)
function tocar(id, f, i, deLista = false) {
  const antes = $('.disquito-tapa')?.style.backgroundImage || '', antesSrc = $('#rep-tapa').getAttribute('src');
  const r = ponerTema(id, f, i, deLista);
  const x = discoPorId(rep.disco); if (!x?.tapa) return r;
  const u = urlTapaDisco(rep.disco), tapas = $$('.disquito-tapa, .mini-tapa'), img = $('#rep-tapa');
  const turno = window.turnoTapa = (window.turnoTapa || 0) + 1;
  tapas.forEach(e => { e.style.backgroundImage = antes; });
  if (antesSrc) img.src = antesSrc;
  if (!u) return r;
  const pre = new Image(); pre.src = u;
  pre.decode().then(() => {
    if (window.turnoTapa !== turno) return;
    tapas.forEach(e => { e.style.backgroundImage = `url('${u}')`; });
    img.src = u; img.hidden = false;
  }).catch(() => { });
  return r;
}
function ponerTema(id, f, i, deLista) {
  if (!deLista) rep.lista = null;
  const x = discoPorId(id);
  const temas = x.formatos[f];
  if (i < 0 || i >= temas.length) return;
  if (rep.disco === id && rep.formato === f && rep.i >= 0 && rep.i !== i) rep.historial.push(rep.i);
  if (rep.disco !== id || rep.formato !== f) { rep.historial = []; rep.sonados = new Set(); }
  Object.assign(rep, { disco: id, formato: f, i });
  rep.sonados.add(i);
  if (x.sp) {
    if (!rep.yt && !rep.sp && !audio.paused) pausaNativa();
    if (rep.yt) ytSoltar();
    rep.sp = true; x.actual = i; guardarSP(); spTocar(temas[i]);
  } else if (x.yt) {
    if (!rep.yt && !rep.sp && !audio.paused) pausaNativa();
    if (rep.sp) spSoltar();
    rep.yt = true; x.actual = i; guardarYT(); ytTocar(temas[i]);
  } else {
    if (rep.yt) ytSoltar();
    if (rep.sp) spSoltar();
    audio.src = urlTema(id, f, i);
    audio.play().catch(e => e.name === 'NotAllowedError' ? esperarGesto() : e.name === 'AbortError' ? null : fallo(new Error('No se pudo reproducir: ' + e.message)));   // AbortError: se pidio otro tema antes de que arranque este (no es un error)
  }
  localStorage.ultimoTema = JSON.stringify({ id, f, i, fondo: !!rep.lista && !rep.listaDisco });
  ponerVista(rep.vista);
  const info = $('#rep-info');   // el nombre del tema entra deslizando cada vez que cambia
  info.classList.remove('cambia'); void info.offsetWidth; info.classList.add('cambia');
  $('#rep-tema').textContent = temas[i].titulo;
  $('#rep-disco').textContent = x.corto;
  anunciarTema(temas[i].titulo, temas[i].artista, x.corto);
  const tapa = $('#rep-tapa');
  tapa.hidden = !x.tapa;
  if (x.tapa) tapa.src = urlTapaDisco(id);
  $$('.disquito-tapa, .mini-tapa').forEach(e => { e.style.backgroundImage = x.tapa ? `url('${urlTapaDisco(id)}')` : ''; });
  if ('mediaSession' in navigator) {   // asi aparece en los controles de Windows y en las teclas de musica
    navigator.mediaSession.metadata = new MediaMetadata({ title: temas[i].titulo, album: x.corto, artist: temas[i].artista || x.juego?.nombre || 'Banda sonora',
      artwork: x.tapa ? [{ src: urlTapaDisco(id) }] : [] });
  }
  marcarSonando();
}

// barra (abajo), mini (un disco en la esquina) u oculto (solo el disquito de arriba). Sin musica: solo el disquito, apagado.
function ponerVista(v) {
  const antes = rep.vistaVisible;
  rep.vista = v; localStorage.vistaMusica = v;
  const ahora = rep.disco ? v : 'nada';
  rep.vistaVisible = ahora;
  const barra = $('#reproductor'), mini = $('#rep-mini');
  const viaje = !MENOS_MOVIMIENTO && ((antes === 'barra' && ahora === 'mini') || (antes === 'mini' && ahora === 'barra'));
  if (viaje) mini.hidden = false;
  else { barra.hidden = ahora !== 'barra'; mini.hidden = ahora !== 'mini'; }
  // con un video, la barra es una ventanita con el video: se decide antes del viaje, que mide su tamaño
  if (viaje) barra.classList.add('viajando');
  if (rep.yt && typeof ubicarYT === 'function') ubicarYT();
  if (ahora === 'barra') rep.barraDesde = Date.now();
  $('#btn-disquito').hidden = !estado.musica;   // el disco de arriba esta siempre
  esconderMenuMini(true);
  if (typeof acomodarMini === 'function') requestAnimationFrame(acomodarMini);
  document.body.classList.toggle('con-musica', ahora === 'barra');
  document.body.classList.toggle('hay-musica', !!rep.disco);
  if (viaje) viajar(ahora);
  else if (ahora !== antes) {   // cada vista entra con su animacion
    const el = { barra, mini, oculto: null, nada: null }[ahora];
    if (el) { el.classList.remove('entra'); void el.offsetWidth; el.classList.add('entra'); }
  }
  if (musicaAbierta()) $('#musica [data-mostrar-rep]')?.toggleAttribute('hidden', !(rep.disco && v === 'oculto'));
  document.querySelectorAll('[data-flotante]').forEach(b => {
    b.setAttribute('aria-pressed', v !== 'oculto');
    b.title = v !== 'oculto' ? 'Disco flotante: prendido. Tocá para ocultarlo' : 'Disco flotante: oculto. Tocá para mostrarlo';
  });
  if (rep.yt) requestAnimationFrame(ubicarYT);
}

// la barra se encoge hacia el disco (o crece desde el) mientras la tapa vuela girando de un lado al otro
function viajar(hacia) {
  const barra = $('#reproductor'), mini = $('#rep-mini'), tapa = $('#rep-tapa');
  const turno = rep.viaje = (rep.viaje || 0) + 1;
  barra.hidden = false; mini.hidden = false;
  [barra, mini].forEach(e => { e.getAnimations().forEach(a => a.cancel()); e.classList.remove('entra'); });
  $$('.tapa-volando').forEach(c => c.remove());
  // primero se mide todo, con la barra y el disco quietos en su lugar; despues se anima
  const b = barra.getBoundingClientRect(), m = mini.getBoundingClientRect();
  const conTapa = !barra.classList.contains('con-video') && !tapa.hidden && tapa.src;   // en la ventanita del video no hay tapa: vuela el video
  const rTapa = conTapa && tapa.getBoundingClientRect(), rMini = conTapa && $('.mini-tapa').getBoundingClientRect();
  const dx = (m.left + m.width / 2) - (b.left + b.width / 2), dy = (m.top + m.height / 2) - (b.top + b.height / 2);
  // la ventanita del video no esta centrada como la barra: viaja desde su lugar, y mas lento, para que se vea al video meterse en el disco
  const video = barra.classList.contains('con-video');
  const base = video ? 'none' : 'translateX(-50%)';
  const chico = video ? `translate(${dx}px, ${dy}px) scale(${m.width / b.width}, ${m.height / b.height})`
    : `translate(calc(-50% + ${dx}px), ${dy}px) scale(${m.width / b.width}, ${m.height / b.height})`;
  const dur = video ? 720 : 600, curva = 'cubic-bezier(.6, 0, .2, 1)';
  const vuelo = video
    ? [{ transform: base, borderRadius: '16px', opacity: 1 }, { opacity: 1, offset: .55 }, { transform: chico, borderRadius: '50%', opacity: 0 }]
    : [{ transform: base, borderRadius: '16px', opacity: 1 }, { transform: chico, borderRadius: '50%', opacity: 0 }];
  barra.animate(hacia === 'mini' ? vuelo : vuelo.slice().reverse().map(k => ({ ...k, offset: k.offset != null ? 1 - k.offset : undefined })), { duration: dur, easing: curva })
    .finished.then(() => {
      if (rep.viaje !== turno) return;
      barra.hidden = rep.vistaVisible !== 'barra';
      barra.classList.remove('viajando');
      if (rep.yt) ubicarYT();
    }).catch(() => {});
  mini.animate(hacia === 'mini'
    ? [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 0, transform: 'scale(.6)', offset: .6 }, { opacity: 1, transform: 'scale(1.1)', offset: .85 }, { opacity: 1, transform: 'none' }]
    : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.5) rotate(90deg)' }],
  { duration: hacia === 'mini' ? dur + 160 : 280, easing: 'ease-out' })
    .finished.then(() => { if (rep.viaje === turno) mini.hidden = rep.vistaVisible !== 'mini'; }).catch(() => {});
  if (!conTapa) return;
  const de = hacia === 'mini' ? rTapa : rMini, a = hacia === 'mini' ? rMini : rTapa;
  const c = document.createElement('img');
  c.src = tapa.src; c.className = 'tapa-volando'; c.alt = '';
  Object.assign(c.style, { left: de.left + 'px', top: de.top + 'px', width: de.width + 'px', height: de.height + 'px' });
  document.body.append(c);
  const tx = (a.left + a.width / 2) - (de.left + de.width / 2), ty = (a.top + a.height / 2) - (de.top + de.height / 2);
  const k = a.width / de.width, giro = hacia === 'mini' ? -360 : 360;
  if (hacia === 'barra') tapa.style.visibility = 'hidden';   // la de la barra aparece cuando llega la que vuela
  c.animate([
    { transform: 'none', borderRadius: hacia === 'mini' ? '8px' : '50%' },
    { transform: `translate(${tx * .5}px, ${ty * .5 - 50}px) scale(${(1 + k) / 2 * 1.12}) rotate(${giro / 2}deg)`, borderRadius: '50%', offset: .5 },
    { transform: `translate(${tx}px, ${ty}px) scale(${k}) rotate(${giro}deg)`, borderRadius: hacia === 'mini' ? '50%' : '8px' },
  ], { duration: dur, easing: curva }).finished.finally(() => { c.remove(); tapa.style.visibility = ''; }).catch(() => {});
}

// el disco minimizado: se arrastra apenas lo moves (sin esperar), y si lo soltas cerca de la esquina vuelve a la esquina.
// Un tiron brusco (ver leerTiron) no lo mueve: hace su gesto y el disco vuelve a donde estaba. Un arrastre comun, aunque sea ligero, lo cambia de lugar.
// Apretado un rato sin moverlo: salen las esferitas.
const arrastre = { timer: 0, activo: false, armado: false, recien: false };
function ponerLugarMini(lugar) {
  const mini = $('#rep-mini');
  if (!lugar) { mini.style.left = mini.style.top = ''; mini.style.bottom = ''; return; }
  const x = Math.min(Math.max(8, lugar.x), innerWidth - 100), y = Math.min(Math.max(8, lugar.y), innerHeight - 100);
  Object.assign(mini.style, { left: x + 'px', top: y + 'px', bottom: 'auto' });
}
try { ponerLugarMini(JSON.parse(localStorage.lugarMini || 'null')); } catch { }
addEventListener('resize', () => { try { ponerLugarMini(JSON.parse(localStorage.lugarMini || 'null')); } catch { } });
const tragarClick = () => { arrastre.recien = true; setTimeout(() => (arrastre.recien = false), 400); };
$('#rep-mini').addEventListener('pointerdown', ev => {
  if (ev.target.closest('[data-descartar]') || ev.button > 0) return;
  clearTimeout(menuMiniTimer);
  const mini = ev.currentTarget, r = mini.getBoundingClientRect();
  const ox = ev.clientX - r.left, oy = ev.clientY - r.top, x0 = ev.clientX, y0 = ev.clientY, t0 = performance.now();
  const antes = { left: mini.style.left, top: mini.style.top, bottom: mini.style.bottom };
  const huella = [{ x: x0, y: y0, t: t0 }];   // las ultimas posiciones, para medir la velocidad al soltar
  arrastre.activo = false; arrastre.armado = false;
  clearTimeout(arrastre.timer);
  try { mini.setPointerCapture(ev.pointerId); } catch { }
  arrastre.timer = setTimeout(() => { arrastre.armado = true; }, 380);
  const mover = e => {
    const ahora = performance.now();
    huella.push({ x: e.clientX, y: e.clientY, t: ahora });
    while (huella.length > 2 && ahora - huella[0].t > 140) huella.shift();
    if (!arrastre.activo) {
      if (Math.hypot(e.clientX - x0, e.clientY - y0) <= 6) return;   // un temblor del dedo todavia es un toque
      arrastre.activo = true; arrastre.desde = ahora; clearTimeout(arrastre.timer);
      esconderMenuMini(true); mini.classList.add('arrastrando');
    }
    Object.assign(mini.style, { left: e.clientX - ox + 'px', top: e.clientY - oy + 'px', bottom: 'auto' });
  };
  const soltar = e => {
    clearTimeout(arrastre.timer);
    mini.removeEventListener('pointermove', mover); mini.removeEventListener('pointerup', soltar); mini.removeEventListener('pointercancel', soltar);
    mini.classList.remove('arrastrando');
    if (!arrastre.activo) {
      if (arrastre.armado && e.type === 'pointerup') { tragarClick(); mostrarMenuMini(); }   // apretado sin moverlo: las esferitas
      arrastre.armado = false;
      return;
    }
    arrastre.activo = false; arrastre.armado = false; tragarClick();
    const tiron = e.type === 'pointerup' && rep.disco ? leerTiron(e, x0, y0, arrastre.desde || t0, huella) : null;
    if (tiron) {
      const r1 = mini.getBoundingClientRect();
      Object.assign(mini.style, antes);
      const r0 = mini.getBoundingClientRect();
      const rebote = { der: '-5px 0', izq: '5px 0', arriba: '0 5px', abajo: '0 -5px' }[tiron];
      if (!MENOS_MOVIMIENTO) mini.animate([{ translate: `${r1.left - r0.left}px ${r1.top - r0.top}px` }, { translate: rebote, offset: .75 }, { translate: '0 0' }], { duration: 380, easing: 'ease-out' });
      return hacerTiron(tiron, 'mini');
    }
    const r2 = mini.getBoundingClientRect();
    const cerca = r2.left < 90 && innerHeight - r2.bottom < 90;
    if (cerca) { localStorage.removeItem('lugarMini'); ponerLugarMini(null); }
    else { localStorage.lugarMini = JSON.stringify({ x: r2.left, y: r2.top }); ponerLugarMini({ x: r2.left, y: r2.top }); }
  };
  mini.addEventListener('pointermove', mover); mini.addEventListener('pointerup', soltar); mini.addEventListener('pointercancel', soltar);
});
$('#rep-mini').addEventListener('contextmenu', ev => ev.preventDefault());

// Tirones (los dos discos): tiene que ser brusco de verdad, si no es un arrastre comun.
// Mide desde que empieza a moverse (una pausa antes no cuenta): recorrer 50 px o mas, en menos de 280 ms,
// a 0,6 px/ms de promedio, y seguir a 0,9 px/ms o mas al soltar (soltar frenando no es tiron).
function leerTiron(e, x0, y0, desde, huella) {
  const ahora = performance.now(), dx = e.clientX - x0, dy = e.clientY - y0, dist = Math.hypot(dx, dy), dt = ahora - desde;
  const h = huella.find(p => ahora - p.t <= 120) || huella[huella.length - 1];
  const vFin = Math.hypot(e.clientX - h.x, e.clientY - h.y) / Math.max(16, ahora - h.t);
  if (dist < 50 || dt > 280 || dist / Math.max(16, dt) < .6 || vFin < .9) return null;
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ax > ay * 1.6) return dx > 0 ? 'der' : 'izq';
  if (ay > ax * 1.6) return dy > 0 ? 'abajo' : 'arriba';
  return null;   // en diagonal: mejor no adivinar
}
// derecha: siguiente. izquierda: vuelve atras. En el flotante, arriba abre la musica y abajo lo oculta.
// En el de arriba, abajo muestra el flotante.
function hacerTiron(dir, desde) {
  clearTimeout(toques.timer); toques.n = 0; toques.desde = desde;
  if (dir === 'der') { gestoMini('siguiente'); return controlReproductor('sig'); }
  if (dir === 'izq') { gestoMini('anterior'); return controlReproductor('ant'); }
  if (desde === 'mini' && dir === 'arriba') { esconderMenuMini(true); return abrirMusicaArriba(); }
  if (desde === 'mini' && dir === 'abajo') { toques.desde = 'arriba'; gestoMini('ocultar'); return ponerFlotante(false); }
  if (desde === 'arriba' && dir === 'abajo' && rep.vista === 'oculto') { gestoMini('flotante'); return ponerFlotante(true); }
  if (desde === 'arriba' && dir === 'abajo' && rep.vista === 'mini') { gestoMini('ocultar'); return ponerFlotante(false); }   // ida y vuelta
}
// el disquito de arriba no se mueve de lugar, pero tambien entiende los tirones: se asoma un poco y vuelve
var tironArriba = false;
$('#btn-disquito').addEventListener('pointerdown', ev => {
  if (ev.button > 0 || !rep.disco || ev.target.closest('[data-descartar]')) return;
  const d = ev.currentTarget, x0 = ev.clientX, y0 = ev.clientY, t0 = performance.now();
  const huella = [{ x: x0, y: y0, t: t0 }];
  let desde = 0;
  try { d.setPointerCapture(ev.pointerId); } catch { }
  const mover = e => {
    const ahora = performance.now(), dx = e.clientX - x0, dy = e.clientY - y0;
    huella.push({ x: e.clientX, y: e.clientY, t: ahora });
    while (huella.length > 2 && ahora - huella[0].t > 140) huella.shift();
    if (!desde && Math.hypot(dx, dy) > 6) desde = ahora;
    const tope = v => Math.max(-60, Math.min(60, v)) * .3;
    d.style.translate = desde ? `${tope(dx)}px ${tope(dy)}px` : '';
  };
  const soltar = e => {
    d.removeEventListener('pointermove', mover); d.removeEventListener('pointerup', soltar); d.removeEventListener('pointercancel', soltar);
    const t = d.style.translate; d.style.translate = '';
    if (t && !MENOS_MOVIMIENTO) d.animate([{ translate: t }, { translate: '0 0' }], { duration: 260, easing: 'ease-out' });
    if (!desde) return;   // fue un toque: lo cuenta el click
    tironArriba = true; setTimeout(() => (tironArriba = false), 400);   // movido: no cuenta como toque, sea tiron o no
    // aca no hace falta que sea brusco (este disco no se arrastra): alcanza con 30 px en menos de 600 ms desde que se apreto
    const dx = e.clientX - x0, dy = e.clientY - y0, ax = Math.abs(dx), ay = Math.abs(dy);
    if (e.type !== 'pointerup' || performance.now() - t0 > 600 || Math.max(ax, ay) <= 30) return;
    if (ay < ax * .85) hacerTiron(dx > 0 ? 'der' : 'izq', 'arriba');
    else if (ax < ay * .85 && dy > 0) hacerTiron('abajo', 'arriba');
  };
  d.addEventListener('pointermove', mover); d.addEventListener('pointerup', soltar); d.addEventListener('pointercancel', soltar);
});
// con el touchpad: deslizar dos dedos de costado sobre cualquiera de los dos discos.
// Una deslizada = un solo salto: despues del salto se ignora todo hasta que los dedos (y la inercia) paren 350 ms.
for (const [sel, desde] of [['#rep-mini', 'mini'], ['#btn-disquito', 'arriba']]) {
  let suma = 0, ultimo = 0, usada = false;
  $(sel).addEventListener('wheel', ev => {
    if (!rep.disco) return;
    const ahora = performance.now(), quieto = ahora - ultimo > 350;
    ultimo = ahora;
    if (quieto) { suma = 0; usada = false; }
    if (Math.abs(ev.deltaX) <= Math.abs(ev.deltaY)) return;
    ev.preventDefault();
    if (usada) return;
    suma += ev.deltaX;
    // en Windows, los dedos hacia la derecha dan deltaX negativo: eso pasa al siguiente; hacia la izquierda, vuelve atras
    if (Math.abs(suma) > 120) { usada = true; hacerTiron(suma < 0 ? 'der' : 'izq', desde); }
  }, { passive: false });
}

// con la barra abierta: tocar en cualquier otro lado o desplazarse la minimiza
// (la ventanita del video fijada no se achica sola)
const videoFijo = () => rep.fijo && $('#reproductor').classList.contains('con-video');
document.addEventListener('pointerdown', ev => {
  if (rep.vistaVisible !== 'barra' || videoFijo() || Date.now() - (rep.barraDesde || 0) < 300) return;
  if (ev.target.closest('#reproductor, #rep-mini, dialog, [data-rep], [data-tema], [data-mostrar-rep], [data-play-disco], [data-play-fondo], [data-tema-fondo]')) return;
  ponerVista('mini');
}, true);
document.addEventListener('scroll', () => {
  esconderMenuMini(true);
  if (rep.vistaVisible !== 'barra' || videoFijo() || Date.now() - (rep.barraDesde || 0) < 700) return;
  ponerVista('mini');
}, { capture: true, passive: true });

function proximo(paso) {
  const n = discoPorId(rep.disco).formatos[rep.formato].length;
  if (!rep.azar) return rep.i + paso;
  if (paso < 0) return rep.historial.length ? rep.historial.pop() : rep.i;
  let libres = [...Array(n).keys()].filter(k => !rep.sonados.has(k));
  if (!libres.length) { rep.sonados = new Set([rep.i]); libres = [...Array(n).keys()].filter(k => k !== rep.i); }
  return libres[Math.floor(Math.random() * libres.length)];
}

function ponerAzar(si) {
  rep.azar = si; localStorage.azarMusica = si ? '1' : '0';
  if (rep.lista && rep.listaDisco) rep.listaAzar = si;   // el amanecer de un disco sigue la llave del azar en el momento
  $$('[data-rep="azar"]').forEach(b => {
    b.setAttribute('aria-pressed', si);
    b.title = si ? 'Al azar: prendido' : 'Al azar';
  });
  if (typeof refrescarPlay === 'function') refrescarPlay();
}

/* ---------- repetir el tema (22/12) ----------
   Cada toque pasa al siguiente modo: apagado → una vez más (vuelve a sonar una sola vez y se apaga solo) → en bucle → apagado.
   Musica local y YouTube: al terminar, el mismo tema arranca de nuevo. Spotify: se usa su "repetir tema" (si no, pasaria
   solo al siguiente de la cola); con "una vez más", se apaga cuando el tema vuelve a empezar. No se guarda entre aperturas. */
rep.repetir = 0;
const MODOS_REPETIR = ['Repetir el tema', 'Repetir: una vez más', 'Repetir: en bucle'];
function botonRepetir() {
  return `<button class="icono-boton redondo modo-repetir" data-rep="repetir" data-modo="${rep.repetir}" aria-pressed="${rep.repetir > 0}" title="${MODOS_REPETIR[rep.repetir]}" aria-label="${MODOS_REPETIR[rep.repetir]}">${icono('repetir')}<b class="rep-uno" aria-hidden="true">1</b></button>`;
}
function ponerRepetir(n, avisar = false) {
  const antes = rep.repetir;
  rep.repetir = n;
  $$('[data-rep="repetir"]').forEach(b => {
    b.dataset.modo = n; b.setAttribute('aria-pressed', n > 0);
    b.title = MODOS_REPETIR[n]; b.setAttribute('aria-label', MODOS_REPETIR[n]);
  });
  if (rep.sp && (antes > 0) !== (n > 0) && typeof spRepetir === 'function') spRepetir(n > 0);
  if (avisar) aviso(['Repetir: apagado.', 'Este tema va a sonar una vez más.', 'Este tema se repite hasta que lo apagues.'][n], { ms: 2500 });
}
// al terminar un tema con repetir prendido: el mismo, desde el principio. Devuelve true si lo hizo.
function repetirTema() {
  if (!rep.repetir || !rep.disco) return false;
  if (rep.repetir === 1) ponerRepetir(0);
  if (rep.yt || rep.sp) tocar(rep.disco, rep.formato, rep.i, !!rep.lista);   // se vuelve a pedir: YouTube y Spotify no siempre aceptan el salto al terminar
  else { saltarA(0); audio.play().catch(() => {}); }
  return true;
}

function ponerVolumen(v) {
  audio.volume = v / 100;
  audio.muted = v === 0;
  localStorage.volumenMusica = v;
  $('#rep-volumen').value = v;
  const av = $('#ahora-volumen');
  if (av) { av.value = v; av.style.setProperty('--v', v + '%'); av.parentElement.title = `Volumen: ${v}%`; }
  if (typeof moverOnda === 'function') moverOnda();
  const b = $('[data-rep="mudo"]');
  b.innerHTML = icono(v === 0 ? 'mudo' : 'volumen');
  b.setAttribute('aria-label', v === 0 ? 'Activar el sonido' : 'Silenciar');
  b.title = b.getAttribute('aria-label');
}

// "anterior" (boton, F8, gesto, teclas): pasados estos segundos vuelve al principio del tema o de la seccion; antes, al anterior
const UMBRAL_ANTERIOR = 2;
// YouTube y Spotify tardan en informar la posicion despues de un seek y un segundo toque leia la vieja:
// la posicion se calcula desde el ultimo salto que hicimos nosotros, con el reloj.
let saltoAnt = null;   // { t: performance.now(), a: segundo al que se salto }
function posicionReal() {
  if (saltoAnt && performance.now() - saltoAnt.t < 4000) return saltoAnt.a + (audio.paused ? 0 : (performance.now() - saltoAnt.t) / 1000);
  return audio.currentTime;
}
function saltarA(seg) { saltoAnt = { t: performance.now(), a: seg }; audio.currentTime = seg; }
// una misma orden repetida al instante es la misma tecla llegando por dos lados (como tecla y por Windows): cuenta una vez
let ultimaOrden = { que: '', t: 0 };
function controlReproductor(que) {
  if ((que === 'ant' || que === 'sig') && ultimaOrden.que === que && performance.now() - ultimaOrden.t < 250) return;
  ultimaOrden = { que, t: performance.now() };
  if (que !== 'ant') saltoAnt = null;
  if ((que === 'sig' || que === 'ant' || que === 'cerrar') && rep.repetir === 1) ponerRepetir(0);   // "una vez más" era para ese tema
  // con secciones de YouTube, anterior y siguiente andan de seccion en seccion (en la ultima, siguiente pasa al otro video).
  // Si lo que suena ya es una seccion suelta, como en la lista de fondo, pasan de tema como siempre.
  const c = rep.yt && (que === 'sig' || que === 'ant') && ytActual()?.desde == null ? ytCaps() : null;
  if (c?.length) {
    const ahora = posicionReal(), k = capIdx(c, ahora);
    if (que === 'sig' && k + 1 < c.length) { audio.currentTime = c[k + 1].t; return; }
    if (que === 'ant' && ahora - c[k].t > UMBRAL_ANTERIOR) return saltarA(c[k].t);
    if (que === 'ant' && k > 0) return saltarA(c[k - 1].t);
  }
  if (que === 'mudo') {
    const v = +$('#rep-volumen').value;
    if (v > 0) { rep.antesMudo = v; return ponerVolumen(0); }
    return ponerVolumen(rep.antesMudo || 80);
  }
  if (que === 'play') return audio.paused ? audio.play() : audio.pause();
  if (que === 'sig') return rep.lista ? siguienteLista() : tocar(rep.disco, rep.formato, proximo(1));
  if (que === 'ant') {
    const inicio = (rep.yt && ytActual()?.desde) || 0;   // una seccion suelta de YouTube empieza donde empieza ella
    if (posicionReal() - inicio > UMBRAL_ANTERIOR) return saltarA(inicio);
    saltoAnt = null;
    if (rep.lista) return anteriorLista();
    const k = proximo(-1);
    if (rep.azar) { rep.i = -1; }   // que no vuelva a guardarse en el historial
    return tocar(rep.disco, rep.formato, k);
  }
  if (que === 'azar') return ponerAzar(!rep.azar);
  if (que === 'repetir') return ponerRepetir((rep.repetir + 1) % 3, true);
  if (que === 'fijar') return fijarVideo(!rep.fijo);
  if (que === 'abrir') return abrirMusica(rep.disco);
  if (que === 'mini' || que === 'ocultar') return ponerVista(que === 'mini' ? 'mini' : 'oculto');
  if (que === 'cerrar') {
    if (fundido) { clearTimeout(fundido); fundido = null; audio.volume = volAntes; } pausaSeca(); if (rep.yt) ytSoltar(); if (rep.sp) spSoltar(); audio.removeAttribute('src'); audio.load();
    $$('.disquito-tapa, .mini-tapa').forEach(e => { e.style.backgroundImage = ''; });
    if (rep.disco) localStorage.ultimoTema = JSON.stringify({ id: rep.disco, f: rep.formato, i: rep.i, fondo: esFondo() });
    rep.disco = null; rep.lista = null;
    quedarQuieto();
    esconderAnuncio();
    ponerVista(rep.vista);   // oculto o no es un estado: parar la musica no lo cambia
    marcarSonando();
  }
}

// 17/12: la ventanita va abajo a la derecha. Con la ficha de un juego abierta: sin fijar se pliega
// al disco; fijada se queda, centrada en el margen libre a la izquierda de la ficha y achicada si el margen es angosto.
function acomodarVideo() {
  const barra = $('#reproductor'), f = $('#ficha');
  if (!barra || !f || f.hidden) { barra?.style.removeProperty('--vv-izq'); barra?.style.removeProperty('--vv-ancho'); return; }
  const margen = f.getBoundingClientRect().left;
  const ancho = Math.max(280, Math.min(470, margen - 44));
  barra.style.setProperty('--vv-ancho', ancho + 'px');
  barra.style.setProperty('--vv-izq', Math.max(16, (margen - ancho) / 2) + 'px');
}
new MutationObserver(() => {
  const abierta = !$('#ficha').hidden;
  if (abierta && !rep.fijo && rep.vistaVisible === 'barra' && $('#reproductor').classList.contains('con-video')) ponerVista('mini');
  acomodarVideo();
}).observe($('#ficha'), { attributes: true, attributeFilter: ['hidden'] });
addEventListener('resize', acomodarVideo);

// la ventanita del video: fijada, no se achica al desplazarte ni al tocar otra cosa (queda guardado)
rep.fijo = localStorage.videoFijo === '1';
function fijarVideo(si) {
  rep.fijo = si; localStorage.videoFijo = si ? '1' : '0';
  const b = $('#reproductor .rep-fijar');
  b.setAttribute('aria-pressed', si);
  b.title = si ? 'Fijado: tocá para que se achique al desplazarte' : 'Fijar: que no se achique al desplazarte';
  b.setAttribute('aria-label', si ? 'Soltar el video' : 'Fijar el video');
}
fijarVideo(rep.fijo);

const mmss = s => s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
$('#rep-volumen').addEventListener('input', ev => ponerVolumen(+ev.target.value));
document.addEventListener('input', ev => { if (ev.target.id === 'ahora-volumen') ponerVolumen(+ev.target.value); });
ponerVolumen(localStorage.volumenMusica !== undefined ? +localStorage.volumenMusica : 80);
ponerAzar(rep.azar);
audio.addEventListener('play', () => {
  $('#btn-disquito').classList.add('sonando');
  document.body.classList.add('musica-sonando');
  $$('.rep-play').forEach(b => { b.innerHTML = icono('pausa'); b.setAttribute('aria-label', 'Pausar'); b.title = 'Pausar'; });
  marcarSonando();
});
// quieto: los discos dejan de girar. Al parar la musica se llama a mano: vaciar el audio se traga el aviso de pausa del navegador
function quedarQuieto() {
  $('#btn-disquito').classList.remove('sonando');
  document.body.classList.remove('musica-sonando');
  $$('.rep-play').forEach(b => { b.innerHTML = icono('jugar'); b.setAttribute('aria-label', 'Seguir'); b.title = 'Seguir'; });
  marcarSonando();
}
audio.addEventListener('pause', quedarQuieto);
audio.addEventListener('emptied', quedarQuieto);
audio.addEventListener('error', quedarQuieto);
audio.addEventListener('ended', () => {   // al terminar sigue con el proximo; al final del disco (o de todos, al azar) se queda quieto
  const x = discoPorId(rep.disco);
  if (!x) return;
  if (repetirTema()) return;
  const n = x.formatos[rep.formato].length;
  if (rep.lista) return siguienteLista(false, true);
  if (rep.azar ?rep.sonados.size < n : rep.i + 1 < n) tocar(rep.disco, rep.formato, proximo(1));
});
// la barra se deja quieta solo mientras la arrastrás (antes miraba el foco, y despues de un toque quedaba trabada hasta hacer clic en otro lado)
let barraArrastrada = null;
document.addEventListener('pointerdown', ev => { if (ev.target.matches?.('#rep-barra, #ahora-barra')) barraArrastrada = ev.target; }, true);
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => { barraArrastrada = null; }, true);
audio.addEventListener('timeupdate', () => {
  if (!audio.duration) return;
  if (barraArrastrada !== $('#rep-barra')) $('#rep-barra').value = Math.round(audio.currentTime / audio.duration * 1000);
  $('#rep-tiempo').textContent = `${mmss(audio.currentTime)} / ${mmss(audio.duration)}`;
  const avance = audio.currentTime / audio.duration;
  $('#reproductor').style.setProperty('--p', avance);
  $('.avance-anillo').style.strokeDashoffset = 295.3 * (1 - avance);
  const ab = $('#ahora-barra');   // la barra de la tarjeta "sonando ahora", si esta a la vista
  if (ab) {
    if (barraArrastrada !== ab) { ab.value = Math.round(avance * 1000); ab.style.setProperty('--p', avance * 100 + '%'); }
    $('#ahora-va').textContent = mmss(audio.currentTime);
    $('#ahora-dura').textContent = mmss(audio.duration);
  }
});
document.addEventListener('input', ev => {
  if (ev.target.id !== 'ahora-barra' || !audio.duration) return;
  ev.target.style.setProperty('--p', ev.target.value / 10 + '%');
  audio.currentTime = ev.target.value / 1000 * audio.duration;
});
$('#rep-barra').addEventListener('input', ev => { if (audio.duration) audio.currentTime = ev.target.value / 1000 * audio.duration; });
if ('mediaSession' in navigator) {
  navigator.mediaSession.setActionHandler('nexttrack', () => controlReproductor('sig'));
  navigator.mediaSession.setActionHandler('previoustrack', () => controlReproductor('ant'));
  // las teclas de musica del teclado (en esta notebook, Fn + F8, F9 y F10) llegan por aca aunque la ventana no este al frente
  navigator.mediaSession.setActionHandler('play', () => { if (rep.disco) audio.play(); });
  navigator.mediaSession.setActionHandler('pause', () => audio.pause());
  try { navigator.mediaSession.setActionHandler('stop', () => controlReproductor('cerrar')); } catch { }
}
$('#musica-fondo').addEventListener('click', () => cerrarMusica());
document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && musicaAbierta() && !$('#confirmar').open) cerrarMusica(); });

/* ---------- si Jugar pauso la musica, sigue sola (con fundido de entrada) cuando el juego se cierra ----------
   Save Room ve los juegos abiertos (latido): mientras siga abierto, volver a esta ventana (Alt+Tab) no la retoma.
   Si el juego no se ve (uno que no esta en la biblioteca, o un launcher), se retoma al volver, como antes. */
let pausaJuego = 0, afuera = false;
function retomarMusica() {
  if (!pausaJuego || Date.now() - pausaJuego < 15000 || !audio.paused || !rep.disco) { pausaJuego = 0; return; }
  pausaJuego = 0;
  const meta = audio.volume; audio.volume = 0;
  audio.play().then(() => {
    const t0 = performance.now();
    const paso = () => { const k = Math.min(1, (performance.now() - t0) / 900); audio.volume = meta * k; if (k < 1) setTimeout(paso, 30); };
    paso();
  }).catch(() => { audio.volume = meta; });
}
async function alVolver() {
  if (!afuera) return; afuera = false;
  if (!pausaJuego) return;
  // que el servidor mire ya que juegos hay abiertos, y preguntarle un momento despues
  await latido(true);
  await new Promise(r => setTimeout(r, 1200));
  const abiertos = await latido();
  if (abiertos && !abiertos.length) retomarMusica();
}
addEventListener('blur', () => { afuera = true; });
document.addEventListener('visibilitychange', () => { if (document.hidden) afuera = true; else alVolver(); });
addEventListener('focus', alVolver);
// si la pausaste o cambiaste de tema a mano, ya no se retoma sola
audio.addEventListener('play', () => { if (!afuera) pausaJuego = 0; });

// Las teclas de musica (Fn + F8, F9, F10): YouTube y Spotify suenan dentro de su propio recuadro, y el navegador
// les manda las teclas a ellos en vez de a la app. Mientras suenan, la pagina toca un audio en silencio:
// asi la que "suena" para el navegador es la app, y las teclas llegan a sus controles (secciones y lista incluidas).
const silencio = (() => {
  const sr = 3000, n = sr * 10, b = new ArrayBuffer(44 + n), v = new DataView(b);
  const w = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  const a = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))); a.loop = true; return a;
})();
audio.addEventListener('play', () => { if (rep.yt || rep.sp) silencio.play().catch(() => { }); });
audio.addEventListener('pause', () => silencio.pause());
// y si la ventana esta al frente, las teclas tambien llegan como teclas
addEventListener('keydown', ev => {
  const que = { MediaTrackNext: 'sig', MediaTrackPrevious: 'ant' }[ev.key];
  if (que) { ev.preventDefault(); return controlReproductor(que); }
  if (ev.key === 'MediaPlayPause' && rep.disco) { ev.preventDefault(); audio.paused ? audio.play() : audio.pause(); }
});

// una sola fuente tambien entre ventanas: si la app esta abierta dos veces (la instalada y una pestaña), al sonar
// en una se pausa la otra
if ('BroadcastChannel' in window) {
  const canal = new BroadcastChannel('gestor-musica'), yo = Math.random().toString(36).slice(2);
  audio.addEventListener('play', () => canal.postMessage({ suena: yo }));
  canal.onmessage = ev => { if (ev.data?.suena && ev.data.suena !== yo && !audio.paused) pausaSeca(); };
}
