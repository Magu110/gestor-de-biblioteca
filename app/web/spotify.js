/* Gestor de biblioteca: Spotify (tu cuenta, buscar, y el reproductor de Spotify como fuente). */
'use strict';

/* ---------- Spotify con tu cuenta: tus listas y lo ultimo que escuchaste, con el reproductor de Spotify incrustado ---------- */
const spo = { estado: null, datos: null, embed: null, cargando: false };
function spotifyCuenta() {
  if (typeof esYtm === 'function' && esYtm()) return ytmCuenta();   // el interruptor de "Reproductores stream"
  const e = spo.estado;
  if (!e) { cargarSpotify(); return `<div class="cargando">${icono('recargar').replace('<svg', '<svg class="girar"')}</div>`; }
  if (!e.configurado) return `<div class="spo-pasos">
      <h3 class="musica-seccion">Conectar tu cuenta (una sola vez)</h3>
      <ol>
        <li>Entrá a <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">developer.spotify.com/dashboard</a> con tu cuenta de Spotify y tocá <b>Create app</b>.</li>
        <li>Nombre y descripción, los que quieras. En <b>Redirect URI</b> pegá <code>${esc(e.vuelta)}</code> y tocá Add. Marcá <b>Web API</b> y guardá.</li>
        <li>Copiá el <b>Client ID</b> de la app y pegalo acá:</li>
      </ol>
      <form class="buscar-musica" data-spotify-client><input name="cid" placeholder="Client ID (32 letras y números)" autocomplete="off" spellcheck="false"><button class="boton">Guardar</button></form>
    </div>`;
  if (!e.conectado) return `<div class="spo-pasos"><p>Falta darle permiso a Save Room para leer tus listas (solo lectura).</p>
      <a class="boton" href="/spotify/entrar?t=${encodeURIComponent(TOKEN)}">Conectar con Spotify</a>
      <button class="boton fantasma" data-spotify-cambiar>Cambiar el Client ID</button></div>`;
  const d = spo.datos;
  if (!d) return `<div class="cargando">${icono('recargar').replace('<svg', '<svg class="girar"')}</div>`;
  return `<div class="spo-cuenta">
      ${e.reproducir ? '' : `<div class="alerta">${icono('aviso')}<span>Para escuchar los temas completos (con tu Premium) hace falta un permiso más. <a class="boton chico" href="/spotify/entrar?t=${encodeURIComponent(TOKEN)}">Volver a conectar</a></span></div>`}
      <p class="musica-sub">Conectado como <b>${esc(d.usuario || '')}</b>${d.sonando ? ` · ${d.sonando.sonando ? 'Suena' : 'En pausa'}: ${esc(d.sonando.nombre)}, ${esc(d.sonando.artista)}` : ''} · <button class="enlace" data-spotify-salir>Desconectar</button></p>
      <div class="spo-reproductor" id="spo-reproductor"${spo.embed ? '' : ' hidden'}>${spo.embed ? spoIframe(spo.embed) : ''}</div>
      ${spoBiblioteca()}
      ${spoRecientes()}
      <p class="nota">Se escucha con el reproductor de Spotify: si en este navegador iniciaste sesión en open.spotify.com, los temas suenan completos; si no, 30 segundos.</p>
    </div>`;
}
const spoIframe = que => `<iframe src="https://open.spotify.com/embed/${que}?utm_source=generator&theme=0" title="Reproductor de Spotify" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>`;
async function cargarSpotify() {
  if (!spo.cargando) {
    spo.cargando = true;
    try {
      spo.estado = await api('/api/spotify');
      if (spo.estado.conectado) spo.datos = await api('/api/spotify/datos');
    } catch (e) { fallo(e); spo.estado = spo.estado || { configurado: false, conectado: false, vuelta: 'http://127.0.0.1:47820/spotify/vuelta' }; }
    spo.cargando = false;
    const el = $('#spotify-cuenta'); if (el) el.innerHTML = spotifyCuenta();
    const sub = $('#musica[data-vista="spotify"] .buscar-cabeza .musica-sub');
    if (sub && !spo.estado.conectado && !esYtm()) sub.textContent = `La búsqueda se abre ${estado.spotifyApp ? 'en la app de Spotify' : 'en Spotify, en el navegador'}.`;
  }
  // con permiso de reproducir, el reproductor se prepara al abrir la pestaña de Spotify (asi el primer tema arranca al toque)
  if (spPuede() && enLinea()) spCargarSdk();
}
document.addEventListener('submit', async ev => {
  if (!ev.target.matches('[data-spotify-client]')) return;
  ev.preventDefault();
  try { spo.estado = await api('/api/spotify/client', { client_id: ev.target.cid.value }); $('#spotify-cuenta').innerHTML = spotifyCuenta(); }
  catch (e) { fallo(e); }
});
document.addEventListener('click', async ev => {
  const t = ev.target.closest('[data-spo], [data-spotify-salir], [data-spotify-cambiar]'); if (!t || ev.target.closest('[data-arranque]')) return;
  if (t.dataset.spo && spPuede()) return spDesdeVista(t);
  if (t.dataset.spo) {
    spo.embed = t.dataset.spo; audio.pause();
    const r = $('#spo-reproductor'); r.innerHTML = spoIframe(spo.embed); r.hidden = false; r.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return;
  }
  try {
    if ('spotifySalir' in t.dataset) { spo.estado = await api('/api/spotify/salir', {}); spo.datos = null; }
    else spo.estado = { ...spo.estado, configurado: false };
    $('#spotify-cuenta').innerHTML = spotifyCuenta();
  } catch (e) { fallo(e); }
});
// volviendo de conectar: se abre la pestaña de Spotify
{
  const p = new URLSearchParams(location.search).get('spotify');
  if (p) {
    history.replaceState(null, '', '/');
    if (p === 'ok') setTimeout(() => { aviso('Spotify conectado.'); abrirMusica(null, 'spotify'); }, 800);
    else setTimeout(() => fallo(new Error(p)), 800);
  }
}

/* =====================================================================================
   Spotify como fuente del reproductor (con Premium): el administrador es un dispositivo de tu cuenta
   (Web Playback SDK). Igual que YouTube: cada lista es un "disco" y el <audio> le pasa las ordenes.
   Se toca un tema por vez, asi siguiente, anterior y el azar son los del administrador.
   ===================================================================================== */
const spDiscos = new Map();
try { for (const d of JSON.parse(localStorage.spDiscos || '[]')) spDiscos.set(d.id, d); } catch { }
function guardarSP() { localStorage.spDiscos = JSON.stringify([...spDiscos.values()].slice(-6)); }
// la tapa: la del tema; si no trae, la del album que Spotify dice que esta sonando (sp.img, si es de este mismo tema);
// despues la de la lista. Asi el disquito, el disco flotante y la ficha de musica muestran lo mismo
function spTapa(id) {
  const x = spDiscos.get(id), t = x?.formatos.SP[rep.disco === id ? rep.i : (x.actual || 0)];
  if (t?.img) return t.img;
  if (rep.disco === id && sp.img && t?.uri && sp.imgUris?.includes(t.uri)) return sp.img;
  return x?.img || (rep.disco === id && sp.img) || '';
}
const sp = { player: null, listo: false, device: null, falla: '', pausado: true, pos: 0, dur: 0, t0: 0, emitido: '', reloj: 0, uri: '', pedido: null, turno: 0 };
const spPuede = () => !!(spo.estado?.reproducir && !sp.falla);
const spPos = () => sp.pos + (sp.pausado ? 0 : performance.now() - sp.t0);
async function spToken() { return (await api('/api/spotify/token')).token; }

async function spDesdeVista(b) {
  const [tipo, sid] = b.dataset.spo.split('/');
  try {
    let id, x, k = 0;
    if (tipo === 'playlist') {
      id = 'sp:' + sid;
      const l = spo.datos.listas.find(p => p.id === sid);
      b.classList.add('cargando-lista');
      const temas = (await api('/api/spotify/lista?id=' + encodeURIComponent(sid))).temas;
      b.classList.remove('cargando-lista');
      if (!temas.length) return aviso('Esa lista no tiene temas para escuchar acá.');
      x = { id, sp: true, origen: 'spotify', nombre: l?.nombre || 'Lista', corto: l?.nombre || 'Spotify', tapa: true, img: l?.img, formatos: { SP: temas } };
      if (rep.azar) k = Math.floor(Math.random() * temas.length);
    } else {
      id = 'sp:recientes';
      const temas = spo.datos.recientes.filter(t => t.uri).map(t => ({ titulo: t.nombre, artista: t.artista, uri: t.uri, seg: t.seg, img: t.img_grande || t.img }));
      x = { id, sp: true, origen: 'spotify', nombre: 'Lo último que escuchaste', corto: 'Spotify', tapa: true, formatos: { SP: temas } };
      k = Math.max(0, temas.findIndex(t => t.uri === 'spotify:track:' + sid));
    }
    spDiscos.delete(id); spDiscos.set(id, x);
    if (rep.disco !== id) { rep.historial = []; rep.sonados = new Set(); }
    tocar(id, 'SP', k);
  } catch (e) { b.classList.remove('cargando-lista'); fallo(e); }
}

function spCargarSdk() {
  if (window.Spotify?.Player) return window.onSpotifyWebPlaybackSDKReady();
  if ($('#sp-sdk')) return;
  const s = document.createElement('script'); s.id = 'sp-sdk'; s.src = 'https://sdk.scdn.co/spotify-player.js'; document.head.append(s);
  s.onerror = () => spFalla('No pude cargar el reproductor de Spotify: ¿hay conexión?');
}
window.onSpotifyWebPlaybackSDKReady = () => {
  if (sp.player) return;
  const v = HTMLMediaElement.prototype;
  sp.player = new Spotify.Player({ name: 'Save Room', volume: Object.getOwnPropertyDescriptor(v, 'volume').get.call(audio),
    getOAuthToken: cb => spToken().then(cb).catch(e => fallo(e)) });
  sp.player.addListener('ready', ({ device_id }) => { sp.device = device_id; sp.listo = true; sp.falla = null; sp.reintento = 0; if (sp.pedido) { const t = sp.pedido; sp.pedido = null; spTocar(t); } });
  sp.player.addListener('not_ready', () => { sp.listo = false; });
  sp.player.addListener('initialization_error', () => spFalla('Esta ventana no puede reproducir Spotify completo: le falta el componente de video protegido (Widevine). En Brave se prende en brave://settings/extensions → Widevine.'));
  // 22/12: un error de permiso suele ser el pase vencido (la PC durmio, se corto internet): se reintenta solo dos veces
  // con un pase nuevo antes de rendirse. Antes quedaba "desconectado" hasta cerrar Save Room y se veia el reproductor de muestra.
  sp.player.addListener('authentication_error', () => {
    if ((sp.reintento || 0) < 2) { sp.reintento = (sp.reintento || 0) + 1; return spReconectar(sp.pedido || spSonando(), spPos()); }
    spFalla('Spotify pidió volver a conectar: tocá «Volver a conectar» en la pestaña Spotify.');
  });
  sp.player.addListener('account_error', () => spFalla('Para escuchar completo desde acá, Spotify pide una cuenta Premium.'));
  sp.player.addListener('playback_error', e => {
    if (!rep.sp || /no list was loaded/i.test(e?.message || '')) return;   // de un tema que ya no suena
    aviso('Spotify no pudo reproducir ese tema: ' + (e?.message || ''), { error: true });
  });
  sp.player.addListener('player_state_changed', spEstado);
  sp.player.connect();
};
// al volver internet, lo que fallo por la conexion se vuelve a intentar
addEventListener('online', () => {
  if (!sp.falla) return;
  sp.falla = null; sp.reintento = 0;
  if (!sp.player) { $('#sp-sdk')?.remove(); return; }   // el SDK no habia cargado: el proximo tema lo vuelve a pedir
  spReconectar(sp.pedido || spSonando(), spPos());
});
function spFalla(texto) {
  sp.falla = texto; aviso(texto, { error: true, ms: 12000 });
  if (rep.sp) { sp.pausado = true; emitir('pause'); }
}
// los que siguen, para mandarselos juntos a Spotify: asi pasa solo de un tema al otro, sin el hueco de pedir cada uno
function spCola() {
  sp.cola = [];
  if (rep.lista) return sp.cola;   // la lista de fondo mezcla fuentes: ahi se pide de a uno
  const n = discoPorId(rep.disco)?.formatos.SP?.length || 0;
  if (rep.azar) {
    const libres = [...Array(n).keys()].filter(k => k !== rep.i && !rep.sonados.has(k));
    for (let i = libres.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [libres[i], libres[j]] = [libres[j], libres[i]]; }
    sp.cola = libres.slice(0, 40);
  } else sp.cola = [...Array(Math.max(0, Math.min(40, n - rep.i - 1))).keys()].map(k => rep.i + 1 + k);
  return sp.cola;
}
// si la lista de fondo pasaba a otra fuente mientras Spotify todavia se conectaba (o con el pedido en camino), Spotify
// arrancaba igual despues y sonaban dos cosas juntas. Cada pedido lleva un turno; soltar Spotify lo vence.
async function spTocar(t) {
  if (!rep.sp) { sp.pedido = null; return; }   // ya no es la fuente (pedido viejo de cuando se conectaba)
  const turno = ++sp.turno;
  await spPedir(t);
  if (!rep.sp && sp.turno !== turno) spCallar();   // lo soltaron mientras se pedia: que no quede sonando
}
async function spPedir(t) {
  if (sp.interno) { sp.interno = false; sp.uri = t.uri; sp.dur = (t.seg || 0) * 1000; return; }   // Spotify ya paso solo a este tema
  if (!sp.listo) { sp.pedido = t; return spCargarSdk(); }
  sp.uri = t.uri; sp.pos = 0; sp.dur = (t.seg || 0) * 1000; sp.yaSono = false;
  const temas = discoPorId(rep.disco)?.formatos.SP || [];
  const uris = [t.uri, ...spCola().map(k => temas[k]?.uri).filter(Boolean)];
  const desde = Math.round(sp.pedidoPos || 0); sp.pedidoPos = 0; if (desde) sp.pos = desde;
  try {
    const r = await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(sp.device)}`, {
      method: 'PUT', headers: { Authorization: 'Bearer ' + await spToken(), 'Content-Type': 'application/json' }, body: JSON.stringify({ uris, ...(desde ? { position_ms: desde } : {}) }) });
    if (r.status === 404) return spReconectar(t, desde);   // Spotify perdio este reproductor (p. ej. al abrir un link de Steam): se vuelve a conectar y sigue
    if (!r.ok && r.status !== 204) throw new Error((await r.json().catch(() => ({})))?.error?.message || 'Spotify no quiso reproducirlo.');
    sp.player.activateElement?.();
    if (sp.repetirPuesto === undefined || !!rep.repetir !== sp.repetirPuesto) spRepetir(!!rep.repetir);   // que Spotify repita (o no) igual que Save Room
  } catch (e) { fallo(e); }
}
// repetir (22/12): el "repetir tema" de Spotify. Sin esto, al terminar pasaria solo al siguiente de la cola.
async function spRepetir(si) {
  if (!sp.device) return;
  sp.repetirPuesto = si;
  try {
    await fetch(`https://api.spotify.com/v1/me/player/repeat?state=${si ? 'track' : 'off'}&device_id=${encodeURIComponent(sp.device)}`, {
      method: 'PUT', headers: { Authorization: 'Bearer ' + await spToken() } });
  } catch { }
}
function spEstado(s) {
  if (!s) return;
  if (!rep.sp) { if (!s.paused) spCallar(); return; }   // Spotify suena sin ser lo que suena en la app (un pedido tardio): se lo calla
  if (!s.paused) callarNativo();
  const actual = s.track_window?.current_track;
  const uriAhora = actual?.linked_from?.uri || actual?.uri;
  const imgs = actual?.album?.images || [];
  if (imgs.length) {
    const nueva = [...imgs].sort((a, b) => (b.width || 0) - (a.width || 0))[0].url;
    sp.imgUris = [actual.uri, actual.linked_from?.uri].filter(Boolean);
    if (nueva !== sp.img) { sp.img = nueva; if (typeof refrescarTapas === 'function') refrescarTapas(); }
  }
  if (uriAhora && uriAhora !== sp.uri && actual.uri !== sp.uri) {
    // 22/12: en la lista de fondo manda la lista. Si Spotify paso de tema por su cuenta (la tecla de siguiente, su
    // propio salto o su reproduccion automatica), antes se tocaba ese tema como disco y la lista de fondo se perdia:
    // ahora se sigue con el proximo de la lista (y si no es de Spotify, soltarlo calla el que Spotify eligio).
    if (rep.lista) { sp.uri = uriAhora; return siguienteLista(false, true); }
    const temas = discoPorId(rep.disco)?.formatos.SP || [];
    let k = (sp.cola || []).find(j => temas[j]?.uri === uriAhora || temas[j]?.uri === actual.uri);
    if (k === undefined) k = temas.findIndex(t => t.uri === uriAhora || t.uri === actual.uri);
    if (k >= 0) { sp.interno = true; sp.cola = (sp.cola || []).filter(j => j !== k); tocar(rep.disco, 'SP', k); }
  }
  const antesPos = spPos();
  // "una vez más": Spotify volvio a empezar el mismo tema (estaba cerca del final y ahora esta al principio): se apaga
  if (rep.repetir === 1 && !s.paused && sp.dur && antesPos > sp.dur - 6000 && s.position < 4000) ponerRepetir(0);
  // justo despues de un salto en la barra, Spotify a veces avisa todavia la posicion vieja: se ignora 1,5 s para que no rebote
  const vieja = sp.saltoHasta > performance.now() && Math.abs(s.position - antesPos) > 2500;
  sp.pausado = s.paused; sp.pos = vieja ? antesPos : s.position; sp.t0 = performance.now(); if (s.duration) sp.dur = s.duration;
  if (!s.paused) {
    sp.yaSono = true;
    if (sp.emitido !== 'play') { sp.emitido = 'play'; emitir('play'); }
    clearInterval(sp.reloj); sp.reloj = setInterval(() => emitir('timeupdate'), 250);
    return;
  }
  clearInterval(sp.reloj);
  // termino: quedo en pausa al principio, despues de haber sonado casi hasta el final
  const termino = sp.yaSono && s.position === 0 && sp.dur && sp.dur - antesPos < 4000;
  if (sp.emitido !== 'pause') { sp.emitido = 'pause'; emitir('pause'); }
  if (termino) { sp.yaSono = false; emitir('ended'); }
}
async function spPlay() {
  if (!sp.listo) return;
  const s = await sp.player.getCurrentState().catch(() => null);
  if (s) return sp.player.resume();
  const t = discoPorId(rep.disco)?.formatos.SP?.[rep.i];
  if (t) spReconectar(t, spPos());
}
async function spPausa() {
  const s = sp.listo ? await sp.player.getCurrentState().catch(() => null) : null;
  if (s) return sp.player.pause();
  // el reproductor no responde: se pausa por la API (lo que este sonando en la cuenta) y la app queda en pausa igual
  fetch('https://api.spotify.com/v1/me/player/pause', { method: 'PUT', headers: { Authorization: 'Bearer ' + await spToken() } }).catch(() => { });
  sp.pos = spPos(); sp.pausado = true; clearInterval(sp.reloj);
  if (sp.emitido !== 'pause') { sp.emitido = 'pause'; emitir('pause'); }
}
function spSoltar() {
  sp.turno++; sp.pedido = null;
  rep.sp = false; sp.emitido = ''; clearInterval(sp.reloj);
  spCallar();
}
function spVolumen() {
  if (!sp.listo) return;
  const v = HTMLMediaElement.prototype, vol = Object.getOwnPropertyDescriptor(v, 'volume').get.call(audio), mudo = Object.getOwnPropertyDescriptor(v, 'muted').get.call(audio);
  sp.player.setVolume(mudo ? 0 : vol);
}
// el <audio> tambien le pasa lo que le piden a Spotify (se suma a lo de YouTube)
for (const prop of ['paused', 'currentTime', 'duration', 'volume', 'muted']) {
  const previo = Object.getOwnPropertyDescriptor(audio, prop), nativo = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, prop);
  Object.defineProperty(audio, prop, {
    configurable: true,
    get() {
      if (!rep.sp) return previo.get.call(audio);
      if (prop === 'paused') return sp.pausado;
      if (prop === 'currentTime') return spPos() / 1000;
      if (prop === 'duration') return sp.dur / 1000;
      return nativo.get.call(audio);
    },
    set(v) {
      if (!rep.sp) return previo.set.call(audio, v);
      if (prop === 'currentTime') { if (sp.listo) { sp.player.seek(Math.round(v * 1000)); sp.pos = v * 1000; sp.t0 = performance.now(); sp.saltoHasta = sp.t0 + 1500; } return; }
      if (nativo.set) nativo.set.call(audio, v);
      if (prop === 'volume' || prop === 'muted') spVolumen();
    },
  });
}

/* =====================================================================================
   Spotify adentro. Buscar temas, albumes y listas; entrar a una lista o album y ver sus temas
   (como un disco); tu biblioteca con las 5 que escuchaste ultimo, el resto a pedido, y filtro listas / albumes.
   ===================================================================================== */
const spb = { q: '', res: null, cargando: false };
const spf = { filtro: localStorage.spoFiltro || 'todo', todas: false, todosRec: false };
const GIRANDO = () => `<div class="cargando">${icono('recargar').replace('<svg', '<svg class="girar"')}</div>`;

function spoTarjeta(l, k) {
  return `<button class="spo-lista" data-spo-abrir="${l.tipo}/${esc(l.id)}" style="--k:${k}">
    ${l.img ? `<img src="${esc(l.img)}" alt="" loading="lazy">` : `<span class="sin-img">${icono('nota')}</span>`}
    <b>${esc(l.nombre)}</b><small>${l.tipo === 'album' ? 'Álbum' : 'Lista'}${l.de ? ' · ' + esc(l.de) : ''}</small></button>`;
}
function spoBiblioteca() {
  const d = spo.datos; if (!d) return '';
  const listas = d.listas || [], albumes = d.albumes || [];
  const items = spf.filtro === 'listas' ? listas : spf.filtro === 'albumes' ? albumes : [...listas, ...albumes].sort((a, b) => a.reciente - b.reciente);
  const ver = spf.todas ? items : items.slice(0, 5);
  return `<div class="spo-bib-cabeza">
      <h3 class="musica-seccion">Tu biblioteca</h3>
      <div class="segmentos" role="radiogroup" aria-label="Mostrar">${[['todo', 'Todo'], ['listas', 'Listas'], ['albumes', 'Álbumes']].map(([k, n]) =>
        `<button role="radio" aria-checked="${spf.filtro === k}" data-spo-filtro="${k}">${n}</button>`).join('')}</div>
    </div>
    ${ver.length ? `<div class="spo-listas">${ver.map(spoTarjeta).join('')}</div>` : '<p class="vacio-mods">Nada por acá.</p>'}
    ${items.length > 5 ? `<button class="boton fantasma chico spo-mas" data-spo-mas>${spf.todas ? 'Mostrar solo las últimas' : `Ver todo (${items.length})`}</button>` : ''}`;
}
function spoRecientes() {
  const r = spo.datos?.recientes || []; if (!r.length) return '';
  const ver = spf.todosRec ? r : r.slice(0, 5);
  return `<h3 class="musica-seccion">Lo último que escuchaste</h3><ul class="yt-lista">${ver.map(t => `<li><button type="button" class="yt-video" data-spo="track/${esc(t.id)}">
      <span class="yt-mini cuadrada">${t.img ? `<img src="${esc(t.img)}" alt="" loading="lazy">` : ''}</span><span class="yt-texto"><b>${esc(t.nombre)}</b><small>${esc(t.artista)}</small></span>${albaTemaSp({ titulo: t.nombre, artista: t.artista, uri: 'spotify:track:' + t.id, img: t.img, seg: t.seg })}</button></li>`).join('')}</ul>
    ${r.length > 5 ? `<button class="boton fantasma chico spo-mas" data-spo-mas-rec>${spf.todosRec ? 'Mostrar menos' : `Ver más (${r.length})`}</button>` : ''}`;
}
function spoResultados() {
  if (typeof esYtm === 'function' && esYtm()) return ytmResultados();
  if (spb.cargando) return GIRANDO();
  const r = spb.res; if (!r) return '';
  if (!r.temas.length && !r.albumes.length && !r.listas.length) return `<p class="vacio-mods">Sin resultados para «${esc(spb.q)}».</p>`;
  const uri = rep.sp ? discoPorId(rep.disco)?.formatos.SP[rep.i]?.uri : '';
  return `<section class="spo-res" aria-label="Resultados de Spotify">
    <div class="spo-res-cabeza"><h3 class="musica-seccion">Resultados para «${esc(spb.q)}»</h3><button class="enlace" data-spo-limpiar>Limpiar</button></div>
    ${r.temas.length ? `<h4 class="spo-sub">Temas</h4><ul class="yt-lista">${r.temas.map((t, k) => `<li><button type="button" class="yt-video${uri === t.uri ? ' sonando' : ''}" data-spo-tema="${k}">
      <span class="yt-mini cuadrada">${t.img ? `<img src="${esc(t.img)}" alt="" loading="lazy">` : ''}</span><span class="yt-texto"><b>${esc(t.titulo)}</b><small>${esc(t.artista)}${t.seg ? ' · ' + mmss(t.seg) : ''}</small></span>${albaTemaSp(t)}</button></li>`).join('')}</ul>` : ''}
    ${r.albumes.length ? `<h4 class="spo-sub">Álbumes</h4><div class="spo-listas">${r.albumes.map(spoTarjeta).join('')}</div>` : ''}
    ${r.listas.length ? `<h4 class="spo-sub">Listas</h4><div class="spo-listas">${r.listas.map(spoTarjeta).join('')}</div>` : ''}
  </section>`;
}
const refrescarCuentaSpo = () => { const el = $('#spotify-cuenta'); if (el) el.innerHTML = spotifyCuenta(); };
async function buscarSpotify(q) {
  spb.q = q; spb.cargando = true; spb.res = null;
  if (!musicaAbierta()) abrirMusica(null, 'spotify');
  else if ($('#musica').dataset.vista !== 'spotify') irMusica('spotify');
  else { const el = $('#spo-resultados'); if (el) el.innerHTML = spoResultados(); }
  try { spb.res = await api('/api/spotify/buscar?q=' + encodeURIComponent(q)); } catch (e) { fallo(e); }
  spb.cargando = false;
  const el = $('#spo-resultados'); if (el) el.innerHTML = spoResultados();
  const i = $('#musica .buscar-musica input[name=q]'); if (i) i.value = q;
}
// sin el permiso de reproducir (o sin Premium): el reproductor de Spotify incrustado, como antes
function spEmbed(que) {
  if ($('#musica').dataset.vista !== 'spotify') irMusica('spotify');
  spo.embed = que; if (!audio.paused) audio.pause();
  const r = $('#spo-reproductor'); if (!r) return;
  r.innerHTML = spoIframe(que); r.hidden = false; r.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
async function spAbrir(que, b) {
  const [tipo, sid] = que.split('/');
  const id = 'sp:' + sid;
  if (rep.disco === id && spDiscos.has(id)) return irConVuelo(b, id);   // la que suena: ya esta cargada
  b?.classList.add('cargando-lista');
  let x;
  try {
    const info = [...(spo.datos?.listas || []), ...(spo.datos?.albumes || []), ...(spb.res?.listas || []), ...(spb.res?.albumes || [])]
      .find(l => l.id === sid && l.tipo === tipo) || {};
    if (tipo === 'album') {
      const a = await api('/api/spotify/album?id=' + encodeURIComponent(sid));
      x = { nombre: a.nombre, de: a.artista, img: a.img, temas: a.temas };
    } else {
      x = { nombre: info.nombre || 'Lista', de: info.de, img: info.img, temas: (await api('/api/spotify/lista?id=' + encodeURIComponent(sid))).temas };
    }
  } catch (e) { b?.classList.remove('cargando-lista'); return fallo(e); }
  b?.classList.remove('cargando-lista');
  if (!x.temas.length) return aviso('No tiene temas para escuchar acá.');
  spDiscos.set(id, { id, sp: true, spTipo: tipo, origen: 'spotify', nombre: x.nombre, corto: x.nombre, de: x.de || '', tapa: true, img: x.img || '', formatos: { SP: x.temas } });
  irConVuelo(b, id);
}
function spTocarBusqueda(k) {
  const temas = spb.res?.temas || []; if (!temas[k]) return;
  if (!spPuede()) return spEmbed('track/' + temas[k].id);
  const id = 'sp:buscar';
  spDiscos.delete(id);
  spDiscos.set(id, { id, sp: true, origen: 'spotify', nombre: `«${spb.q}» en Spotify`, corto: spb.q, tapa: true, img: temas[k].img,
    formatos: { SP: temas.map(t => ({ titulo: t.titulo, artista: t.artista, uri: t.uri, seg: t.seg, img: t.img })) } });
  rep.historial = []; rep.sonados = new Set();
  tocar(id, 'SP', k);
  const el = $('#spo-resultados'); if (el) el.innerHTML = spoResultados();
}
document.addEventListener('click', ev => {
  const t = ev.target.closest('[data-spo-abrir], [data-spo-filtro], [data-spo-mas], [data-spo-mas-rec], [data-spo-tema], [data-spo-limpiar]');
  if (!t || ev.target.closest('[data-arranque]')) return;
  if (t.dataset.spoAbrir) return spPuede() ? spAbrir(t.dataset.spoAbrir, t) : spEmbed(t.dataset.spoAbrir);
  if (t.dataset.spoFiltro) { spf.filtro = localStorage.spoFiltro = t.dataset.spoFiltro; spf.todas = false; return refrescarCuentaSpo(); }
  if ('spoMas' in t.dataset) { spf.todas = !spf.todas; return refrescarCuentaSpo(); }
  if ('spoMasRec' in t.dataset) { spf.todosRec = !spf.todosRec; return refrescarCuentaSpo(); }
  if ('spoLimpiar' in t.dataset) { spb.q = ''; spb.res = null; $('#spo-resultados').innerHTML = ''; const i = $('#musica .buscar-musica input[name=q]'); if (i) i.value = ''; return; }
  if (t.dataset.spoTema) return spTocarBusqueda(+t.dataset.spoTema);
});

// una lista o un album de Spotify, por dentro: como un disco, con el artista de cada tema
function pintarDiscoSp(x) {
  const temas = x.formatos.SP, total = totalSeg(temas), sonando = rep.disco === x.id;
  const panel = $('#musica'); panel.dataset.disco = x.id;
  const url = x.spTipo ? `https://open.spotify.com/${x.spTipo}/${x.id.slice(3)}` : '';
  panel.innerHTML = `${barraMusica('disco')}
    <header class="ficha-cabeza musica-cabeza spo-cabeza">
      ${x.img ? `<div class="fondo" style="background-image:url('${esc(x.img)}')"></div>` : ''}
      <div class="disco-grande${sonando && !audio.paused ? ' girando' : ''}"><span class="vinilo" aria-hidden="true"></span>${x.img ? `<img src="${esc(x.img)}" alt="">` : `<span class="disco-sin-tapa">${icono('nota')}</span>`}</div>
      <div>
        <p class="disco-tipo spo-tipo">${{ album: 'Álbum', playlist: 'Lista' }[x.spTipo] || 'Búsqueda'} de Spotify</p>
        <h2 id="disco-titulo">${esc(x.nombre)}</h2>
        <p class="disco-meta">${x.de ? esc(x.de) + ' · ' : ''}${temas.length} temas${total ? ', ' + duracionLarga(total) : ''}.</p>
        <div class="disco-acciones">
          ${botonPlayDisco(x.id).replace(/<button class="modo modo-alba"[\s\S]*?<\/button>/, '')}
          ${url ? `<a class="boton fantasma" href="${url}" target="_blank" rel="noopener">Abrir en Spotify</a>` : ''}
          <button class="icono-boton redondo parar-musica" data-rep="cerrar" ${rep.disco ? '' : 'hidden'} title="Parar la música" aria-label="Parar la música">${icono('parar')}</button>
        </div>
      </div>
    </header>
    <div class="temas-cabeza spo-temas-cabeza"><span aria-hidden="true">#</span><span aria-hidden="true">Tema</span><span aria-hidden="true">Duración</span></div>
    <ol class="temas spo-temas" aria-label="Temas">${temas.map((t, i) => `
      <li><button class="tema${sonando && rep.i === i ? ' sonando' : ''}" data-tema="${i}" data-disco-id="${x.id}" data-tema-formato="SP" style="--k:${Math.min(i, 30)}">
        <span class="tema-n"><span class="num">${i + 1}</span>${EQ}</span><span class="tema-t">${esc(t.titulo)}<small>${esc(t.artista || '')}</small></span><span class="tema-d">${t.seg ? mmss(t.seg) : ''}</span>
      </button></li>`).join('')}</ol>`;
  // la columna del amanecer, como en los discos de la compu
  const p = $('#musica'), m = marcasArranque();
  const cab = $('.spo-temas-cabeza', p);
  if (cab) cab.children[1].insertAdjacentHTML('afterend', cabezaAlba(x.id, temas.filter(t => estaMarcado(m, x.id, t.titulo)).length, temas.length));
  $$('.spo-temas .tema', p).forEach(b => {
    const t = temas[+b.dataset.tema], si = estaMarcado(m, x.id, t.titulo);
    b.querySelector('.tema-t').insertAdjacentHTML('afterend', `<span class="tema-alba${si ? ' si' : ''}" role="button" tabindex="0" data-arranque="${esc(t.titulo)}" data-disco-id="${x.id}" aria-pressed="${si}" aria-label="Que suene al abrir" title="Que suene al abrir">${icono('alba')}</span>`);
  });
}

// ---------- animacion 3: las tapas de listas y albumes de Spotify se inclinan hacia el mouse, con brillo ----------
document.addEventListener('pointermove', ev => {
  if (quieto.matches || ev.pointerType !== 'mouse') return;
  const img = ev.target.closest?.('.spo-lista')?.querySelector('img'); if (!img) return;
  const r = img.getBoundingClientRect();
  const b = img.closest('.spo-lista');
  b.style.setProperty('--mx', Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)).toFixed(3));
  b.style.setProperty('--my', Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height)).toFixed(3));
}, { passive: true });

// ---------- animacion 4: al entrar a una lista o album, su tapa vuela hasta el disco grande ----------
function irConVuelo(b, id) {
  const img = b?.querySelector?.('img');
  if (!img || !document.startViewTransition || quieto.matches) return irMusica('disco', id);
  img.style.viewTransitionName = 'spo-tapa';
  const vt = document.startViewTransition(() => {
    img.style.viewTransitionName = '';
    irMusica('disco', id);
    const h = $('#musica .disco-grande img'); if (h) h.style.viewTransitionName = 'spo-tapa';
  });
  vt.finished.finally(() => { const h = $('#musica .disco-grande img'); if (h) h.style.viewTransitionName = ''; });
}

// Spotify: cada tema buscado se puede marcar con el amanecer. Se guarda como un "disco" de un tema (id 'sp:tema:<id>'),
// porque la busqueda cambia y el tema no se tiene que perder con ella.
function spTemaDisco(t) {
  const id = 'sp:tema:' + String(t.uri).split(':').pop();
  if (!spDiscos.has(id)) spDiscos.set(id, { id, sp: true, origen: 'spotify', nombre: t.titulo, corto: t.artista || 'Spotify', tapa: true, img: t.img,
    formatos: { SP: [{ titulo: t.titulo, artista: t.artista, uri: t.uri, seg: t.seg, img: t.img }] } });
  return spDiscos.get(id);
}
function albaTemaSp(t) {
  if (!t?.uri) return '';
  const x = spTemaDisco(t), si = estaMarcado(marcasArranque(), x.id, t.titulo);
  return `<span class="tema-alba spo-alba${si ? ' si' : ''}" role="button" tabindex="0" data-arranque="${esc(t.titulo)}" data-disco-id="${x.id}" aria-pressed="${si}" aria-label="Que suene al abrir" title="Que suene al abrir">${icono('alba')}</span>`;
}

// Spotify sin reproductor (se desconecto): se vuelve a conectar y retoma el tema donde estaba
// el tema de Spotify que estaba sonando (para retomarlo al reconectar); en pausa no se retoma nada
const spSonando = () => rep.sp && !sp.pausado ? discoPorId(rep.disco)?.formatos.SP?.[rep.i] || null : null;
function spReconectar(t, pos) {
  if (sp.reconectando) return; sp.reconectando = true;
  sp.listo = false; sp.pedido = t; sp.pedidoPos = pos || 0;
  try { sp.player.disconnect(); } catch { }
  setTimeout(() => { sp.player.connect(); sp.reconectando = false; }, 300);
}

// pausa segura: por el reproductor si tiene algo cargado; si no, por la API (pausar sin nada cargado tira
// "no list was loaded" y no frena lo que Spotify tenga en camino)
async function spCallar() {
  const s = sp.listo ? await sp.player.getCurrentState().catch(() => null) : null;
  if (s) { if (!s.paused) sp.player.pause(); return; }
  if (!sp.device) return;
  fetch(`https://api.spotify.com/v1/me/player/pause?device_id=${encodeURIComponent(sp.device)}`, { method: 'PUT', headers: { Authorization: 'Bearer ' + await spToken() } }).catch(() => { });
}
