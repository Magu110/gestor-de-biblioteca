/* Gestor de biblioteca: YouTube como fuente del reproductor (buscar, el video incrustado y sus secciones).
   Va antes que spotify.js: los dos le cambian propiedades al <audio> y Spotify se apoya en las de YouTube. */
'use strict';

/* ---------- YouTube adentro: resultados leidos sin clave y el video en un reproductor incrustado ---------- */
const yt = { q: '', res: null, cargando: false };
function ytFilas() {
  if (yt.cargando) return `<li class="cargando">${icono('recargar').replace('<svg', '<svg class="girar"')}</li>`;
  if (!yt.res) return '';
  if (!yt.res.length) return '<li class="vacio-mods">Sin resultados.</li>';
  return yt.res.map((v, k) => `<li><button type="button" class="yt-video${rep.yt && ytActual()?.vid === v.id ? ' sonando' : ''}" data-yt="${k}">
    <span class="yt-mini"><img src="https://i.ytimg.com/vi/${esc(v.id)}/mqdefault.jpg" alt="" loading="lazy">${v.duracion ? `<span>${esc(v.duracion)}</span>` : ''}</span>
    <span class="yt-texto"><b>${esc(v.titulo)}</b><small>${esc([v.canal, v.vistas].filter(Boolean).join(' · '))}</small></span></button></li>`).join('');
}
async function buscarYouTube(q) {
  yt.q = q; yt.cargando = true;
  if (!musicaAbierta()) abrirMusica(null, 'youtube'); else if ($('#musica').dataset.vista !== 'youtube') irMusica('youtube');
  else $('#yt-lista').innerHTML = ytFilas();
  try { yt.res = (await api('/api/youtube?q=' + encodeURIComponent(q))).resultados; }
  catch (e) { yt.res = []; fallo(e); }
  yt.cargando = false;
  const l = $('#yt-lista'); if (l) l.innerHTML = ytFilas();
}

async function buscarMusica(donde, q) {
  q = (q || '').trim();
  if (!q) return aviso('Escribí qué buscar.', { error: true });
  if (donde === 'youtube') return buscarYouTube(q);
  if (donde === 'spotify' && esYtm()) return enLinea() ? buscarYtm(q) : aviso('Sin conexión: YouTube Music necesita internet.');
  if (donde === 'spotify' && enLinea() && (spo.estado ? spo.estado.conectado : await api('/api/spotify').then(e => (spo.estado = e).conectado).catch(() => false))) return buscarSpotify(q);
  try {
    const r = await api('/api/buscar-musica', { donde, q });
    aviso(`Buscando "${q}" en ${r.donde}.`);
  } catch (e) { fallo(e); }
}

// en la ficha del juego: su banda sonora, si esta bajada, y buscarla afuera
function musicaDelJuego(j) {
  const d = estado.musica?.find(x => x.juego?.id === j.id);
  const q = esc(j.nombre) + ' soundtrack';
  return `<div class="musica-del-juego">
    <span>Música</span>
    ${d ? `<button class="boton fantasma chico" data-disco="${d.id}">${icono('nota')} Su banda sonora</button>` : ''}
    <button class="fuente-chica mj-fuente" data-fuente="spotify" data-buscar-en="spotify" data-q="${q}" style="--c:${FUENTES.spotify.color}" title="Buscar la banda sonora en Spotify"><span class="mj-ico" aria-hidden="true"><i></i><i></i><i></i></span>Spotify</button>
    <button class="fuente-chica mj-fuente" data-fuente="youtube" data-buscar-en="youtube" data-q="${q}" style="--c:${FUENTES.youtube.color}" title="Buscar la banda sonora en YouTube"><span class="mj-ico" aria-hidden="true"><b></b></span>YouTube</button>
  </div>`;
}

/* =====================================================================================
   YouTube como una fuente mas del reproductor.
   Cada busqueda es un "disco" (id 'yt:...') con sus videos como temas. El elemento <audio> le pasa al video
   lo que le piden (play, pausa, volumen, tiempo) y repite sus avisos (play, pause, timeupdate, ended):
   asi la barra, el disco de arriba, el flotante, las teclas, el fundido y "lo ultimo que sono" andan igual.
   El video vive en una caja fija que se acomoda sobre su hueco en la ficha de musica o, con la ficha cerrada,
   queda flotando en la esquina. Tocandola se abre la ficha.
   ===================================================================================== */
const ytDiscos = new Map();
try { for (const d of JSON.parse(localStorage.ytDiscos || '[]')) ytDiscos.set(d.id, d); } catch { }
function discoPorId(id) {
  const s = String(id);
  const x = s.startsWith('sp:') ? spDiscos.get(id) : s.startsWith('yt:') ? ytDiscos.get(id) : estado.musica?.find(d => d.id === id);
  // si no esta entre los ultimos: los de internet marcados para el amanecer, o un video de YouTube visto como disco de secciones
  return x || (esOnline(id) ? discosAlba[id] : undefined) || ytSecciones.get(id);
}
function guardarYT() {
  const ult = [...ytDiscos.values()].slice(-6);   // los ultimos 6 alcanzan para "lo ultimo que sono"
  localStorage.ytDiscos = JSON.stringify(ult);
}
const ytActual = () => { const x = rep.yt && discoPorId(rep.disco); return x ? x.formatos.YT[rep.i] : null; };
// la tapa de cualquier disco de YouTube (tambien los guardados para el amanecer)
function ytTapa(id) { const x = discoPorId(id), t = x?.formatos.YT[rep.disco === id ? rep.i : (x.actual || 0)]; return t ? `https://i.ytimg.com/vi/${t.vid}/hqdefault.jpg` : ''; }
// los temas oficiales (canales "Artista - Topic" de YouTube Music) son una imagen quieta: se muestran como disco; el resto, como video
const esOficial = t => /\s-\s(Topic|Tema)$/i.test(t?.artista || '');
const ytConVideo = () => rep.yt && !esOficial(ytActual());
const aSeg = d => (d || '').split(':').reduce((s, n) => s * 60 + (+n || 0), 0);

function ytDesdeBusqueda(k) {
  if (!yt.res?.length) return;
  const id = 'yt:' + yt.q.trim().toLowerCase();
  ytDiscos.delete(id);   // queda al final (es el mas nuevo)
  ytDiscos.set(id, { id, yt: true, origen: 'youtube', nombre: yt.q, corto: 'YouTube', tapa: true,
    formatos: { YT: yt.res.map(v => ({ titulo: v.titulo, artista: v.canal, seg: aSeg(v.duracion), vid: v.id })) } });
  rep.disco === id ? null : (rep.historial = [], rep.sonados = new Set());
  tocar(id, 'YT', k);
  if (musicaAbierta()) pintarMusica($('#musica').dataset.vista || 'youtube');
}

// ---------- el reproductor de YouTube (su API para controlarlo desde aca) ----------
const yp = { player: null, listo: false, estado: -1, cola: null, reloj: 0, emitido: '' };
function ytCaja() {
  let c = $('#yt-caja');
  if (c) return c;
  c = document.createElement('div'); c.id = 'yt-caja'; c.className = 'yt-caja'; c.hidden = true;
  c.innerHTML = `<div class="yt-marco"><span class="yt-m-titulo"></span><i class="yt-perfo" aria-hidden="true"></i><div class="yt-pantalla"><div id="yt-jugador"></div></div><i class="yt-perfo abajo" aria-hidden="true"></i></div>
    <button type="button" class="yt-abrir" aria-label="Abrir la música" title="Abrir la música"></button>`;
  document.body.append(c);
  c.querySelector('.yt-abrir').addEventListener('click', () => abrirMusica(null, 'inicio'));
  return c;
}
function ytCargarApi() {
  if (window.YT?.Player || $('#yt-api')) return;
  const s = document.createElement('script'); s.id = 'yt-api'; s.src = 'https://www.youtube.com/iframe_api'; document.head.append(s);
  s.onerror = () => fallo(new Error('No pude cargar YouTube: ¿hay conexión?'));
}
window.onYouTubeIframeAPIReady = () => {
  ytCaja();
  // la cola puede ser un tramo (una seccion suelta): al crear el reproductor va solo el video, y el tramo se pide al estar listo
  const cola = yp.cola && typeof yp.cola === 'object' ? yp.cola.videoId : yp.cola;
  yp.player = new YT.Player('yt-jugador', {
    host: 'https://www.youtube-nocookie.com', width: '100%', height: '100%', videoId: cola || undefined,
    playerVars: { autoplay: 1, rel: 0, playsinline: 1, modestbranding: 1, iv_load_policy: 3, origin: location.origin },
    events: {
      onReady: () => { yp.listo = true; ytVolumen(); if (yp.cola) { yp.player.loadVideoById(yp.cola); yp.cola = null; } },
      onStateChange: e => ytEstado(e.data),
      onError: e => ytError(e.data),
    },
  });
};
// una seccion se pide a YouTube como un tramo: desde su comienzo hasta el de la siguiente
const ytTramo = t => ({ videoId: t.vid, startSeconds: t.desde, ...(t.hasta ? { endSeconds: t.hasta } : {}) });
function ytTocar(t) {
  // el cuadro de pelicula del disquito aparece recien cuando el video arranca de verdad (ver ytEstado)
  yp.arranco = false; refrescarAhora();
  if (t?.vid) {   // los ultimos 6 videos que sonaron, para volver a ponerlos
    const l = ytVistos().filter(v => v.vid !== t.vid);
    const nombre = t.desde != null ? (discoPorId(rep.disco)?.nombre || t.titulo) : t.titulo;
    l.unshift({ vid: t.vid, titulo: nombre, artista: t.artista || '', seg: t.desde != null ? 0 : t.seg || 0 });
    localStorage.ytVistos = JSON.stringify(l.slice(0, 6));
    const c = $('#yt-vistos'); if (c) c.innerHTML = ytVistosHtml();
  }
  yp.cap = -1;
  ytCaja();
  ytMarco(t);
  if (yp.listo) yp.player.loadVideoById(t.vid);
  else { yp.cola = t.vid; ytCargarApi(); }
  requestAnimationFrame(ubicarYT);
  ytCargarCaps(t); if (t?.caps) setTimeout(ytPintarCaps);
  if (t?.desde != null) { if (yp.listo) yp.player.loadVideoById(ytTramo(t)); else yp.cola = ytTramo(t); }
  vigilarYT(t);
}
function ytMarco(t) {
  const c = ytCaja();
  c.querySelector('.yt-m-titulo').textContent = t?.titulo || '';
  c.classList.toggle('oficial', esOficial(t));
  c.classList.remove('cambia'); void c.offsetWidth; c.classList.add('cambia');
}
function ytPlay() { if (yp.listo) yp.player.playVideo(); return Promise.resolve(); }
function ytPausa() { if (yp.listo) yp.player.pauseVideo(); }
function ytSoltar() {   // deja de ser la fuente: se para el video y se esconde la caja
  // el primer video de la sesion queda en cola mientras carga el reproductor de YouTube: si se pasa a otra cosa
  // en ese rato, la cola se vacia (si no, el video arrancaba igual al cargar)
  yp.cola = null; clearTimeout(yp.vigia);
  if (yp.listo) yp.player.stopVideo();
  rep.yt = false; yp.estado = -1; yp.emitido = ''; clearInterval(yp.reloj);
  ubicarYT();
  // lo que quedaba del video en la pagina (su lugar vacio y sus secciones) se va: queda una sola tira de pelicula
  $$('#musica .yt-hueco.grande').forEach(h => { h.outerHTML = '<div class="yt-tira-sola" aria-hidden="true"></div>'; });
  $$('#musica #yt-caps').forEach(c => { c.hidden = true; c.innerHTML = ''; });
}
function ytVolumen() {
  if (!yp.listo) return;
  const v = HTMLMediaElement.prototype, vol = Object.getOwnPropertyDescriptor(v, 'volume').get.call(audio), mudo = Object.getOwnPropertyDescriptor(v, 'muted').get.call(audio);
  yp.player.setVolume(Math.round(vol * 100)); mudo ? yp.player.mute() : yp.player.unMute();
}
function emitir(tipo) { audio.dispatchEvent(new Event(tipo)); }
function ytEstado(e) {
  if (!rep.yt) {   // ya suena otra cosa: los avisos viejos del video no cuentan
    if ((e === 1 || e === 3) && yp.listo) yp.player.stopVideo();   // y si YouTube suena sin ser lo que suena en la app, se lo para
    return;
  }
  yp.estado = e;
  if (e === 1) callarNativo();
  if (e === 1) {
    if (yp.emitido !== 'play') { yp.emitido = 'play'; emitir('play'); }
    clearInterval(yp.reloj); yp.reloj = setInterval(() => emitir('timeupdate'), 250);
  } else if (e === 2) {
    clearInterval(yp.reloj); if (yp.emitido !== 'pause') { yp.emitido = 'pause'; emitir('pause'); }
  } else if (e === 0) {
    clearInterval(yp.reloj); yp.emitido = 'pause'; emitir('pause'); emitir('ended');
  }
  if (rep.yt && e === 1 && !yp.arranco) { yp.arranco = true; refrescarAhora(); }
}
async function ytError(codigo) {
  const no = codigo === 101 || codigo === 150 || codigo === 100;
  const x = discoPorId(rep.disco), i = rep.i, t = x?.formatos?.YT?.[i];
  // 19/12: un tema con titulo y artista (los de YouTube Music) que no se deja ver fuera de YouTube: antes de saltearlo,
  // se prueba otra version del mismo tema (la cancion oficial o el video), hasta 2 por tema
  if (no && t?.titulo && t.artista && t.desde == null && (t.probados?.length || 0) < 3) {
    t.probados = [...new Set([...(t.probados || []), t.original || t.vid, t.vid])];
    t.original ||= t.vid;
    const r = await api(`/api/ytmusic/alternativa?titulo=${encodeURIComponent(t.titulo)}&artista=${encodeURIComponent(t.artista)}&evitar=${t.probados.join(',')}`).catch(() => null);
    const otro = r?.vids?.[0];
    if (otro && rep.disco === x.id && rep.i === i) {   // sigue en el mismo tema: probar la otra version sin cortar la lista
      t.vid = otro;
      aviso('Esa versión no se puede ver fuera de YouTube: pruebo otra del mismo tema.', { ms: 3500 });
      return ytTocar(t);
    }
    if (rep.disco !== x.id || rep.i !== i) return;   // ya paso a otra cosa mientras buscaba
  }
  aviso(no ? 'Ese video no se puede ver fuera de YouTube: paso al siguiente.' : 'YouTube no pudo reproducir ese video.', { error: true });
  if (x && rep.i + 1 < x.formatos.YT.length) controlReproductor('sig'); else { yp.emitido = 'pause'; emitir('pause'); }
}
// el <audio> le pasa al video lo que le piden mientras suena YouTube
for (const prop of ['paused', 'currentTime', 'duration', 'volume', 'muted']) {
  const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, prop);
  Object.defineProperty(audio, prop, {
    configurable: true,
    get() {
      if (!rep.yt) return d.get.call(audio);
      if (prop === 'paused') return !(yp.estado === 1 || yp.estado === 3);
      if (!yp.listo) return prop === 'currentTime' || prop === 'duration' ? 0 : d.get.call(audio);
      if (prop === 'currentTime') return yp.player.getCurrentTime() || 0;
      if (prop === 'duration') return yp.player.getDuration() || 0;
      return d.get.call(audio);
    },
    set(v) {
      if (d.set && !(rep.yt && prop === 'currentTime')) d.set.call(audio, v);
      if (!rep.yt || !yp.listo) return;
      if (prop === 'currentTime') yp.player.seekTo(v, true);
      else if (prop === 'volume' || prop === 'muted') ytVolumen();
    },
  });
}

// ---------- donde se ve el video: sobre su hueco en la ficha de musica, flotando en la esquina o escondido ----------
let ytScroll = 0;
// 16/12: la caja del video va ADENTRO de su hueco (con moveBefore el video se muda sin recargarse), asi se mueve con
// la pagina como cualquier otra cosa. Antes iba fija encima y se reubicaba al scrollear: llegaba tarde y parecia flotar.
const ytMudable = typeof Element.prototype.moveBefore === 'function';
function ytAlCuerpo() {
  const c = $('#yt-caja');
  if (!ytMudable || !c || c.parentElement === document.body) return;
  document.body.moveBefore(c, null);
  c.classList.remove('adentro');
}
// 17/12: con la barra abierta y un video que se ve, la barra pasa a ser una ventanita en la esquina con el video arriba.
// Mientras viaja al disco (o vuelve) el video queda adentro, asi se lo ve achicarse hasta su cuadro de pelicula.
function ytEnBarra(hueco) {
  const barra = $('#reproductor');
  return !!barra && ytMudable && !hueco && ytConVideo() && (rep.vistaVisible === 'barra' || barra.classList.contains('viajando'));
}
function ubicarYT() {
  const c = $('#yt-caja'), barra = $('#reproductor');
  const ponerBarra = si => {
    barra?.classList.toggle('con-video', si);
    $$('#reproductor .rep-fijar, #reproductor .rep-achicar').forEach(b => { b.hidden = !si; });
  };
  if (!c) return ponerBarra(false);
  if (!rep.yt) { ytAlCuerpo(); c.hidden = true; document.body.classList.remove('yt-flotando'); ponerBarra(false); return; }
  c.hidden = false;
  const hueco = musicaAbierta() && ytConVideo() ? $('#musica .yt-hueco') : null;
  const enBarra = ytEnBarra(hueco);
  ponerBarra(enBarra);
  let modo;
  if (enBarra) {
    const lugar = $('#rep-video');
    if (c.parentElement !== lugar) lugar.moveBefore(c, null);
    c.classList.add('adentro');
    for (const k of ['left', 'top', 'width', 'height', 'clipPath', 'visibility']) c.style[k] = '';
    modo = 'en-barra';
  } else if (hueco && ytMudable) {
    if (c.parentElement !== hueco) hueco.moveBefore(c, null);
    c.classList.add('adentro');
    for (const k of ['left', 'top', 'width', 'height', 'clipPath', 'visibility']) c.style[k] = '';
    modo = 'en-ficha';
  } else if (hueco) {
    const r = hueco.getBoundingClientRect();
    modo = 'en-ficha';
    Object.assign(c.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    // va encima de la ficha (asi el video no se recarga), pero se recorta a lo que se ve de ella: parece que esta adentro
    const v = $('#musica').getBoundingClientRect();
    const arriba = Math.max(0, v.top - r.top), abajo = Math.max(0, r.bottom - v.bottom);
    c.style.clipPath = arriba || abajo ? `inset(${arriba}px 0 ${abajo}px 0)` : '';
    c.style.visibility = arriba + abajo >= r.height ? 'hidden' : '';
  } else if (false) {   // ventana flotante: apagada por ahora (ver PENDIENTES)
    modo = 'flotante';
    const w = Math.min(340, innerWidth * .3), h = w * 9 / 16 + 44, abajo = rep.vista === 'barra' ? 112 : 22;
    Object.assign(c.style, { left: (innerWidth - w - 22) + 'px', top: (innerHeight - h - abajo) + 'px', width: w + 'px', height: h + 'px' });
  } else {
    ytAlCuerpo();
    modo = 'escondido';   // sigue sonando, pero no se ve (ficha abierta con un tema oficial, o el flotante oculto)
  }
  c.dataset.modo = modo;
  document.body.classList.toggle('yt-flotando', modo === 'flotante');
}
addEventListener('resize', () => rep.yt && ubicarYT());
document.addEventListener('scroll', ev => {
  if (!rep.yt || ev.target.id !== 'musica') return;
  const c = $('#yt-caja'); c?.classList.add('sin-viaje');   // mientras scrolleas, pegado al hueco (sin transicion)
  ubicarYT(); clearTimeout(ytScroll); ytScroll = setTimeout(() => c?.classList.remove('sin-viaje'), 120);
}, { capture: true, passive: true });
// la lista de resultados marca el que suena
audio.addEventListener('play', () => { if (rep.yt) { const l = $('#yt-lista'); if (l) l.innerHTML = ytFilas(); ytMarco(ytActual()); } });

/* =====================================================================================
   Cada fuente con su "Sonando", y YouTube con su propia forma: las secciones del video
   (los capitulos de YouTube, o las marcas de tiempo de la descripcion) como si fueran temas.
   ===================================================================================== */
// el video se esconde tambien si la musica se cierra por otro camino (se mira el atributo hidden)
new MutationObserver(() => { if (rep.yt) requestAnimationFrame(ubicarYT); }).observe($('#musica'), { attributes: true, attributeFilter: ['hidden'] });

const ytPidiendo = new Set();
function ytCaps() {
  const t = ytActual(); if (!t) return null;
  if (t.desde != null) return discoPorId(rep.disco).formatos.YT.map(s => ({ t: s.desde, titulo: s.titulo }));   // sonando una seccion: las secciones del video son las del disco
  return t.caps || null;
}
function capIdx(c, s) { let k = 0; for (let i = 0; i < c.length; i++) { if (c[i].t <= s + .25) k = i; else break; } return k; }
function ytCapActual() { const c = ytCaps(); return c?.length ? c[capIdx(c, audio.currentTime)] : null; }
function ytDur() { return audio.duration || ytActual()?.seg || 0; }
function ytMarcas() {
  const c = ytCaps(), d = ytDur();
  if (!c?.length || !d) return '';
  return `<div class="caps-marcas" aria-hidden="true">${c.slice(1).map(x => `<i style="left:${(x.t / d * 100).toFixed(3)}%"></i>`).join('')}</div>`;
}
// la lista de secciones de la tarjeta, con el amanecer al lado de cada una
function ytCapsLista() {
  const c = ytCaps();
  if (!c?.length) return '<div class="yt-caps-caja" id="yt-caps" hidden></div>';
  const t = ytActual(), x = t.desde != null ? discoPorId(rep.disco) : ytDiscoCaps(t), m = marcasArranque();
  const k = capIdx(c, audio.currentTime), n = x ? x.formatos.YT.filter(s => estaMarcado(m, x.id, s.titulo)).length : 0;
  return `<div class="yt-caps-caja" id="yt-caps">
    <p class="yt-caps-titulo">${c.length} secciones del video${n ? ` · <span class="caps-alba-n">${icono('alba')}${n}</span>` : ''}</p>
    <ol class="yt-caps">${c.map((s, i) => { const si = x && estaMarcado(m, x.id, s.titulo); return `<li><button type="button" class="yt-cap${i === k ? ' sonando' : ''}" data-cap="${i}" style="--k:${Math.min(i, 24)}">
      <span class="yt-cap-t">${mmss(s.t)}</span><span class="yt-cap-n">${esc(s.titulo)}</span>${EQ}${x ? `<span class="tema-alba cap-alba${si ? ' si' : ''}" role="button" tabindex="0" data-arranque="${esc(s.titulo)}" data-disco-id="${x.id}" aria-pressed="${si}" aria-label="Que esta seccion suene al abrir" title="Que esta seccion suene al abrir">${icono('alba')}</span>` : ''}</button></li>`; }).join('')}</ol>
  </div>`;
}
async function ytCargarCaps(t) {
  if (t?.desde != null) return;   // una seccion suelta ya es parte de un disco de secciones
  if (!t || t.caps || ytPidiendo.has(t.vid)) return;
  ytPidiendo.add(t.vid);
  try { t.caps = (await api('/api/youtube/capitulos?v=' + encodeURIComponent(t.vid))).capitulos; } catch { t.caps = []; }
  ytPidiendo.delete(t.vid); guardarYT();
  if (ytActual() === t) { yp.cap = -1; ytPintarCaps(); ytSeccion(); }
}
// llegaron las secciones (o cambio el video): se arman la lista y las marquitas de la barra
function ytPintarCaps() {
  if (!musicaAbierta()) return;
  const caja = $('#yt-caps'); if (caja) caja.outerHTML = ytCapsLista();
  const pista = $('.sonando-ahora.con-video .pista');
  if (pista) { pista.querySelector('.caps-marcas')?.remove(); pista.insertAdjacentHTML('afterbegin', ytMarcas()); }
}

// a cada paso del video: si cambio la seccion se anuncia; al cambiar se ilumina su marquita, y la seccion que suena se va llenando
function ytSeccion() {
  const antes = yp.cap; ytAnunciarSeccion();
  const c = rep.yt ? ytCaps() : null; if (!c?.length || !musicaAbierta()) return;
  const k = yp.cap;
  if (antes !== k && antes !== -1 && k > 0) {
    const m = $$('.caps-marcas i')[k - 1];
    if (m) { m.classList.remove('brilla'); void m.offsetWidth; m.classList.add('brilla'); }
  }
  const b = $$('#yt-caps .yt-cap')[k]; if (!b) return;
  const ini = c[k].t, fin = c[k + 1]?.t ?? ytDur();
  b.style.setProperty('--cp', fin > ini ? Math.min(1, Math.max(0, (audio.currentTime - ini) / (fin - ini))).toFixed(4) : 0);
}
// cambia la seccion que suena: su nombre en la tarjeta, en la barra de abajo, en los controles de Windows y en el anuncio de arriba
function ytAnunciarSeccion() {
  if (!rep.yt) return;
  const c = ytCaps(); if (!c?.length) return;
  const k = capIdx(c, audio.currentTime);
  if (k === yp.cap) return;
  const primera = yp.cap === -1 || yp.cap === undefined; yp.cap = k;
  const cap = c[k], t = ytActual();
  $('#rep-tema').textContent = cap.titulo; $('#rep-disco').textContent = t.titulo;
  if (!primera) anunciarTema(cap.titulo, t.artista, t.titulo);
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: cap.titulo, album: t.titulo, artist: t.artista || 'YouTube',
    artwork: [{ src: `https://i.ytimg.com/vi/${t.vid}/hqdefault.jpg` }] });
  if (!musicaAbierta()) return;
  const ca = $('#yt-cap-actual');
  if (ca) { ca.hidden = false; ca.textContent = cap.titulo; ca.classList.remove('cambia'); void ca.offsetWidth; ca.classList.add('cambia'); }
  const lista = $('#yt-caps .yt-caps');
  if (lista) {
    $$('.yt-cap', lista).forEach((b, i) => b.classList.toggle('sonando', i === k));
    const li = lista.children[k];
    if (li) lista.scrollTo({ top: li.offsetTop - lista.clientHeight / 2 + li.offsetHeight / 2, behavior: primera ? 'auto' : 'smooth' });
  }
}
audio.addEventListener('timeupdate', ytSeccion);

// tocar una seccion la pone a sonar; pasar el mouse por la barra dice que seccion es
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-cap]'); if (!b || !rep.yt || ev.target.closest('[data-arranque]')) return;
  const c = ytCaps(); if (!c) return;
  if (ytActual()?.desde != null) return tocar(rep.disco, 'YT', +b.dataset.cap);
  audio.currentTime = c[+b.dataset.cap].t;
  if (audio.paused) audio.play();
});
document.addEventListener('pointermove', ev => {
  const p = ev.target.closest?.('.sonando-ahora.con-video .pista'); if (!p) return;
  const c = ytCaps(), d = ytDur(); if (!d) return;
  const r = p.getBoundingClientRect(), s = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * d;
  p.title = c?.length ? `${mmss(s)} · ${c[capIdx(c, s)].titulo}` : mmss(s);
}, { passive: true });

// ---------- el video sigue a su hueco mientras la musica se abre (el panel entra deslizando) ----------
function seguirHueco(ms = 900) {
  const c = $('#yt-caja'); if (!c || !rep.yt) return;
  const fin = performance.now() + ms;
  c.classList.add('sin-viaje');
  const paso = () => { ubicarYT(); if (performance.now() < fin) requestAnimationFrame(paso); else c.classList.remove('sin-viaje'); };
  requestAnimationFrame(paso);
}
new MutationObserver(() => { if (rep.yt) seguirHueco(500); }).observe($('#musica'), { attributes: true, attributeFilter: ['hidden'] });

// Secciones de YouTube con el amanecer: cada video con secciones es tambien un "disco" (id 'yt:caps:<video>')
// cuyos temas son sus secciones. Una seccion suena desde su comienzo y corta donde empieza la siguiente.
const ytSecciones = new Map();
const ytCapsId = vid => 'yt:caps:' + vid;
function ytDiscoCaps(t) {
  if (!t?.caps?.length) return null;
  const id = ytCapsId(t.vid);
  let x = ytSecciones.get(id) || discosAlba[id];
  if (!x) {
    const c = t.caps, fin = t.seg || 0;
    x = { id, yt: true, origen: 'youtube', nombre: t.titulo, corto: t.titulo, tapa: true,
      formatos: { YT: c.map((s, k) => { const hasta = c[k + 1]?.t || fin || 0; return { titulo: s.titulo, artista: t.artista, vid: t.vid, desde: s.t, hasta, seg: hasta ? hasta - s.t : 0 }; }) } };
  }
  ytSecciones.set(id, x);
  return x;
}

// YouTube: los ultimos 6 videos que sonaron, chiquitos, para volver a ponerlos
function ytVistos() { try { return JSON.parse(localStorage.ytVistos || '[]'); } catch { return []; } }
function ytVistosHtml() {
  const l = ytVistos(); if (!l.length) return '';
  const ahora = rep.yt ? ytActual()?.vid : null;
  return `<h3 class="musica-seccion yt-vistos-h">Lo último que viste</h3>
    <div class="yt-vistos">${l.map((v, k) => `<button type="button" class="yt-visto${v.vid === ahora ? ' sonando' : ''}" data-yt-visto="${k}" title="${esc(v.titulo)}">
      <span class="yt-visto-img"><img src="https://i.ytimg.com/vi/${esc(v.vid)}/mqdefault.jpg" alt="" loading="lazy">${v.seg ? `<span class="yt-visto-dur">${mmss(v.seg)}</span>` : ''}</span>
      <span class="yt-visto-t">${esc(v.titulo)}</span><small>${esc(v.artista)}</small></button>`).join('')}</div>`;
}
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-yt-visto]'); if (!b) return;
  const l = ytVistos(), id = 'yt:vistos';
  ytDiscos.delete(id);
  ytDiscos.set(id, { id, yt: true, origen: 'youtube', nombre: 'Lo último que viste', corto: 'YouTube', tapa: true,
    formatos: { YT: l.map(v => ({ titulo: v.titulo, artista: v.artista, seg: v.seg, vid: v.vid })) } });
  rep.historial = []; rep.sonados = new Set();
  tocar(id, 'YT', +b.dataset.ytVisto);
  if (musicaAbierta()) pintarMusica($('#musica').dataset.vista || 'youtube');
});

// con la ventana oculta el navegador no deja arrancar un video nuevo (ver siguienteLista): si igual quedo uno
// esperando, arranca apenas se vuelve a la ventana
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && rep.yt && yp.listo && ![1, 2].includes(yp.estado) && yp.emitido !== 'pause') yp.player.playVideo();
});

// Si el video no arranca solo (el navegador no deja que un video suene sin un toque antes), se insiste una vez,
// y si igual no, arranca con el primer toque o tecla
function vigilarYT(t) {
  clearTimeout(yp.vigia);
  yp.vigia = setTimeout(() => {
    if (!rep.yt || ytActual()?.vid !== t?.vid || document.hidden || !yp.listo) return;
    if ([1, 2, 3].includes(yp.estado)) return;   // suena, cargando, o lo pausaste vos
    yp.player.playVideo();
    setTimeout(() => {
      if (!rep.yt || [1, 2, 3].includes(yp.estado)) return;
      const seguir = () => { removeEventListener('pointerdown', seguir, true); removeEventListener('keydown', seguir, true); if (rep.yt && ![1, 3].includes(yp.estado)) yp.player.playVideo(); };
      addEventListener('pointerdown', seguir, true); addEventListener('keydown', seguir, true);
    }, 1500);
  }, 3500);
}
