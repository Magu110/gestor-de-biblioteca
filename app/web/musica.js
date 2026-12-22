/* Gestor de biblioteca: la musica. Los discos de la compu, la ficha de musica con sus pestañas, la lista de fondo
   (lo marcado con el amanecer) y la tarjeta "sonando ahora". */
'use strict';

/* ---------- musica de juegos: las bandas sonoras que instalo Steam ----------
   Vive arriba, en el disquito: apagado y quieto si no suena nada; girando, con la tapa del disco, si suena.
   Al tocarlo se despliega como una ficha. */
const urlTema = (id, f, n) => `/musica/tema?id=${encodeURIComponent(id)}&f=${encodeURIComponent(f)}&n=${n}&t=${encodeURIComponent(TOKEN)}`;
const urlTapaDisco = id => String(id).startsWith('sp:') ? spTapa(id) : String(id).startsWith('yt:') ? ytTapa(id) : `/musica/tapa?id=${encodeURIComponent(id)}&t=${encodeURIComponent(TOKEN)}`;
const rep = { disco: null, formato: null, i: 0, historial: [], sonados: new Set(),
  azar: localStorage.azarMusica === '1', alba: localStorage.albaMusica === '1', vista: localStorage.vistaMusica || 'barra' };
const audio = $('#audio');
/* pausa con fundido corto (~250 ms) en vez de corte seco */
const pausaNativa = audio.pause.bind(audio), playNativo = audio.play.bind(audio);
// una sola fuente a la vez: si YouTube o Spotify arrancan y el <audio> propio quedo sonando, se lo para
const pausadoNativo = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'paused').get;
function callarNativo() { if (!pausadoNativo.call(audio)) pausaNativa(); }
const pausaSeca = () => rep.yt ? ytPausa() : rep.sp ? spPausa() : pausaNativa(), playSeco = () => rep.yt ? ytPlay() : rep.sp ? spPlay() : playNativo();
let fundido = null, volAntes = 1;
audio.pause = () => {
  if (audio.paused || fundido) return;
  volAntes = audio.volume; const t0 = performance.now();
  const paso = () => {
    const k = Math.min(1, (performance.now() - t0) / 250);
    audio.volume = volAntes * (1 - k) ** 2;
    if (k < 1 && !document.hidden) fundido = setTimeout(paso, 16);
    else { fundido = null; pausaSeca(); audio.volume = volAntes; }
  };
  fundido = setTimeout(paso, 16);
};
audio.play = () => { if (fundido) { clearTimeout(fundido); fundido = null; audio.volume = volAntes; } return playSeco(); };
const musicaAbierta = () => !$('#musica').hidden;

// rapido (22/12): al abrir, antes de que terminen de detectarse los juegos (10 s en frio), asi la musica arranca
// durante la intro. Despues de los juegos se pide completa (con cada disco unido a su juego) y esa manda.
let musicaCompleta = false;
// la intro espera esto (como mucho unos segundos): se cumple cuando el primer tema ya suena, o cuando se sabe que no
// va a sonar nada (no hay temas marcados, fallo, o falta un toque para poder sonar). Trae {titulo} si suena algo
let avisarMusica;
const musicaLista = new Promise(r => { avisarMusica = x => { r(x || {}); avisarMusica = () => { }; }; });
async function cargarMusica(rapido = false) {
  try {
    const d = await api('/api/musica' + (rapido ? '?rapido=1' : ''));
    if (rapido && musicaCompleta) return;
    if (!rapido) musicaCompleta = true;
    estado.musica = d.discos;
    estado.carpetaMusica = d.carpeta; estado.spotifyApp = d.spotify_app; estado.paraBajar = d.para_bajar || [];
    if (musicaAbierta() && $('#musica').dataset.vista === 'local') pintarMusica('local');
    ponerVista(rep.vista);
    arrancarMusica();
  } catch (e) { avisarMusica(); /* sin musica no pasa nada */ }
}

function formatoDe(x) {
  const fs = Object.keys(x.formatos);
  return fs.includes(localStorage.formatoMusica) ? localStorage.formatoMusica : (fs.includes('MP3') ? 'MP3' : fs[0]);
}

// por donde fuiste dentro de la musica, para que la flechita vuelva al paso anterior; y si entraste desde la ficha de un juego, a esa ficha
const navMusica = { pasos: [], origen: null };
function abrirMusica(id, vista) {
  const r = abrirDisco(id, vista);
  if (rep.yt) { requestAnimationFrame(ubicarYT); seguirHueco(); }
  return r;
}
// abre la ficha de musica sin acomodar despues el video (asi la abre tocar un disco desde los estantes)
function abrirDisco(id, vista) {
  if (!estado.musica) return;
  navMusica.origen = !$('#ficha').hidden && estado.ficha ? { juego: estado.ficha.juego.id, pestana: estado.pestana, datos: estado.ficha } : null;   // datos: para volver al instante
  navMusica.pasos = [];
  if (!$('#ficha').hidden) cerrarFicha();
  esconderMenuMini();
  if (id) irMusica('disco', id);
  else irMusica(vista || 'inicio');
  $('#musica').scrollTop = 0;
  $('#musica').hidden = false; $('#musica-fondo').hidden = false;
  document.body.style.overflow = 'hidden';
  $('#musica .cerrar').focus({ preventScroll: true });
}
// el disco flotante es un estado: prendido (en la esquina, o la barra) u oculto. Se cambia desde la ficha de musica o desde las esferitas.
function ponerFlotante(si) { ponerVista(si ? 'mini' : 'oculto'); }
// tocando el disco de arriba: se abre la musica y, si el flotante esta prendido, queda el disco al costado (no la barra, que tapa)
function abrirMusicaArriba() {
  abrirMusica();
  if (rep.disco && rep.vista === 'barra') ponerVista('mini');
}
function irMusica(vista, id, reemplazar) {
  const p = navMusica.pasos, ult = p[p.length - 1];
  if (reemplazar && ult?.vista === vista) p.pop();   // cambiar de disco con las tapitas no suma pasos
  if (!(ult && ult.vista === vista && ult.id === id)) p.push({ vista, id });
  if (vista === 'disco' && id === rep.disco) localStorage.formatoMusica = rep.formato;   // el disco que suena se abre en el formato que suena
  pintarMusica(vista, id);
  $('#musica').scrollTop = 0;
  if (rep.yt) seguirHueco();
}
function volverMusica() {
  navMusica.pasos.pop();
  const ant = navMusica.pasos[navMusica.pasos.length - 1];
  if (ant) return pintarMusica(ant.vista, ant.id);
  const o = navMusica.origen;
  cerrarMusica();
  if (o) abrirFicha(o.juego, o.pestana, o.datos);
}
// a donde lleva la flechita, para decirlo en el cartelito
function destinoVolver() {
  const ant = navMusica.pasos[navMusica.pasos.length - 2];
  if (ant) return { inicio: 'Música', local: 'Música local', fondo: 'Lista de fondo', spotify: 'Spotify', youtube: 'YouTube', disco: 'el disco anterior' }[ant.vista];
  if (navMusica.origen) return 'la ficha de ' + (estado.juegos.find(j => j.id === navMusica.origen.juego)?.nombre || 'el juego');
  return navMusica.pasos.length && navMusica.pasos[0].vista !== 'inicio' ? 'los juegos' : '';
}

function cerrarMusica() {
  bso.n = 6;   // las bandas sonoras vuelven a las primeras 6
  if (musicaAbierta()) {
    $('#musica').hidden = true; $('#musica-fondo').hidden = true;
    if ($('#ficha').hidden) document.body.style.overflow = '';
    $('#btn-disquito').focus({ preventScroll: true });
  }
  if (rep.yt) requestAnimationFrame(ubicarYT);
}

function pintarDiscoMusica(id) {
  const x = discoPorId(id) || estado.musica[0];
  if (x.sp) return pintarDiscoSp(x);
  const f = formatoDe(x), temas = x.formatos[f];
  const pesoF = temas.reduce((s, t) => s + t.bytes, 0);
  const total = temas.reduce((s, t) => s + (t.seg || 0), 0), sinDuracion = temas.some(t => !t.seg);
  const sonando = rep.disco === x.id && rep.formato === f;
  const marcas = marcasArranque(), nMarcados = temas.filter(t => estaMarcado(marcas, x.id, t.titulo)).length;
  const panel = $('#musica');
  const otros = estado.musica.length > 1 ? `<nav class="otros-discos" aria-label="Otras bandas sonoras">${estado.musica.map(d => `
    <button class="otro-disco${d.id === x.id ? ' actual' : ''}" data-disco="${d.id}" title="${esc(d.corto)}" aria-label="${esc(d.corto)}">
      ${d.tapa ? `<img src="${urlTapaDisco(d.id)}" alt="">` : icono('nota')}</button>`).join('')}</nav>` : '';
  panel.dataset.disco = x.id;
  ytAlCuerpo();
  panel.innerHTML = `${barraMusica('disco')}
    <header class="ficha-cabeza musica-cabeza">
      ${x.tapa ? `<div class="fondo" style="background-image:url('${urlTapaDisco(x.id)}')"></div>` : ''}
      <div class="disco-grande${sonando && !audio.paused ? ' girando' : ''}"><span class="vinilo" aria-hidden="true"></span>${x.tapa ? `<img src="${urlTapaDisco(x.id)}" alt="">` : `<span class="disco-sin-tapa">${icono('nota')}</span>`}</div>
      <div>
        <p class="disco-tipo">${{ steam: 'Banda sonora', carpeta: 'Álbum de tu carpeta Música', sueltos: 'Audios de tu carpeta Música' }[x.origen] || 'Álbum'}</p>
        <h2 id="disco-titulo">${esc(x.corto)}</h2>
        <p class="disco-meta">${temas.length} temas${total ? `, ${sinDuracion ? 'más de ' : ''}${duracionLarga(total)}` : ''}, ${peso(pesoF)} en ${f}${x.juego ? `. Es de <button class="enlace" data-ficha="${x.juego.id}">${esc(x.juego.nombre)}</button>` : ''}.</p>
        <div class="disco-acciones">
          ${botonPlayDisco(x.id, f)}
          ${Object.keys(x.formatos).length > 1 ? `<div class="segmentos" role="radiogroup" aria-label="Formato">${Object.keys(x.formatos).map(k =>
            `<button role="radio" aria-checked="${k === f}" data-formato="${k}" data-disco-id="${x.id}" title="${k === 'FLAC' ? 'Sin pérdida: suena mejor y pesa más' : 'Más liviano'}">${k}</button>`).join('')}</div>` : ''}
          <button class="icono-boton" data-carpeta="${esc(x.carpeta)}" title="Abrir la carpeta" aria-label="Abrir la carpeta">${icono('carpeta')}</button>
          <button class="icono-boton redondo" data-mostrar-rep ${rep.disco && rep.vista === 'oculto' ? '' : 'hidden'} title="Mostrar el reproductor" aria-label="Mostrar el reproductor">${icono('barra')}</button>
          <button class="icono-boton redondo parar-musica" data-rep="cerrar" ${rep.disco ? '' : 'hidden'} title="Parar la música" aria-label="Parar la música">${icono('parar')}</button>
        </div>
      </div>
    </header>
    ${otros}
    <div class="temas-cabeza"><span aria-hidden="true">#</span><span aria-hidden="true">Tema</span>${cabezaAlba(x.id, nMarcados, temas.length)}<span aria-hidden="true">Duración</span><span aria-hidden="true">Peso</span></div>
    <ol class="temas" aria-label="Temas del disco">${temas.map((t, i) => `
      <li><button class="tema${sonando && rep.i === i ? ' sonando' : ''}" data-tema="${i}" data-disco-id="${x.id}" data-tema-formato="${f}" style="--k:${i}">
        <span class="tema-n"><span class="num">${i + 1}</span><span class="eq" aria-hidden="true"><i></i><i></i><i></i></span></span><span class="tema-t">${esc(t.titulo)}</span><span class="tema-alba${estaMarcado(marcas, x.id, t.titulo) ? ' si' : ''}" role="button" tabindex="0" data-arranque="${esc(t.titulo)}" data-disco-id="${x.id}" aria-pressed="${estaMarcado(marcas, x.id, t.titulo)}" aria-label="Que suene al abrir" title="Que suene al abrir">${icono('alba')}</span><span class="tema-d">${t.seg ? mmss(t.seg) : ''}</span><span class="tema-p">${peso(t.bytes)}</span>
      </button></li>`).join('')}</ol>`;
}

// ---------- la ficha de musica: un inicio con lo que suena y tres fuentes, cada una con su pestaña ----------
const FUENTES = {
  local: { nombre: 'Música local', color: 'var(--violeta)' },
  spotify: { nombre: 'Spotify', color: '#1ed760' },
  youtube: { nombre: 'YouTube', color: '#ff4e45' },
};
const EQ = '<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>';
const albumesLocales = () => estado.musica.filter(d => d.origen !== 'sueltos');
const totalSeg = ts => ts.reduce((s, t) => s + (t.seg || 0), 0);

function pintarMusica(vista, id) {
  const r = armarMusica(vista, id);
  if (rep.yt) { requestAnimationFrame(ubicarYT); seguirHueco(); }   // el video sigue a su hueco
  if (vista === 'inicio') ponerAlbaAhora();
  return r;
}
function armarMusica(vista, id) {
  const panel = $('#musica');
  panel.dataset.vista = vista;
  if (vista === 'disco') return pintarDiscoMusica(id);
  delete panel.dataset.disco;
  ytAlCuerpo();
  panel.innerHTML = barraMusica(vista) + `<div class="musica-cuerpo">${{ inicio: vistaInicio, local: vistaLocal, fondo: vistaFondo, spotify: () => vistaBuscar('spotify'), youtube: () => vistaBuscar('youtube') }[vista]()}</div>`;
  panel.scrollTop = 0;
  if (vista === 'inicio') { onda.ultimo = 0; moverOnda(); }
}

// arriba de cada pestaña: volver al paso anterior y cerrar
function barraMusica(vista) {
  const a = destinoVolver(), flot = rep.vista !== 'oculto';
  return `<div class="musica-barra">
    ${a ? `<button class="icono-boton redondo volver" data-musica-volver title="Volver a ${esc(a)}" aria-label="Volver a ${esc(a)}"><svg aria-hidden="true"><use href="#i-flecha"/></svg></button>` : '<span></span>'}
    <span class="barra-der">
      <button class="icono-boton redondo flotante" data-flotante aria-pressed="${flot}" title="${flot ? 'Disco flotante: prendido. Tocá para ocultarlo' : 'Disco flotante: oculto. Tocá para mostrarlo'}" aria-label="Disco flotante">${icono('flotante')}</button>
      <button class="icono-boton redondo cerrar" data-cerrar-musica aria-label="Cerrar" title="Cerrar">${icono('cerrar')}</button>
    </span>
  </div>`;
}

// "desde Música local" (o "desde Lista de fondo"): lleva a esa fuente
const fuenteAhora = () => rep.yt && discoPorId(rep.disco)?.ytm ? `desde <button class="enlace" data-ytm-ver>YouTube Music</button>`
  : rep.yt ? `desde <button class="enlace" data-musica-ir="youtube">YouTube</button>`
  : rep.sp ? `desde <button class="enlace" data-musica-ir="spotify">Spotify</button>`
  : esFondo()
  ? `desde <button class="enlace" data-musica-ir="fondo">Lista de fondo</button>`
  : `desde <button class="enlace" data-musica-ir="local">${FUENTES.local.nombre}</button>`;
const volumenActual = () => +$('#rep-volumen').value;
// el titulo de la musica: una funda de disco con el vinilo asomando (gira mientras suena)
const tituloMusica = texto => `<h2 class="musica-h fuente-titulo" data-fuente="musica" style="--c:#a78bfa"><span class="ft-ico" aria-hidden="true"><b></b><i></i></span><span class="ft-texto">${texto}</span></h2>`;

function vistaInicio() {
  const x = rep.disco && discoPorId(rep.disco);
  const ahora = x ? `
    <section class="sonando-ahora${ytConVideo() ? ' con-video' : ''}${x.sp ? ' de-spotify' : ''}" aria-label="Sonando ahora">
      ${x.tapa ? `<div class="fondo" style="background-image:url('${urlTapaDisco(x.id)}')"></div>` : ''}
      ${ytConVideo() ? '<div class="yt-hueco" aria-hidden="true"></div>' : ''}<button${ytConVideo() ? ' hidden' : ''} class="ahora-tapa" data-disco="${x.id}" title="Ver el disco" aria-label="Ver el disco">
        <span class="vinilo" aria-hidden="true"></span>${x.tapa ? `<img src="${urlTapaDisco(x.id)}" alt="">` : `<span class="disco-sin-tapa">${icono('nota')}</span>`}
      </button>
      <div class="ahora-info">
        ${ytConVideo() ? `<p class="yt-cap-actual" id="yt-cap-actual"${ytCapActual() ? '' : ' hidden'}>${esc(ytCapActual()?.titulo || '')}</p>` : ''}
        <h2 id="ahora-tema">${esc(x.formatos[rep.formato][rep.i].titulo)}</h2>
        <p class="ahora-de">${x.yt || x.sp ? `<span class="ahora-canal">${esc(subAhora(x))}</span> ` : `<span id="ahora-disco">${esc(x.corto)}</span> `}<span id="ahora-fuente">${fuenteAhora()}</span></p>
        <div class="ahora-botones">
          <button class="icono-boton rep-ant" data-rep="ant" aria-label="Tema anterior" title="Tema anterior">${icono('flecha')}</button>
          <button class="rep-play" data-rep="play" aria-label="${audio.paused ? 'Seguir' : 'Pausar'}" title="${audio.paused ? 'Seguir' : 'Pausar'}">${icono(audio.paused ? 'jugar' : 'pausa')}</button>
          <button class="icono-boton" data-rep="sig" aria-label="Tema siguiente" title="Tema siguiente">${icono('flecha')}</button>
          <button class="icono-boton redondo modo-azar" data-rep="azar" aria-pressed="${rep.azar}" title="${rep.azar ? 'Al azar: prendido' : 'Al azar'}" aria-label="Al azar">${icono('mezclar')}</button>
          ${botonRepetir()}
          <button class="icono-boton redondo parar-musica" data-rep="cerrar" title="Parar la música" aria-label="Parar la música">${icono('parar')}</button>
          ${x.sp ? `<button class="boton fantasma" data-${x.spTipo ? `spo-abrir="${x.spTipo}/${x.id.slice(3)}"` : 'musica-ir="spotify"'}>${x.spTipo ? 'Ver la lista' : 'Ver en Spotify'}</button>` : x.ytm ? `<button class="boton fantasma" data-ytm-ver>Ver en YouTube Music</button>` : x.yt ? `<button class="boton fantasma" data-musica-ir="youtube">Ver la búsqueda</button>` : `<button class="boton fantasma" data-disco="${x.id}">Ver el disco</button>`}
          ${ytConVideo() ? `<label class="ahora-vol-h" title="Volumen: ${volumenActual()}%">${icono('volumen')}<input type="range" id="ahora-volumen" min="0" max="100" value="${volumenActual()}" style="--v:${volumenActual()}%" aria-label="Volumen"></label>` : ''}
        </div>
        <div class="ahora-avance">
          <span id="ahora-va">${audio.duration ? mmss(audio.currentTime) : '0:00'}</span>
          <div class="pista">${ytConVideo() ? ytMarcas() : ''}<input type="range" id="ahora-barra" min="0" max="1000" value="${audio.duration ? Math.round(audio.currentTime / audio.duration * 1000) : 0}" style="--p:${audio.duration ? audio.currentTime / audio.duration * 100 : 0}%" aria-label="Avance del tema"></div>
          <span id="ahora-dura">${audio.duration ? mmss(audio.duration) : '0:00'}</span>
        </div>
      </div>
      ${ytConVideo() ? ytCapsLista() : `<canvas id="ahora-onda" class="ahora-onda" aria-hidden="true"></canvas>
      <label class="ahora-volumen" title="Volumen: ${volumenActual()}%">
        <input type="range" id="ahora-volumen" min="0" max="100" value="${volumenActual()}" style="--v:${volumenActual()}%" aria-label="Volumen">
      </label>`}
    </section>` : ultimoSonado() || `
    <section class="sonando-ahora vacio" aria-label="Sonando ahora">
      <span class="vinilo-quieto" aria-hidden="true"></span>
      <div><h2>No está sonando nada</h2><p>Elegí de dónde escuchar.</p></div>
    </section>`;
  const albs = albumesLocales(), sueltos = estado.musica.find(d => d.origen === 'sueltos');
  const nTemas = estado.musica.reduce((s, d) => s + d.formatos[formatoDe(d)].length, 0);
  const tapas = albs.filter(d => d.tapa).slice(0, 3);
  const datoLocal = estado.musica.length
    ? [albs.length ? `${albs.length} ${albs.length === 1 ? 'álbum' : 'álbumes'}` : '', sueltos ? 'audios sueltos' : '', `${nTemas} temas`].filter(Boolean).join(', ')
    : 'Todavía no hay música en la compu';
  const nBajar = estado.paraBajar?.length || 0;
  return tituloMusica('Música') + `${ahora}
    <h2 class="musica-seccion">¿De dónde escuchás?</h2>
    <div class="fuentes">
      <button class="fuente fuente-local${fuenteQueSuena() === 'local' ? ' sonando' : ''}" data-musica-ir="local" style="--c:${FUENTES.local.color}; --k:0">
        <span class="fuente-arte">${tapas.length ? tapas.map((d, i) => `<img src="${urlTapaDisco(d.id)}" alt="" style="--i:${i}">`).join('') : `<span class="fuente-icono">${icono('nota')}</span>`}</span>
        <span class="fuente-nombre">${FUENTES.local.nombre}</span>
        <span class="fuente-dato">${datoLocal}${nBajar ? `<br>${nBajar} para bajar de Steam` : ''}</span>
        <span class="fuente-sonando">${EQ} Sonando</span>
      </button>
      <button class="fuente fuente-spotify${fuenteQueSuena() === 'spotify' ? ' sonando' : ''}" data-musica-ir="spotify" style="--c:${FUENTES.spotify.color}; --k:1">
        <span class="fuente-sonando">${EQ} Sonando</span>
        <span class="fuente-arte dos"><span class="fuente-icono"><svg viewBox="4 4 16 16" aria-hidden="true"><path d="M6.4 9.6c3.9-1.3 8.2-.9 11.4 1.1" stroke-width="1.75"/><path d="M7.2 12.6c3.2-.9 6.6-.6 9.2 1" stroke-width="1.5"/><path d="M8 15.4c2.4-.6 4.9-.4 6.9.7" stroke-width="1.3"/></svg></span><span class="fuente-icono ytm-ico"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.6"/><path d="M10.3 9.3v5.4l4.5-2.7z"/></svg></span></span>
        <span class="fuente-nombre">Reproductores stream</span>
        <span class="fuente-dato">Spotify o YouTube Music: tus listas y álbumes, y buscar temas</span>
      </button>
      <button class="fuente fuente-youtube${fuenteQueSuena() === 'youtube' ? ' sonando' : ''}" data-musica-ir="youtube" style="--c:${FUENTES.youtube.color}; --k:2">
        <span class="fuente-sonando">${EQ} Sonando</span>
        <span class="fuente-arte"><span class="fuente-icono"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.2 7.4c0-.8.9-1.3 1.6-.9l6.9 4.6c.6.4.6 1.3 0 1.7l-6.9 4.6c-.7.4-1.6-.1-1.6-.9z"/></svg></span></span>
        <span class="fuente-nombre">YouTube</span>
        <span class="fuente-dato">Bandas sonoras, versiones y videos</span>
      </button>
    </div>
    ${tarjetaFondo()}`;
}

// con la musica parada: lo ultimo que sono, quieto y apagado, con un play para retomarlo
function ultimoSonado() {
  let u; try { u = JSON.parse(localStorage.ultimoTema || 'null'); } catch { }
  const x = u && discoPorId(u.id), t = x?.formatos[u.f]?.[u.i];
  if (!t) return '';
  return `<section class="sonando-ahora vacio ultimo" aria-label="Lo último que sonó">
      ${x.tapa ? `<button class="ultimo-tapa" data-disco="${x.id}" title="Ver el disco" aria-label="Ver el disco"><img src="${urlTapaDisco(x.id)}" alt=""></button>` : '<span class="vinilo-quieto" aria-hidden="true"></span>'}
      <div class="ultimo-info">
        <p class="ultimo-de">Lo último que sonó, en ${u.fondo ? 'la <b>Lista de fondo</b>' : `<b>${x.sp ? 'Spotify' : x.yt ? 'YouTube' : FUENTES.local.nombre}</b>`}</p>
        <h2>${esc(t.titulo)}</h2>
        <p>${esc(x.corto)}</p>
      </div>
      <button class="icono-boton redondo ultimo-play" data-retomar title="Seguir escuchando" aria-label="Seguir escuchando ${esc(t.titulo)}">${icono('jugar')}</button>
    </section>`;
}
function retomar() {
  let u; try { u = JSON.parse(localStorage.ultimoTema || 'null'); } catch { }
  if (!u) return;
  if (u.fondo) { const l = listaArranque(), k = l.findIndex(e => e.id === u.id && e.i === u.i); if (k >= 0) return empezarLista(l, true, null, k); }
  rep.disco = null;
  tocar(u.id, u.f, u.i);
}

// ---------- lista de fondo: los temas marcados con el amanecer, de todos los discos ----------
const esFondo = () => !!rep.lista && !rep.listaDisco;   // la lista que suena al abrir (no la de un solo disco)
function tarjetaFondo() {
  const l = listaArranque();
  const discos = [...new Set(l.map(e => e.id))].map(id => discoPorId(id)).filter(d => d?.tapa).slice(0, 4);
  return `<button class="fondo-tarjeta${esFondo() ? ' sonando' : ''}" data-musica-ir="fondo">
    <span class="fondo-sol">${icono('alba')}</span>
    <span class="fondo-texto"><span class="fondo-nombre">Lista de fondo</span>
      <span class="fondo-dato">${l.length ? `${l.length} ${l.length === 1 ? 'tema' : 'temas'} que suenan al abrir` : 'Marcá temas con el amanecer y suenan al abrir'}</span></span>
    <span class="fondo-tapas">${discos.map((d, i) => `<img src="${urlTapaDisco(d.id)}" alt="" style="--i:${i}">`).join('')}</span>
    <span class="fuente-sonando" style="--c:#ffc46b">${EQ} Sonando</span>
  </button>`;
}
function vistaFondo() {
  const todas = listaArranque(true), l = listaArranque(), marcas = marcasArranque(), apagadas = fondoApagadas();
  const seg = l.reduce((s, e) => s + (discoPorId(e.id).formatos[e.f][e.i].seg || 0), 0);
  const suena = esFondo() && !audio.paused;
  const k = new Map(l.map((e, i) => [claveLista(e), i]));   // el numero de cada tema en la lista que suena
  return `<header class="fondo-cabeza">
      <span class="fondo-sol grande">${icono('alba')}</span>
      <div>
        <h2 class="musica-h">Lista de fondo</h2>
        <p class="musica-sub">Los temas que marcaste con el amanecer en tu música local, YouTube y Spotify. Suenan al azar cuando abrís la app. Apagá una sección para que no suene.${l.length ? ` Suenan <span id="fondo-cuenta">${l.length}</span>${seg ? `, ${duracionLarga(seg)}` : ''}.` : ''}</p>
      </div>
      ${l.length ? `<button class="play-grande" data-play-fondo aria-label="${suena ? 'Pausar' : 'Escuchar la lista'}" title="${suena ? 'Pausar' : 'Escuchar la lista, al azar'}">${icono(suena ? 'pausa' : 'jugar')}</button>` : ''}
    </header>
    ${todas.length ? GRUPOS_FONDO.map(([clave, nombre, color]) => {
      const g = todas.filter(e => fuenteDeDisco(e.id) === clave).map(e => [e, k.get(claveLista(e)) ?? -1]);
      const off = apagadas.has(clave);
      return g.length ? `<section class="fondo-grupo${off ? ' apagada' : ''}" style="--c:${color}"><h3 class="fondo-grupo-h"><span class="fondo-punto" aria-hidden="true"></span>${nombre}<small>${g.length} ${g.length === 1 ? 'tema' : 'temas'}${off ? ' · no suenan' : ''}</small>
        <button type="button" class="fondo-llave" role="switch" aria-checked="${!off}" data-fuente-fondo="${clave}" title="${off ? `Volver a sumar ${nombre} a la lista` : `Que ${nombre} no suene en la lista`}" aria-label="${nombre} en la lista de fondo"><i></i></button></h3>
      <ol class="temas temas-fondo" aria-label="${nombre}">${g.map(([e, k]) => {
      const d = discoPorId(e.id), t = d.formatos[e.f][e.i];
      // 22/12: la foto de cada tema (en Spotify cada uno tiene la suya); sin foto, el numero en vez de una imagen rota
      const tapa = d.tapa ? (t.img || (d.sp ? d.img : urlTapaDisco(d.id))) : '';
      const num = `<span class="num">${k >= 0 ? k + 1 : ''}</span>`;
      return `<li><button class="tema${rep.disco === e.id && rep.formato === e.f && rep.i === e.i ? ' sonando' : ''}" ${k >= 0 ? `data-tema-fondo="${k}"` : 'disabled'} data-disco-id="${e.id}" data-tema-formato="${e.f}" data-tema="${e.i}" style="--k:${k}">
        <span class="tema-n">${tapa ? `<img class="tema-tapa" src="${esc(tapa)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML='${num.replace(/"/g, '&quot;')}'">` : num}<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span></span><span class="tema-t">${esc(t.titulo)}<small>${esc(d.corto)}</small></span><span class="tema-alba${estaMarcado(marcas, e.id, t.titulo) ? ' si' : ''}" role="button" tabindex="0" data-arranque="${esc(t.titulo)}" data-disco-id="${e.id}" aria-pressed="true" aria-label="Sacar de la lista de fondo" title="Sacar de la lista de fondo">${icono('alba')}</span><span class="tema-d">${t.seg ? mmss(t.seg) : ''}</span><span class="tema-p">${t.bytes ? peso(t.bytes) : ''}</span>
      </button></li>`;
    }).join('')}</ol></section>` : '';
    }).join('') : `<div class="musica-vacio"><p>Todavía no marcaste temas. Abrí un disco de <button class="enlace" data-musica-ir="local">Música local</button> y tocá el amanecer al lado de los que quieras que suenen de fondo.</p></div>`}`;
}

// el boton de play del disco: uno solo, con dos llaves al costado (al azar, y solo los del amanecer).
// Si el disco ya suena de esa forma, muestra pausa.
function suenaAsi(id) {
  if (!rep.disco) return false;
  if (rep.lista) return rep.listaDisco === id && rep.alba && rep.listaAzar === rep.azar;
  return rep.disco === id && !rep.alba;
}
function botonPlayDisco(id) {
  const pausa = suenaAsi(id) && !audio.paused;
  return `<div class="play-modos" role="group" aria-label="Escuchar">
    <button class="play-grande" data-play-disco="${id}" aria-label="${pausa ? 'Pausar' : 'Escuchar'}" title="${pausa ? 'Pausar' : textoModo()}">${icono(pausa ? 'pausa' : 'jugar')}</button>
    <button class="modo modo-azar" data-rep="azar" aria-pressed="${rep.azar}" title="${rep.azar ? 'Al azar: prendido' : 'Al azar'}" aria-label="Al azar">${icono('mezclar')}</button>
    <button class="modo modo-alba" data-modo-alba aria-pressed="${rep.alba}" title="${rep.alba ? 'Solo los del amanecer: prendido' : 'Solo los del amanecer'}" aria-label="Solo los temas marcados con el amanecer">${icono('alba')}</button>
  </div>`;
}
const textoModo = () => `Escuchar ${rep.alba ? 'los del amanecer' : 'todo el disco'}${rep.azar ? ', al azar' : ', en orden'}`;
function refrescarPlay() {
  if (!musicaAbierta()) return;
  const p = $('#musica');
  const b = $('[data-play-disco]', p);
  if (b) {
    const pausa = suenaAsi(b.dataset.playDisco) && !audio.paused;
    b.innerHTML = icono(pausa ? 'pausa' : 'jugar');
    b.setAttribute('aria-label', pausa ? 'Pausar' : 'Escuchar'); b.title = pausa ? 'Pausar' : textoModo();
  }
  const fb = $('[data-play-fondo]', p);
  if (fb) {
    const pausa = esFondo() && !audio.paused;
    fb.innerHTML = icono(pausa ? 'pausa' : 'jugar'); fb.setAttribute('aria-label', pausa ? 'Pausar' : 'Escuchar la lista');
  }
  $$('[data-modo-alba]', p).forEach(m => { m.setAttribute('aria-pressed', rep.alba); m.title = rep.alba ? 'Solo los del amanecer: prendido' : 'Solo los del amanecer'; });
}
function playDisco(id) {
  if (suenaAsi(id)) return audio.paused ? audio.play() : audio.pause();
  const x = discoPorId(id), f = formatoDe(x);
  if (rep.alba && !x.sp && !x.yt) {
    const m = marcasArranque(), l = [];
    x.formatos[f].forEach((t, i) => { if (estaMarcado(m, id, t.titulo)) l.push({ id, f, i }); });
    if (!l.length) return aviso('Este disco no tiene temas con el amanecer. Tocá el amanecer al lado de los que quieras, o apagá el modo.');
    return empezarLista(l, rep.azar, id);
  }
  rep.disco = null;   // un disco nuevo: arranca el azar de cero
  tocar(id, f, rep.azar ? Math.floor(Math.random() * x.formatos[f].length) : 0);
}
function playFondo(desde) {
  if (desde === undefined && esFondo()) return audio.paused ? audio.play() : audio.pause();
  const l = listaArranque();
  if (!l.length) return;
  empezarLista(l, true, null, desde);
}
// una lista de temas (de varios discos o de uno): en orden o al azar, sin repetir hasta pasar por todos
function empezarLista(l, azar, disco, desde) {
  Object.assign(rep, { lista: l, listaAzar: azar, listaDisco: disco, listaSonados: new Set(), listaHist: [], listaPos: -1 });
  if (desde === undefined) return siguienteLista(true);
  const e = l[desde];
  rep.listaSonados.add(claveLista(e)); rep.listaPos = desde;
  tocar(e.id, e.f, e.i, true);
}

function tarjetaAlbum(d, i) {
  const ts = d.formatos[formatoDe(d)], seg = totalSeg(ts);
  const origen = { steam: 'Banda sonora de Steam', carpeta: 'En tu carpeta Música', sueltos: 'Sueltos en tu carpeta Música' }[d.origen] || '';
  return `<button class="album${rep.disco === d.id ? ' sonando' : ''}" data-disco="${d.id}" style="--k:${i}">
    <span class="album-tapa">${d.tapa ? `<img src="${urlTapaDisco(d.id)}" alt="" loading="lazy">` : icono('nota')}<span class="album-eq">${EQ}</span></span>
    <span class="album-nombre">${esc(d.corto)}</span>
    <span class="album-dato">${ts.length} ${ts.length === 1 ? 'tema' : 'temas'}${seg ? `, ${duracionLarga(seg)}` : ''}</span>
    <span class="album-origen">${origen}</span>
  </button>`;
}

function vistaLocal() {
  const albs = albumesLocales(), compu = estado.musica.filter(d => d.origen !== 'steam');
  const carpeta = estado.carpetaMusica || '';
  return `${tituloMusica('Música local')}
    <p class="musica-sub">Lo que está en la compu: las bandas sonoras que bajaste con Steam y los audios de tu carpeta Música.</p>
    <h3 class="musica-seccion">Álbumes completos</h3>
    ${albs.length ? `<div class="albumes">${albs.map(tarjetaAlbum).join('')}</div>` : '<p class="musica-vacio">Todavía no hay álbumes. Las bandas sonoras que bajes en Steam aparecen acá solas.</p>'}
    ${estado.paraBajar?.length ? `
    <h3 class="musica-seccion">Tuyas en Steam, para bajar</h3>
    <p class="musica-sub">Bandas sonoras que tenés en tu cuenta de Steam y todavía no bajaste. Steam las baja a su carpeta de música; cuando terminen, tocá Actualizar y aparecen arriba.</p>
    <div class="albumes">${estado.paraBajar.map((d, i) => `
      <div class="album para-bajar" style="--k:${i}">
        <span class="album-tapa">${d.tapa ? `<img src="${urlTapaDisco(d.id)}" alt="" loading="lazy">` : icono('nota')}</span>
        <span class="album-nombre">${esc(d.corto)}</span>
        <span class="album-origen">${d.juego ? `De ${esc(d.juego.nombre)}` : 'Banda sonora de Steam'}</span>
        <button class="boton fantasma chico" data-bajar-musica="${d.id}" data-necesita-red="Sin conexión: Steam la baja cuando vuelva internet.">${icono('bajar')} Bajar con Steam</button>
      </div>`).join('')}</div>` : ''}
    <h3 class="musica-seccion">Audios de la compu</h3>
    ${compu.length ? `<div class="albumes">${compu.filter(d => d.origen === 'sueltos').map(tarjetaAlbum).join('')}</div>` : ''}
    <div class="musica-vacio">
      <p>${compu.length ? 'Se leen de' : 'No hay audios en'} tu carpeta Música${carpeta ? ` (<code>${esc(carpeta)}</code>)` : ''}. Si ponés canciones ahí, sueltas o en una carpeta por álbum, aparecen acá. Las carpetas van con los álbumes.</p>
      ${carpeta ? `<button class="boton fantasma" data-carpeta="${esc(carpeta)}">${icono('carpeta')} Abrir la carpeta Música</button>` : ''}
    </div>`;
}

function vistaBuscar(donde) {
  const st = donde === 'spotify' ? stream.fuente : donde;   // "spotify" es el apartado de streaming: Spotify o YouTube Music
  const f = donde === 'spotify' ? STREAM[st] : FUENTES[donde];
  const dondeAbre = donde === 'spotify' ? (estado.spotifyApp ? 'en la app de Spotify' : 'en Spotify, en el navegador') : 'acá mismo';
  const vistos = new Set();   // "Call of Duty ... - Multiplayer" y el juego son la misma musica
  const juegos = [...estado.juegos].filter(j => j.instalado || j.minutos > 60)
    .sort((a, b) => (b.ultima_vez || 0) - (a.ultima_vez || 0))
    .map(j => ({ ...j, nombre: j.nombre.replace(/\s*[-:]\s*(Multiplayer|Multijugador)$/i, '') }))
    .filter(j => { const k = j.nombre.toLowerCase().replace(/[^a-z0-9]/g, ''); return !vistos.has(k) && vistos.add(k); }).slice(0, 14);
  const titulo = `<h2 class="musica-h fuente-titulo" data-fuente="${st}"><span class="ft-ico" aria-hidden="true">${st === 'spotify' ? '<i></i><i></i><i></i><i></i>' : '<b></b>'}</span><span class="ft-texto">${f.nombre}</span></h2>`;
  return `<div class="buscar-cabeza" style="--c:${f.color}">
      ${donde === 'spotify' ? `<div class="stream-cabeza">${interruptorStream()}${titulo}</div>` : titulo}
      <p class="musica-sub">${donde === 'youtube' ? 'Los resultados y el video se ven acá mismo, sin cuenta. Al darle play se pausa tu música.' : st === 'ytmusic' ? 'Temas, álbumes y listas de YouTube Music, acá mismo. Suenan con el reproductor de YouTube.' : spo.estado && !spo.estado.conectado ? `La búsqueda se abre ${dondeAbre}.` : 'Temas, álbumes y listas, acá mismo. Tocá uno para escucharlo o entrar.'}</p>
      <form class="buscar-musica" data-buscar-musica="${donde}" role="search">
        <input name="q" type="search" placeholder="Un juego, un tema, un compositor" aria-label="Qué buscar en ${f.nombre}" autocomplete="off" value="${esc(donde === 'youtube' ? yt.q : st === 'ytmusic' ? ytm.q : spb.q)}">
        <button class="boton">Buscar en ${f.nombre}</button>
      </form>
    </div>
    ${donde === 'spotify' ? `<div id="spo-resultados">${spoResultados()}</div><div id="spotify-cuenta">${spotifyCuenta()}</div>` : ''}
    ${donde === 'youtube' ? `${ytConVideo() ? '<div class="yt-hueco grande" aria-hidden="true"></div>' + ytCapsLista() : '<div class="yt-tira-sola" aria-hidden="true"></div>'}<div id="yt-vistos">${ytVistosHtml()}</div><ul class="yt-lista" id="yt-lista">${ytFilas()}</ul>` : ''}
    <div id="bso" data-donde="${donde}">${bsoHtml(donde)}</div>`;
}

// ---------- al abrir (o con F5): suenan al azar los temas que marcaste, en MP3 ----------
// Se marcan en la lista de cada disco (el amanecer al lado de cada tema). Quedan en localStorage.arranqueMusica,
// por titulo, asi no dependen del formato. La primera vez vienen marcados estos de Silksong.
const ARRANQUE_INICIAL = { '3928720': ['Choral Chambers', 'Bilewater', 'Mount Fay', 'Lost Verdania', 'Fleatopia', 'Silksong', 'Sister of the Void'] };
function marcasArranque() {
  try { const m = JSON.parse(localStorage.arranqueMusica); if (m && typeof m === 'object') return m; } catch { }
  return JSON.parse(JSON.stringify(ARRANQUE_INICIAL));
}
function guardarMarcas(m) {
  for (const k of Object.keys(m)) if (!m[k].length) delete m[k];
  localStorage.arranqueMusica = JSON.stringify(m);
}
const estaMarcado = (m, id, titulo) => (m[id] || []).some(t => t.toLowerCase() === titulo.toLowerCase());
// fuentes que sacaste de la lista de fondo (local, youtube, spotify): se ven en gris y no suenan
const fondoApagadas = () => { try { return new Set(JSON.parse(localStorage.fondoApagadas || '[]')); } catch { return new Set(); } };
function alternarFuenteFondo(clave) {
  const a = fondoApagadas();
  a.has(clave) ? a.delete(clave) : a.add(clave);
  localStorage.fondoApagadas = JSON.stringify([...a]);
  refrescarListaSonando();
  // si lo que suena es de la fuente que apagaste, pasa al siguiente que si suena
  if (a.has(clave) && esFondo() && fuenteDeDisco(rep.disco) === clave) {
    if (rep.lista?.length) siguienteLista(); else controlReproductor('cerrar');
  }
}
// todas: tambien las de las fuentes apagadas (para mostrarlas en gris)
function listaArranque(todas = false) {
  const res = todas ? listaArranqueTodas() : listaArranqueTodas().filter(e => !fondoApagadas().has(fuenteDeDisco(e.id)));
  return res;
}
function listaArranqueTodas() {
  const m = marcasArranque(), res = [];
  for (const [id, titulos] of Object.entries(m)) {
    const x = discoPorId(id);
    if (!x) continue;
    const f = x.formatos.MP3 ? 'MP3' : formatoDe(x);   // al abrir suena en MP3: es lo mas liviano
    const set = new Set(titulos.map(t => t.toLowerCase()));
    x.formatos[f].forEach((t, i) => { if (set.has(t.titulo.toLowerCase())) res.push({ id, f, i }); });
  }
  return enLinea() ? res : res.filter(e => !esOnline(e.id));   // sin conexion, solo lo de la compu
}
function marcarArranque(id, titulo) {
  const m = marcasArranque();
  m[id] = m[id] || [];
  const si = !estaMarcado(m, id, titulo);
  m[id] = si ? [...m[id], titulo] : m[id].filter(t => t.toLowerCase() !== titulo.toLowerCase());
  guardarMarcas(m);
  guardarDiscoAlba(id);
  return si;
}
var musicaArrancada = false;
function arrancarMusica() {
  if (musicaArrancada || rep.disco) return avisarMusica();   // una vez por carga de la pagina (abrir o F5)
  musicaArrancada = true;
  const l = listaArranque();
  if (!l.length) return avisarMusica();
  // el primero, de lo que suena al toque: un tema de la compu (YouTube y Spotify tardan en conectarse)
  const locales = l.map((e, k) => k).filter(k => !esOnline(l[k].id));
  empezarLista(l, true, null, locales.length ? locales[Math.floor(Math.random() * locales.length)] : undefined);
  const titulo = discoPorId(rep.disco)?.formatos[rep.formato]?.[rep.i]?.titulo;
  if (rep.yt || rep.sp) avisarMusica({ titulo });   // YouTube y Spotify avisan a su manera: alcanza con que se pidio
  else {
    entrarDeAPoco();
    audio.addEventListener('playing', () => avisarMusica({ titulo }), { once: true });
    audio.addEventListener('error', () => avisarMusica(), { once: true });
  }
}
// la primera vez que suena, sube de a poco (~2,5 s), a la par de la intro. Si movés el volumen o pausás, se corta
function entrarDeAPoco() {
  const meta = audio.volume; if (!meta) return;
  let puesto = 0; audio.volume = 0;
  const cortar = () => { audio.removeEventListener('pause', alPausar); if (Math.abs(audio.volume - puesto) <= .002) audio.volume = meta; puesto = -1; };
  const alPausar = () => { if (puesto >= 0) { puesto = -1; audio.volume = meta; } };
  audio.addEventListener('pause', alPausar);
  audio.addEventListener('playing', () => {
    const t0 = performance.now();
    const paso = () => {
      if (puesto < 0) return;
      if (Math.abs(audio.volume - puesto) > .002) return cortar();   // lo movio la persona
      const k = Math.min(1, (performance.now() - t0) / 2500);
      audio.volume = puesto = meta * k * k;
      if (k < 1) setTimeout(paso, 40); else cortar();
    };
    paso();
  }, { once: true });
  setTimeout(() => { if (puesto === 0 && audio.paused) cortar(); }, 8000);   // si nunca arranco (sin permiso), queda como estaba
}
// la lista que suena se pone al dia cuando marcas o desmarcas (la de fondo, o la del amanecer de un disco)
function refrescarListaSonando() {
  if (!rep.lista) return;
  rep.lista = rep.listaDisco ? listaArranque(true).filter(e => e.id === rep.listaDisco) : listaArranque();
  rep.listaPos = rep.lista.findIndex(e => e.id === rep.disco && e.i === rep.i);
}
const claveLista = e => e.id + '|' + e.i;
function siguienteLista(primero, alTerminar) {
  // con la ventana oculta (minimizada o tapada) el navegador no deja arrancar un video nuevo hasta volver:
  // al azar se elige entre los que no son de YouTube
  if (document.hidden && rep.lista?.length && rep.listaAzar) {
    const libres = rep.lista.filter(e => !rep.listaSonados.has(claveLista(e)) && !String(e.id).startsWith('yt:'));
    if (libres.length) {
      if (!primero && rep.disco) rep.listaHist.push({ id: rep.disco, f: rep.formato, i: rep.i });
      const e = libres[Math.floor(Math.random() * libres.length)];
      rep.listaSonados.add(claveLista(e)); rep.listaPos = rep.lista.indexOf(e);
      tocar(e.id, e.f, e.i, true);
      return;
    }
  }
  if (!primero && rep.disco) rep.listaHist.push({ id: rep.disco, f: rep.formato, i: rep.i });
  if (!rep.lista.length) return;
  if (!rep.listaAzar) {   // en orden: al final de la lista se queda quieto (si termino solo) o vuelve al principio (si tocaste siguiente)
    let pos = rep.listaPos + 1;
    if (pos >= rep.lista.length) { if (alTerminar) return; pos = 0; }
    rep.listaPos = pos;
    const e = rep.lista[pos];
    return tocar(e.id, e.f, e.i, true);
  }
  let libres = rep.lista.filter(e => !rep.listaSonados.has(claveLista(e)));
  if (!libres.length) {   // ya sonaron todos: se empieza otra vuelta, sin repetir el que acaba de sonar
    rep.listaSonados = new Set();
    libres = rep.lista.filter(e => !(e.id === rep.disco && e.i === rep.i));
    if (!libres.length) libres = rep.lista;
  }
  const e = libres[Math.floor(Math.random() * libres.length)];
  rep.listaSonados.add(claveLista(e));
  rep.listaPos = rep.lista.indexOf(e);
  tocar(e.id, e.f, e.i, true);
}
function anteriorLista() {
  const e = rep.listaHist.pop();
  if (!e) return (audio.currentTime = 0);
  rep.listaPos = rep.lista.findIndex(x => x.id === e.id && x.i === e.i);
  tocar(e.id, e.f, e.i, true);
}
// si el navegador no deja sonar sin un toque, arranca con el primer toque o tecla
function esperarGesto() {
  avisarMusica();   // sin un toque no va a sonar: la intro no lo espera
  const seguir = () => { removeEventListener('pointerdown', seguir, true); removeEventListener('keydown', seguir, true); if (rep.disco && audio.paused) audio.play().catch(() => { }); };
  addEventListener('pointerdown', seguir, true); addEventListener('keydown', seguir, true);
}

// arriba de la columna del amanecer: cuantos estan marcados. Tocandolo se marcan todos; tocandolo de nuevo vuelve a como estaba.
function cabezaAlba(id, n, total) {
  const todos = n === total;
  return `<button class="cab-alba${n ? ' hay' : ''}${todos ? ' todos' : ''}" data-alba-todo="${id}"
    title="${n ? `${todos ? 'Todos' : `${n} de ${total}`} suenan al abrir. ` : ''}${todos ? 'Tocá para volver a como estaba' : 'Tocá para que suenen todos'}"
    aria-label="${n} de ${total} suenan al abrir. ${todos ? 'Volver a como estaba' : 'Marcar todos'}">${icono('alba')}<span class="cab-alba-n">${todos ? 'todos' : n || ''}</span></button>`;
}
function albaTodo(id) {
  const x = discoPorId(id), m = marcasArranque();
  const titulos = x.formatos[formatoDe(x)].map(t => t.titulo);
  let antes = {}; try { antes = JSON.parse(localStorage.albaAntes || '{}'); } catch { }
  if (titulos.every(t => estaMarcado(m, id, t))) { m[id] = antes[id] || []; delete antes[id]; }   // vuelve a como estaba
  else { antes[id] = m[id] || []; m[id] = titulos; }
  localStorage.albaAntes = JSON.stringify(antes);
  guardarMarcas(m);
  guardarDiscoAlba(id);
}
function refrescarArranqueDisco(id) {
  if (String(id).startsWith('sp:tema:')) { const c = $('#fondo-cuenta'); if (c) c.textContent = listaArranque().length; return; }
  if (String(id).startsWith('yt:caps:')) {   // al marcar o desmarcar una seccion se pone al dia la cuenta de arriba
    const c = $('#fondo-cuenta'); if (c) c.textContent = listaArranque().length;
    const x = discoPorId(id), n = x.formatos.YT.filter(s => estaMarcado(marcasArranque(), id, s.titulo)).length, ti = $('#yt-caps .yt-caps-titulo');
    if (ti) ti.innerHTML = `${ti.textContent.split(' secciones')[0]} secciones del video${n ? ` · <span class="caps-alba-n">${icono('alba')}${n}</span>` : ''}`;
    return;
  }
  const x = discoPorId(id), m = marcasArranque();
  const ts = x.formatos[formatoDe(x)], n = ts.filter(t => estaMarcado(m, id, t.titulo)).length;
  const b = $('#musica [data-alba-todo]');
  if (b) b.outerHTML = cabezaAlba(id, n, ts.length);
  const c = $('#fondo-cuenta');
  if (c) c.textContent = listaArranque().length;
}

// "1 h 57 min" o "42 min"
function duracionLarga(seg) {
  const min = Math.round(seg / 60), h = Math.floor(min / 60);
  return h ? `${h} h ${min % 60} min` : `${min} min`;
}

// cada vez que cambia lo que suena: se marca en la ficha de musica, se acomoda el video y se ponen al dia
// la conexion, el amanecer de la tarjeta "sonando ahora" y el color de la fuente
function marcarSonando() {
  pintarSonando();
  if (rep.yt) requestAnimationFrame(ubicarYT);
  marcarConexion();
  const id = rep.disco, i = rep.i, al = $('#musica .ahora-alba');
  if (musicaAbierta() && $('#musica').dataset.vista === 'inicio' && (!al || al.dataset.discoId !== id || al.dataset.arranque !== discoPorId(id)?.formatos[rep.formato]?.[i]?.titulo)) ponerAlbaAhora();
  refrescarAhora();
}
// marca el tema que suena sin redibujar todo (asi la lista no salta)
function pintarSonando() {
  if (!musicaAbierta()) return;
  const p = $('#musica');
  $$('.tema', p).forEach(b => b.classList.toggle('sonando', b.dataset.discoId === rep.disco && b.dataset.temaFormato === rep.formato && +b.dataset.tema === rep.i));
  $('.disco-grande', p)?.classList.toggle('girando', p.dataset.disco === rep.disco && !audio.paused);
  $$('.parar-musica', p).forEach(b => b.toggleAttribute('hidden', !rep.disco));
  $('.fondo-tarjeta', p)?.classList.toggle('sonando', esFondo());
  refrescarPlay();
  if (p.dataset.vista === 'inicio') {
    if (!!$('.sonando-ahora.vacio', p) === !!rep.disco) return pintarMusica('inicio');   // empezo o paro: se arma de nuevo
    if (!!$('.sonando-ahora.con-video', p) !== ytConVideo()) return pintarMusica('inicio');   // paso de un disco a un video (o al reves): otra forma
    const x = rep.disco && discoPorId(rep.disco);
    if (x) {
      $('#ahora-tema').textContent = x.formatos[rep.formato][rep.i].titulo;
      const ad = $('#ahora-disco'); if (ad) ad.textContent = x.corto;   // en la tarjeta de YouTube va el canal, no el disco
      $('#ahora-fuente').innerHTML = fuenteAhora();
    }
    const fq = fuenteQueSuena();
    for (const k of ['local', 'spotify', 'youtube']) $('.fuente-' + k, p)?.classList.toggle('sonando', fq === k);
  }
  $$('.album', p).forEach(b => b.classList.toggle('sonando', b.dataset.disco === rep.disco));
  moverOnda();
}

/* ---------- sin conexion: YouTube y Spotify quedan grises; solo la musica de la compu ---------- */
function marcarConexion() {
  const sin = !enLinea();
  $$('.fuente-youtube, .fuente-spotify, .fuente-chica').forEach(b => { b.toggleAttribute('aria-disabled', sin); if (sin) b.title = 'Sin conexión: solo la música de la compu'; });
}
addEventListener('conexion', ev => {
  marcarConexion();
  if (musicaAbierta()) pintarMusica($('#musica').dataset.vista);   // las listas de YouTube y Spotify aparecen o se van
  if (!ev.detail.en && (rep.yt || rep.sp)) audio.pause();   // un tema de internet se cortaria solo: mejor en pausa
});
document.addEventListener('click', ev => {
  if (enLinea()) return;
  const b = ev.target.closest('.fuente-youtube, .fuente-spotify, .fuente-chica, [data-buscar-en]');
  if (b) { ev.stopPropagation(); ev.preventDefault(); aviso('Sin conexión: por ahora, solo la música de la compu.'); }
}, true);
marcarConexion();

// la tarjeta "Reproductores stream" (fuente-spotify) tambien suena con YouTube Music
function fuenteQueSuena() { return rep.disco ? (rep.yt ? (discoPorId(rep.disco)?.ytm ? 'spotify' : 'youtube') : rep.sp ? 'spotify' : 'local') : null; }

// ---------- el amanecer tambien para YouTube y Spotify: lo marcado suena al abrir (con conexion) ----------
// Los discos de internet marcados se guardan aparte (localStorage.discosAlba): la lista de los ultimos 6 se va renovando.
const discosAlba = (() => { try { return JSON.parse(localStorage.discosAlba || '{}'); } catch { return {}; } })();
const esOnline = id => /^(sp|yt):/.test(String(id));
function guardarDiscoAlba(id) {
  if (String(id).startsWith('yt:caps:')) {   // las secciones de un video: el disco se arma con el video, no esta entre los ultimos
    if (marcasArranque()[id]?.length) { const x = discoPorId(id); if (x) discosAlba[id] = JSON.parse(JSON.stringify(x)); }
    else delete discosAlba[id];
    localStorage.discosAlba = JSON.stringify(discosAlba);
    return;
  }
  if (!esOnline(id)) return;
  const m = marcasArranque();
  if (m[id]?.length) {
    const x = (String(id).startsWith('sp:') ? spDiscos.get(id) : ytDiscos.get(id)) || discosAlba[id];
    if (x) discosAlba[id] = JSON.parse(JSON.stringify(x));
  } else delete discosAlba[id];
  localStorage.discosAlba = JSON.stringify(discosAlba);
}
// en la tarjeta "sonando ahora": el amanecer del tema (o video) que suena, si viene de internet
function albaAhora() {
  if (rep.disco === 'sp:buscar') {   // un tema buscado se marca en su propio disco de un tema
    const t = discoPorId(rep.disco)?.formatos.SP[rep.i]; if (!t) return '';
    return albaTemaSp(t).replace('tema-alba spo-alba', 'tema-alba ahora-alba');
  }
  const x = rep.disco && discoPorId(rep.disco); if (!x || !(x.sp || x.yt)) return '';
  const t = x.formatos[rep.formato][rep.i], si = estaMarcado(marcasArranque(), x.id, t.titulo);
  return `<span class="tema-alba ahora-alba${si ? ' si' : ''}" role="button" tabindex="0" data-arranque="${esc(t.titulo)}" data-disco-id="${x.id}" aria-pressed="${si}"
    aria-label="Que suene al abrir" title="Que suene al abrir la app">${icono('alba')}</span>`;
}
function ponerAlbaAhora() {
  const caja = $('#musica .sonando-ahora:not(.vacio) .ahora-botones'); if (!caja) return;
  caja.querySelector('.ahora-alba')?.remove();
  const h = albaAhora(); if (!h) return;
  const ref = caja.querySelector('.parar-musica');
  ref ? ref.insertAdjacentHTML('afterend', h) : caja.insertAdjacentHTML('beforeend', h);
}

/* ---------- la tarjeta "sonando ahora": con Spotify, la tapa y el nombre cambian con cada tema, y todo en verde mientras suena ---------- */
function subAhora(x) {
  const t = x.formatos[rep.formato]?.[rep.i] || {};
  return x.sp && x.spTipo ? [t.artista, x.nombre].filter(Boolean).join(' · ') : (t.artista || '');
}
function refrescarAhora() {
  // de que fuente es lo que suena: el anillo del disco de arriba toma su color, y con un video los discos pasan a ser
  // un cuadro de pelicula (recien cuando el video arranco de verdad: si no, saltaba de disco a pelicula y de vuelta)
  const b = document.body, hay = !!rep.disco;
  b.classList.toggle('suena-youtube', hay && !!rep.yt);
  b.classList.toggle('suena-local', hay && !rep.yt && !rep.sp);
  // de un video a otro sigue siendo pelicula mientras el nuevo carga: no vuelve a disco ni repite la animacion
  const video = !!(hay && rep.yt && ytConVideo() && (yp.arranco || b.classList.contains('suena-video')));
  if (video !== b.classList.contains('suena-video')) {
    b.classList.toggle('suena-video', video);
    // el cambio de forma (disco <-> pelicula) con un fundido corto en vez de un salto
    $$('.disquito, #rep-mini').forEach(e => { e.classList.toggle('forma-cambia', false); void e.offsetWidth; e.classList.toggle('forma-cambia', true); });
    clearTimeout(refrescarAhora.t); refrescarAhora.t = setTimeout(() => $$('.forma-cambia').forEach(e => e.classList.toggle('forma-cambia', false)), 600);
  }
  document.body.classList.toggle('suena-spotify', !!(rep.sp && rep.disco));
  if (!musicaAbierta() || !rep.disco) return;
  const sec = $('#musica .sonando-ahora:not(.vacio)'); if (!sec) return;
  const x = discoPorId(rep.disco); if (!x) return;
  sec.classList.toggle('de-spotify', !!x.sp);
  const c = $('.ahora-canal', sec); if (c) c.textContent = subAhora(x);
  if (!x.tapa) return;
  const u = urlTapaDisco(x.id), img = $('.ahora-tapa img', sec);
  if (img && img.getAttribute('src') !== u) {
    img.src = u;
    img.classList.remove('tapa-nueva'); void img.offsetWidth; img.classList.add('tapa-nueva');
    const f = $(':scope > .fondo', sec); if (f) f.style.backgroundImage = `url('${u}')`;
  }
}

// la lista de fondo, separada por fuente
const fuenteDeDisco = id => String(id).startsWith('sp:') ? 'spotify' : String(id).startsWith('yt:') ? 'youtube' : 'local';
const GRUPOS_FONDO = [['local', 'Música local', '#a78bfa'], ['youtube', 'YouTube', '#ff4e45'], ['spotify', 'Spotify', '#1ed760']];

// Bandas sonoras de tus juegos (en Spotify y YouTube): de a 6, por valoracion o por horas. "Ver 6 mas" y despues "Ver todos";
// al cerrar la ficha vuelve a los primeros 6.
const bso = { n: 6, orden: localStorage.bsoOrden || 'valoracion' };
function bsoJuegos() {
  const vistos = new Set();   // "Call of Duty ... - Multiplayer" y el juego son la misma musica
  const est = j => opinionDe(j.id)?.estrellas || 0;
  return [...estado.juegos].filter(j => j.instalado || j.minutos > 60)
    .map(j => ({ ...j, nombre: j.nombre.replace(/\s*[-:]\s*(Multiplayer|Multijugador)$/i, '') }))
    .filter(j => { const k = j.nombre.toLowerCase().replace(/[^a-z0-9]/g, ''); return !vistos.has(k) && vistos.add(k); })
    .sort((a, b) => bso.orden === 'horas' ? (b.minutos || 0) - (a.minutos || 0) : est(b) - est(a) || (b.minutos || 0) - (a.minutos || 0));
}
function bsoHtml(donde) {
  const todos = bsoJuegos(), ver = todos.slice(0, bso.n);
  const chip = (o, t) => `<button type="button" class="chip" data-bso-orden="${o}" aria-pressed="${bso.orden === o}">${t}</button>`;
  const mas = todos.length <= 6 ? '' : bso.n === 6 ? `<button type="button" class="boton fantasma chico" data-bso-mas="12">Ver 6 más</button>`
    : bso.n < todos.length ? `<button type="button" class="boton fantasma chico" data-bso-mas="todos">Ver todos (${todos.length})</button>`
    : `<button type="button" class="boton fantasma chico" data-bso-mas="6">Mostrar menos</button>`;
  return `<div class="bso-cabeza"><h3 class="musica-seccion">Bandas sonoras de tus juegos</h3>
      <div class="chips" role="group" aria-label="Ordenar">${chip('valoracion', 'Por valoración')}${chip('horas', 'Por horas')}</div></div>
    <div class="sugerencias-musica">${ver.map((j, i) => `
      <button class="sugerencia" data-buscar-en="${donde}" data-q="${esc(j.nombre)} soundtrack" style="--k:${i % 6}">
        ${j.arte?.portada ? `<img src="${urlArte(j, 'portada')}" alt="" loading="lazy">` : `<span class="sin-img">${icono('nota')}</span>`}
        <span>${esc(j.nombre)}</span>
      </button>`).join('')}</div>
    <div class="bso-mas">${mas}</div>`;
}
document.addEventListener('click', ev => {
  const t = ev.target.closest('[data-bso-orden], [data-bso-mas]'); if (!t) return;
  if (t.dataset.bsoOrden) { bso.orden = localStorage.bsoOrden = t.dataset.bsoOrden; }
  else bso.n = t.dataset.bsoMas === 'todos' ? 999 : +t.dataset.bsoMas;
  const c = $('#bso'); if (c) c.innerHTML = bsoHtml(c.dataset.donde);
});
