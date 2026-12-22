/* Save Room: NetGaming (22/12). Juegos que corren en el navegador, revisados a mano (app/navegador.json).
   En la app de escritorio "Jugar" los abre en una ventana de Save Room; si no, o con "En tu navegador", en el navegador
   predeterminado (se recomienda Brave, sin imponerlo). En la ficha de un juego tuyo con version web aparece una linea. */
'use strict';

const NUBE_ICONO = '<svg viewBox="0 0 32 32" aria-hidden="true" class="nube-ico"><path d="M9.2 25.5h14.3a5.6 5.6 0 0 0 1-11.1 8.3 8.3 0 0 0-15.9-2.1 6.6 6.6 0 0 0 .6 13.2z" fill="currentColor" opacity=".9"/><path d="M12.4 16.3h7.2a2.3 2.3 0 0 1 2.3 2.5l-.3 1.9a1.45 1.45 0 0 1-2.5.8l-1.1-1.1h-4l-1.1 1.1a1.45 1.45 0 0 1-2.5-.8l-.3-1.9a2.3 2.3 0 0 1 2.3-2.5z" fill="#0b1430"/></svg>';
const NUBE_TIPOS = { gratis: ['Gratis', 'El juego o sus datos son de libre uso'], demo: ['Demo oficial', 'Trae la versión gratis; también acepta tu copia'],
  'tus-archivos': ['Con tu copia', 'Le das tu copia del juego y no se sube nada'], fan: ['Hecho por fans', 'No es el juego original'] };
const nube = { lista: null };
const enApp = () => !!window.__TAURI__?.event;

async function cargarNube() {
  try { nube.lista = (await api('/api/navegador')).juegos; } catch { nube.lista = []; }
}
const nubeDe = id => (nube.lista || []).filter(x => x.tuyos.some(t => t.id === id));

function abrirNube() {
  const d = $('#nube'); if (!d.open) { d.showModal(); nube.entra = true; }
  pintarNube();
  if (!nube.lista) cargarNube().then(pintarNube);
}

// la ilustracion: la imagen de la pagina, o el arte del juego de tu biblioteca, o el de Steam, o un degradé con el nombre
function imagenNube(x) {
  const mio = x.tuyos.map(t => juegoPorId(t.id)).find(j => j?.arte?.fondo);
  const src = x.imagen || (mio ? urlArte(mio, 'fondo') : x.steam ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${x.steam}/header.jpg` : '');
  const relleno = `<span class="nube-relleno" style="--h:${tono(x.titulo)}">${NUBE_ICONO}<b>${esc(x.titulo.replace(/\s*\(.*\)$/, ''))}</b></span>`;
  return `<div class="nube-img${src ? '' : ' sin'}">${relleno}${src ? `<img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('sin');this.remove()">` : ''}
    <span class="nube-sellos"><span class="nube-sello" title="${esc(NUBE_TIPOS[x.tipo]?.[1] || '')}">${esc(NUBE_TIPOS[x.tipo]?.[0] || x.tipo)}</span>${x.multijugador ? '<span class="nube-sello multi">En línea</span>' : ''}</span></div>`;
}

function pintarNube() {
  const c = $('#nube .nube-cuerpo');
  if (!nube.lista) { c.innerHTML = `<p class="cargando">${icono('recargar').replace('<svg', '<svg class="girar"')}</p>`; return; }
  const tuyos = nube.lista.filter(x => x.tuyos.length), resto = nube.lista.filter(x => !x.tuyos.length);
  const tarjeta = x => `<article class="nube-tarjeta" data-tipo="${esc(x.tipo)}">
      ${imagenNube(x)}
      <div class="nube-texto">
        <h3>${esc(x.titulo)}</h3>
        <p>${esc(x.como)}</p>
        ${x.tuyos.length ? `<p class="nube-tuyos">Lo tenés: ${x.tuyos.map(t => `<button type="button" class="enlace" data-ficha="${esc(t.id)}">${esc(t.nombre)}</button>`).join(', ')}</p>` : ''}
      </div>
      <div class="nube-pie"><small>${esc(new URL(x.url).hostname)}</small>
        <button type="button" class="icono-boton nube-afuera" data-nube-afuera="${esc(x.id)}" data-necesita-red aria-label="Abrir en tu navegador" title="Abrir en tu navegador (te recomendamos Brave: frena publicidad y rastreadores)">${icono('externo')}</button>
        <button type="button" class="boton" data-nube-abrir="${esc(x.id)}" data-necesita-red title="${enApp() ? 'Se abre en una ventana de Save Room' : 'Se abre en tu navegador'}">${icono('jugar')} Jugar</button></div>
    </article>`;
  c.innerHTML = `<p class="ayuda">Juegos que corren en el navegador, sin instalar nada. Revisados uno por uno: sin publicidad y sin copias de juegos ajenos.</p>`
    + (tuyos.length ? `<h3 class="fus-grupo">De tu biblioteca<small>${tuyos.length}</small></h3><div class="nube-grilla">${tuyos.map(tarjeta).join('')}</div>` : '')
    + `<h3 class="fus-grupo">Para probar<small>${resto.length}</small></h3><div class="nube-grilla">${resto.map(tarjeta).join('')}</div>`
    + `<p class="nota fus-fuente">${enApp() ? 'Jugar los abre en una ventana de Save Room. ' : ''}Si preferís tu navegador, te recomendamos Brave, que frena publicidad y rastreadores. La lista está en app/navegador.json, con los que se descartaron y por qué.</p>`;
  if (nube.entra) { nube.entra = false; entradaPanel(c); }
}

// la linea de la ficha (la llama pintarFicha)
function lineaNube(j) {
  const l = nubeDe(j.id); if (!l.length) return '';
  return `<p class="ficha-nube">${NUBE_ICONO}<span>También se juega en NetGaming:</span> ${l.map(x => `<button type="button" class="chip" data-nube-abrir="${esc(x.id)}" data-necesita-red title="${esc(x.como)}">${esc(x.titulo)}</button>`).join('')}</p>`;
}

async function jugarNube(id, afuera) {
  const x = (nube.lista || []).find(x => x.id === id); if (!x) return;
  if (!afuera && enApp()) {
    await window.__TAURI__.event.emit('netgaming-abrir', { url: x.url, titulo: x.titulo });
    return aviso(`${x.titulo}: se abre en una ventana de Save Room.`);
  }
  await api('/api/navegador/abrir', { id });
  aviso('Lo abrí en tu navegador.');
}

$('#btn-nube').addEventListener('click', abrirNube);
document.addEventListener('click', ev => {
  const t = ev.target.closest?.('[data-nube-abrir], [data-nube-afuera], #nube [data-cerrar], #nube [data-ficha]'); if (!t) return;
  if ('cerrar' in t.dataset || t.dataset.ficha) return $('#nube').close();   // la ficha la abre el manejador de siempre
  ocupado(t, () => jugarNube(t.dataset.nubeAbrir || t.dataset.nubeAfuera, !!t.dataset.nubeAfuera));
});
cargarNube();
