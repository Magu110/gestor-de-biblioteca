/* Save Room: NetGaming (22/12). Juegos que corren en el navegador, revisados a mano (app/navegador.json).
   En la app de escritorio "Jugar" los abre en una ventana de Save Room; si no, o con "En tu navegador", en el navegador
   predeterminado (se recomienda Brave, sin imponerlo). En la ficha de un juego tuyo con version web aparece una linea.
   23/12: por categorias (porteados, de mesa, familiares y los tuyos). "Tuyos" son juegos HTML de un solo archivo que
   agregas vos: quedan en datos/netgaming y se sirven aparte (servidor.py, ManejadorHtml). La ventana de Save Room solo
   navega por el sitio del juego, sin ventanas emergentes, y frena publicidad y rastreadores (main.rs, netgaming). */
'use strict';

const NUBE_ICONO = '<svg viewBox="0 0 32 32" aria-hidden="true" class="nube-ico"><path d="M9.2 25.5h14.3a5.6 5.6 0 0 0 1-11.1 8.3 8.3 0 0 0-15.9-2.1 6.6 6.6 0 0 0 .6 13.2z" fill="currentColor" opacity=".9"/><path d="M12.4 16.3h7.2a2.3 2.3 0 0 1 2.3 2.5l-.3 1.9a1.45 1.45 0 0 1-2.5.8l-1.1-1.1h-4l-1.1 1.1a1.45 1.45 0 0 1-2.5-.8l-.3-1.9a2.3 2.3 0 0 1 2.3-2.5z" fill="#0b1430"/></svg>';
const NUBE_TIPOS = { gratis: ['Gratis', 'El juego o sus datos son de libre uso'], demo: ['Demo oficial', 'Trae la versión gratis; también acepta tu copia'],
  'tus-archivos': ['Con tu copia', 'Le das tu copia del juego y no se sube nada'], fan: ['Hecho por fans', 'No es el juego original'],
  oficial: ['Oficial y gratis', 'La página oficial; se juega gratis (algunas tienen una versión paga opcional)'],
  tuyo: ['Tuyo', 'Un juego HTML que agregaste vos: vive solo en esta compu'],
  sitio: ['Tu sitio', 'Un sitio que sumaste vos: se abre con el mismo candado que el resto'] };
const NUBE_CATEGORIAS = [
  ['todo', 'Todos', ''],
  ['porteados', 'Porteados', 'Juegos de PC llevados al navegador: algunos con la versión gratis, otros con tu propia copia.'],
  ['mesa', 'De mesa', 'Ajedrez, cartas y juegos de mesa en línea, con amigos o con gente de todo el mundo.'],
  ['familiares', 'Familiares', 'Para jugar en grupo, mejor si es en la tele: cada uno se suma con el enlace de la sala.'],
  ['tuyos', 'Tuyos', 'Lo que sumás vos: sitios de juegos que te gusten (se abren con el mismo candado: solo ese sitio, sin ventanas emergentes y sin publicidad) y juegos HTML de un solo archivo, que quedan en esta compu y no se conectan a ningún lado.'],
];
const nube = { lista: null, cat: NUBE_CATEGORIAS.some(c => c[0] === localStorage.nubeCat) ? localStorage.nubeCat : 'todo' };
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
  const tarjeta = x => `<article class="nube-tarjeta" data-tipo="${esc(x.tipo)}">
      ${imagenNube(x)}
      <div class="nube-texto">
        <h3>${esc(x.titulo)}</h3>
        <p>${esc(x.como)}</p>
        ${x.tuyos.length ? `<p class="nube-tuyos">Lo tenés: ${x.tuyos.map(t => `<button type="button" class="enlace" data-ficha="${esc(t.id)}">${esc(t.nombre)}</button>`).join(', ')}</p>` : ''}
      </div>
      <div class="nube-pie"><small>${x.local ? 'En esta compu' : esc(new URL(x.url).hostname)}</small>
        ${x.local ? `<button type="button" class="icono-boton nube-afuera" data-nube-quitar="${esc(x.id)}" aria-label="Quitar ${esc(x.titulo)}" title="Quitar (va a la Papelera)">${icono('papelera')}</button>`
          : `${x.propio ? `<button type="button" class="icono-boton nube-afuera" data-nube-quitar="${esc(x.id)}" aria-label="Quitar ${esc(x.titulo)}" title="Quitar de Tuyos">${icono('papelera')}</button>` : ''}<button type="button" class="icono-boton nube-afuera" data-nube-afuera="${esc(x.id)}" data-necesita-red aria-label="Abrir en tu navegador" title="Abrir en tu navegador (te recomendamos Brave: frena publicidad y rastreadores)">${icono('externo')}</button>`}
        <button type="button" class="boton" data-nube-abrir="${esc(x.id)}"${x.local ? '' : ' data-necesita-red'} title="${enApp() ? 'Se abre en una ventana de Save Room' : 'Se abre en tu navegador'}">${icono('jugar')} Jugar</button></div>
    </article>`;
  const cat = nube.cat, ver = nube.lista.filter(x => cat === 'todo' || x.categoria === cat);
  const grilla = (titulo, l) => l.length ? `<h3 class="fus-grupo">${titulo}<small>${l.length}</small></h3><div class="nube-grilla">${l.map(tarjeta).join('')}</div>` : '';
  const pestanas = `<div class="segmentos nube-cats" role="radiogroup" aria-label="Categoría">${NUBE_CATEGORIAS.map(([k, n]) => {
    const cuantos = k === 'todo' ? nube.lista.length : nube.lista.filter(x => x.categoria === k).length;
    return `<button type="button" role="radio" aria-checked="${cat === k}" data-nube-cat="${k}">${n}${cuantos ? ` <small>${cuantos}</small>` : ''}</button>`;
  }).join('')}</div>`;
  const desc = NUBE_CATEGORIAS.find(x => x[0] === cat)?.[2];
  let cuerpo;
  if (cat === 'todo') {
    const tuyos = ver.filter(x => x.tuyos.length);
    cuerpo = grilla('De tu biblioteca', tuyos)
      + NUBE_CATEGORIAS.slice(1).map(([k, n]) => grilla(n, ver.filter(x => x.categoria === k && !x.tuyos.length))).join('');
  } else {
    cuerpo = ver.length ? `<div class="nube-grilla">${ver.map(tarjeta).join('')}</div>` : (cat === 'tuyos' ? '' : '<p class="vacio-mods">Nada por acá todavía.</p>');
  }
  const agregar = cat === 'tuyos' ? `<form class="nube-agregar nube-sitio" data-nube-sitio>
      <input type="text" name="url" inputmode="url" placeholder="Dirección del sitio (https://…)" aria-label="Dirección del sitio" required maxlength="500" data-necesita-red>
      <input type="text" name="titulo" placeholder="Nombre (opcional)" aria-label="Nombre del sitio" maxlength="80">
      <button type="submit" class="boton">${icono('mas')} Sumar sitio</button>
      <small>Solo sitios con https. Se abren en la ventana de Save Room, que no deja salir de ese sitio y frena publicidad y rastreadores.</small></form>
    <div class="nube-agregar"><button type="button" class="boton" data-nube-agregar>${icono('mas')} Agregar un juego HTML</button>
      <small>Un archivo .html con todo adentro. Si el juego carga sus preguntas o imágenes desde un archivo aparte, se lo das adentro del juego.</small>
      <input type="file" accept=".html,.htm,text/html" hidden data-nube-archivo></div>` : '';
  c.innerHTML = `<p class="ayuda">Juegos que corren en el navegador, sin instalar nada. Revisados uno por uno: sin copias de juegos ajenos.${enApp() ? ' La ventana de Save Room solo se mueve por el sitio de cada juego, sin ventanas emergentes, y frena publicidad y rastreadores: no hace falta otro navegador.' : ''}</p>`
    + pestanas + (desc ? `<p class="nota nube-desc">${esc(desc)}</p>` : '') + agregar + cuerpo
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
    await window.__TAURI__.event.emit('netgaming-abrir', { url: x.url, titulo: x.titulo, dominios: x.dominios || [] });
    return aviso(`${x.titulo}: se abre en una ventana de Save Room.`);
  }
  if (x.local) { open(x.url, '_blank', 'noopener'); return; }   // sin la app: en una pestaña (sigue en su propio puerto)
  await api('/api/navegador/abrir', { id });
  aviso('Lo abrí en tu navegador.');
}

async function agregarJuegoHtml(archivo) {
  if (!archivo) return;
  if (archivo.size > 40 * 2 ** 20) return aviso('Pesa más de 40 MB: por ahora entran juegos de un solo archivo más livianos.', { error: true });
  const r = await api('/api/navegador/agregar', { nombre: archivo.name, html: await archivo.text() });
  await cargarNube(); pintarNube();
  aviso(`Listo: ${r.titulo} quedó en Tuyos.`);
}
async function agregarSitio(form) {
  const r = await api('/api/navegador/sitio', { url: form.url.value, titulo: form.titulo.value });
  await cargarNube(); pintarNube();
  aviso(`Listo: ${r.titulo} quedó en Tuyos.`);
}
async function quitarJuegoHtml(id) {
  const x = (nube.lista || []).find(x => x.id === id); if (!x) return;
  const sitio = id.startsWith('sitio-');
  if (!await confirmar(`¿Quitar ${x.titulo}?`, sitio ? 'Sale de Tuyos. Lo podés volver a sumar cuando quieras.' : 'Va a la Papelera, de donde se recupera.', sitio ? 'Quitar' : 'Mandar a la Papelera', true)) return;
  await api('/api/navegador/quitar', { id });
  await cargarNube(); pintarNube();
  aviso(sitio ? `${x.titulo} salió de Tuyos.` : `${x.titulo} fue a la Papelera.`);
}

$('#btn-nube').addEventListener('click', abrirNube);
document.addEventListener('click', ev => {
  const k = ev.target.closest?.('[data-nube-cat]');
  if (k) { nube.cat = localStorage.nubeCat = k.dataset.nubeCat; pintarNube(); return; }
  if (ev.target.closest?.('[data-nube-agregar]')) { $('#nube [data-nube-archivo]')?.click(); return; }
  const q = ev.target.closest?.('[data-nube-quitar]');
  if (q) ocupado(q, () => quitarJuegoHtml(q.dataset.nubeQuitar));
});
document.addEventListener('submit', ev => {
  const f = ev.target.closest?.('[data-nube-sitio]'); if (!f) return;
  ev.preventDefault();
  ocupado(f.querySelector('button'), () => agregarSitio(f));
});
document.addEventListener('change', ev => {
  const f = ev.target.closest?.('[data-nube-archivo]'); if (!f) return;
  const b = $('#nube [data-nube-agregar]');
  ocupado(b, () => agregarJuegoHtml(f.files[0]).finally(() => { f.value = ''; }));
});
document.addEventListener('click', ev => {
  const t = ev.target.closest?.('[data-nube-abrir], [data-nube-afuera], #nube [data-cerrar], #nube [data-ficha]'); if (!t) return;
  if ('cerrar' in t.dataset || t.dataset.ficha) return $('#nube').close();   // la ficha la abre el manejador de siempre
  ocupado(t, () => jugarNube(t.dataset.nubeAbrir || t.dataset.nubeAfuera, !!t.dataset.nubeAfuera));
});
cargarNube();
