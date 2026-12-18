/* Save Room: YouTube Music con tu cuenta, en el mismo apartado que Spotify ("Reproductores stream").
   Un interruptor al lado del logo cambia entre Spotify y YouTube Music (se recuerda en localStorage.streamFuente):
   cambia el logo, el color del titulo, la busqueda y lo de abajo; el resto del apartado es el mismo.
   Los temas suenan con el reproductor de YouTube de siempre: cada lista es un disco "yt:m:..." de videos. */
'use strict';

const stream = { fuente: localStorage.streamFuente === 'ytmusic' ? 'ytmusic' : 'spotify' };
const STREAM = { spotify: { nombre: 'Spotify', color: '#1ed760' }, ytmusic: { nombre: 'YouTube Music', color: '#ff2d55' } };
const ytm = { estado: null, datos: null, cargando: false, q: '', res: null, buscando: false, filtro: 'todo', todas: false, todosRec: false };
const esYtm = () => stream.fuente === 'ytmusic';

function cambiarStream(f = esYtm() ? 'spotify' : 'ytmusic') {
  stream.fuente = f; localStorage.streamFuente = f;
  if (musicaAbierta() && $('#musica').dataset.vista === 'spotify') pintarMusica('spotify');
}
// el interruptor: va a la izquierda del logo
const interruptorStream = () => `<button type="button" class="stream-switch" role="switch" aria-checked="${esYtm()}" data-stream-cambiar
    title="Cambiar a ${esYtm() ? 'Spotify' : 'YouTube Music'}" aria-label="YouTube Music en vez de Spotify"><i></i></button>`;

async function cargarYtm(forzar = false) {
  if (ytm.cargando) return;
  ytm.cargando = true;
  try {
    ytm.estado = await api('/api/ytmusic');
    if (ytm.estado.conectado && enLinea()) ytm.datos = await api('/api/ytmusic/datos' + (forzar ? '?forzar=1' : ''));
  } catch (e) { ytm.falla = e.message; ytm.estado ||= { disponible: true, conectado: false }; }
  ytm.cargando = false;
  if (esYtm()) { const el = $('#spotify-cuenta'); if (el) el.innerHTML = ytmCuenta(); }
}

function ytmCuenta() {
  const e = ytm.estado;
  if (!e) { cargarYtm(); return GIRANDO(); }
  if (!e.disponible) return `<div class="spo-pasos"><p>Para YouTube Music falta una librería (<code>ytmusicapi</code>). La app instalada ya la trae; en la copia del código se suma con:</p>
      <pre class="ytm-cmd">python -m pip install --target app/vendor -r requirements.txt</pre><p class="nota">Después cerrá Save Room del todo y abrilo de nuevo. Buscar en Spotify sigue andando como siempre.</p></div>`;
  if (!e.conectado) return `<div class="spo-pasos">
      <p class="musica-sub">La búsqueda de arriba anda sin cuenta. Con tu cuenta aparecen tus listas, tus me gusta y lo último que escuchaste.</p>
      <h3 class="musica-seccion">Conectar tu cuenta (una sola vez)</h3>
      <ol>
        <li>Abrí <a href="https://music.youtube.com" target="_blank" rel="noopener">music.youtube.com</a> en tu navegador, con tu cuenta.</li>
        <li>Apretá <kbd>F12</kbd>, andá a la pestaña <b>Red</b> (Network), escribí <code>browse</code> en el filtro y recargá la página con <kbd>F5</kbd>.</li>
        <li>Botón derecho sobre una fila <b>browse</b> → <b>Copiar</b> → <b>Copiar encabezados de solicitud</b>. Si no está, <b>Copiar como cURL (bash)</b>.</li>
        <li>Pegalo acá:</li>
      </ol>
      <form class="ytm-conectar" data-ytm-conectar>
        <textarea name="enc" rows="4" placeholder="Pegá acá los encabezados (empiezan con algo como «accept: */*» o «curl …»)" spellcheck="false"></textarea>
        <button class="boton">Conectar</button>
      </form>
      <p class="nota">Es la sesión de tu navegador, no tu contraseña: queda solo en esta compu (<code>datos/ytmusic.json</code>). Si salís de tu cuenta en ese navegador, se repite. YouTube Music no tiene una conexión oficial para apps: esto usa <a href="https://github.com/sigma67/ytmusicapi" target="_blank" rel="noopener">ytmusicapi</a> y puede dejar de andar si Google cambia algo.</p>
    </div>`;
  const d = ytm.datos;
  if (!d) { if (!enLinea()) return '<p class="vacio-mods">Sin conexión: tu biblioteca de YouTube Music aparece cuando vuelva internet.</p>'; cargarYtm(); return GIRANDO(); }
  return `<div class="spo-cuenta">
      <p class="musica-sub">Conectado${d.usuario ? ` como <b>${esc(d.usuario)}</b>` : ''} · <button class="enlace" data-ytm-recargar>Actualizar</button> · <button class="enlace" data-ytm-salir>Desconectar</button></p>
      ${ytmBiblioteca()}
      ${ytmRecientes()}
      <p class="nota">Suena con el reproductor de YouTube: los temas oficiales se ven como disco y los videos, como video.</p>
    </div>`;
}

function ytmTarjeta(l, k) {
  return `<button class="spo-lista" data-ytm-abrir="${l.tipo}/${esc(l.id)}" style="--k:${k}">
    ${l.img ? `<img src="${esc(l.img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="sin-img">${icono('nota')}</span>`}
    <b>${esc(l.id === 'LM' ? 'Me gusta' : l.nombre)}</b><small>${l.tipo === 'album' ? 'Álbum' : 'Lista'}${l.de ? ' · ' + esc(l.de) : ''}</small></button>`;
}
function ytmBiblioteca() {
  const d = ytm.datos; if (!d) return '';
  const items = ytm.filtro === 'listas' ? d.listas : ytm.filtro === 'albumes' ? d.albumes : [...d.listas, ...d.albumes];
  const ver = ytm.todas ? items : items.slice(0, 5);
  return `<div class="spo-bib-cabeza">
      <h3 class="musica-seccion">Tu biblioteca</h3>
      <div class="segmentos" role="radiogroup" aria-label="Mostrar">${[['todo', 'Todo'], ['listas', 'Listas'], ['albumes', 'Álbumes']].map(([k, n]) =>
        `<button role="radio" aria-checked="${ytm.filtro === k}" data-ytm-filtro="${k}">${n}</button>`).join('')}</div>
    </div>
    ${ver.length ? `<div class="spo-listas">${ver.map(ytmTarjeta).join('')}</div>` : '<p class="vacio-mods">Nada por acá.</p>'}
    ${items.length > 5 ? `<button class="boton fantasma chico spo-mas" data-ytm-mas>${ytm.todas ? 'Mostrar solo las primeras' : `Ver todo (${items.length})`}</button>` : ''}`;
}
const filaYtm = (t, attr, sonando) => `<li><button type="button" class="yt-video${sonando ? ' sonando' : ''}" ${attr}>
    <span class="yt-mini cuadrada">${t.img ? `<img src="${esc(t.img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</span>
    <span class="yt-texto"><b>${esc(t.titulo)}</b><small>${esc(t.artista)}${t.seg ? ' · ' + mmss(t.seg) : ''}</small></span></button></li>`;
const vidSonando = () => (rep.yt && discoPorId(rep.disco)?.ytm) ? ytActual()?.vid : '';
function ytmRecientes() {
  const r = ytm.datos?.recientes || []; if (!r.length) return '';
  const ver = ytm.todosRec ? r : r.slice(0, 5), v = vidSonando();
  return `<h3 class="musica-seccion">Lo último que escuchaste</h3><ul class="yt-lista">${ver.map((t, k) => filaYtm(t, `data-ytm-rec="${k}"`, v === t.vid)).join('')}</ul>
    ${r.length > 5 ? `<button class="boton fantasma chico spo-mas" data-ytm-mas-rec>${ytm.todosRec ? 'Mostrar menos' : `Ver más (${r.length})`}</button>` : ''}`;
}
function ytmResultados() {
  if (ytm.buscando) return GIRANDO();
  const r = ytm.res; if (!r) return '';
  if (!r.temas.length && !r.albumes.length && !r.listas.length) return `<p class="vacio-mods">Sin resultados para «${esc(ytm.q)}».</p>`;
  const v = vidSonando();
  return `<section class="spo-res" aria-label="Resultados de YouTube Music">
    <div class="spo-res-cabeza"><h3 class="musica-seccion">Resultados para «${esc(ytm.q)}»</h3><button class="enlace" data-ytm-limpiar>Limpiar</button></div>
    ${r.temas.length ? `<h4 class="spo-sub">Temas</h4><ul class="yt-lista">${r.temas.map((t, k) => filaYtm(t, `data-ytm-tema="${k}"`, v === t.vid)).join('')}</ul>` : ''}
    ${r.albumes.length ? `<h4 class="spo-sub">Álbumes</h4><div class="spo-listas">${r.albumes.map(ytmTarjeta).join('')}</div>` : ''}
    ${r.listas.length ? `<h4 class="spo-sub">Listas</h4><div class="spo-listas">${r.listas.map(ytmTarjeta).join('')}</div>` : ''}
  </section>`;
}
const pintarYtm = () => {
  if (!esYtm()) return;
  const r = $('#spo-resultados'); if (r) r.innerHTML = ytmResultados();
  const c = $('#spotify-cuenta'); if (c) c.innerHTML = ytmCuenta();
};
async function buscarYtm(q) {
  ytm.q = q; ytm.buscando = true; ytm.res = null;
  if (!musicaAbierta() || $('#musica').dataset.vista !== 'spotify') abrirMusica(null, 'spotify'); else pintarYtm();
  try { ytm.res = await api('/api/ytmusic/buscar?q=' + encodeURIComponent(q)); }
  catch (e) { fallo(e); }
  ytm.buscando = false; pintarYtm();
  $('#spo-resultados')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// una lista de temas pasa a ser un disco de YouTube (como una busqueda de YouTube) y suena desde k
function tocarYtm(id, nombre, temas, k = 0) {
  if (!temas.length) return aviso('Ahí no hay temas para escuchar acá.');
  ytDiscos.delete(id);
  ytDiscos.set(id, { id, yt: true, ytm: true, origen: 'youtube', nombre, corto: 'YouTube Music', tapa: true,
    formatos: { YT: temas.map(t => ({ titulo: t.titulo, artista: t.artista, seg: t.seg, vid: t.vid })) } });
  guardarYT();
  if (rep.disco !== id) { rep.historial = []; rep.sonados = new Set(); }
  if (k == null) k = rep.azar ? Math.floor(Math.random() * temas.length) : 0;
  tocar(id, 'YT', k);
  setTimeout(pintarYtm, 300);
}
async function abrirYtm(b) {
  const [tipo, xid] = b.dataset.ytmAbrir.split('/');
  b.classList.add('cargando-lista');
  try {
    const r = await api(`/api/ytmusic/${tipo === 'album' ? 'album' : 'lista'}?id=${encodeURIComponent(xid)}`);
    tocarYtm(`yt:m:${tipo}:${xid}`, r.nombre || b.querySelector('b')?.textContent || 'YouTube Music', r.temas, null);
  } catch (e) { fallo(e); }
  b.classList.remove('cargando-lista');
}

document.addEventListener('click', async ev => {
  const t = ev.target.closest('[data-stream-cambiar], [data-ytm-abrir], [data-ytm-rec], [data-ytm-tema], [data-ytm-filtro], [data-ytm-mas], [data-ytm-mas-rec], [data-ytm-salir], [data-ytm-recargar], [data-ytm-limpiar], [data-ytm-ver]');
  if (!t) return;
  if ('streamCambiar' in t.dataset) return cambiarStream();
  if ('ytmVer' in t.dataset) { cambiarStream('ytmusic'); return abrirMusica(null, 'spotify'); }
  if (t.dataset.ytmAbrir) return abrirYtm(t);
  if (t.dataset.ytmRec) return tocarYtm('yt:m:recientes', 'Lo último que escuchaste', ytm.datos.recientes, +t.dataset.ytmRec);
  if (t.dataset.ytmTema) return tocarYtm('yt:m:busqueda:' + ytm.q.toLowerCase(), ytm.q, ytm.res.temas, +t.dataset.ytmTema);
  if (t.dataset.ytmFiltro) { ytm.filtro = t.dataset.ytmFiltro; return pintarYtm(); }
  if ('ytmMas' in t.dataset) { ytm.todas = !ytm.todas; return pintarYtm(); }
  if ('ytmMasRec' in t.dataset) { ytm.todosRec = !ytm.todosRec; return pintarYtm(); }
  if ('ytmLimpiar' in t.dataset) { ytm.res = null; ytm.q = ''; return pintarYtm(); }
  if ('ytmRecargar' in t.dataset) { ytm.datos = null; pintarYtm(); return cargarYtm(true); }
  if ('ytmSalir' in t.dataset) {
    if (!await confirmar('¿Desconectar YouTube Music?', 'Se borra la sesión guardada en esta compu. Tu cuenta y tus listas no se tocan.', 'Desconectar')) return;
    try { ytm.estado = await api('/api/ytmusic/salir', {}); ytm.datos = null; pintarYtm(); } catch (e) { fallo(e); }
  }
});
document.addEventListener('submit', async ev => {
  if (!ev.target.matches('[data-ytm-conectar]')) return;
  ev.preventDefault();
  const b = ev.target.querySelector('button');
  await ocupado(b, async () => {
    const r = await api('/api/ytmusic/conectar', { encabezados: ev.target.enc.value });
    ytm.estado = r; ytm.datos = null;
    aviso(`YouTube Music conectado${r.usuario ? ` como ${r.usuario}` : ''}.`);
    pintarYtm();
  });
});
