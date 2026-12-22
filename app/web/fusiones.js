/* Save Room: el panel Fusión (22/12). Juegos de tu biblioteca metidos uno dentro del otro: las fusiones que ya existen,
   con lo que te falta comprobado en tu PC. Abajo, desplegable y solo para mirar, con qué motor está hecho cada juego instalado. */
'use strict';

const fus = { datos: null, nexus: {}, motoresAbierto: false };
const NIVELES = ['', 'Contenido portado', 'Los dos juegos a la vez', 'Mecánica reconstruida', 'Reglas reimplementadas', 'Motor entero'];
const NIVELES_AYUDA = ['', 'Modelos o cosas de un juego llevadas al otro.', 'Corren los dos juegos juntos y se pasan lo que pasa en cada uno.',
  'Una mecánica del otro juego rehecha desde cero adentro de este.', 'Las reglas del otro juego reescritas adentro de este.', 'El motor del otro juego entero, reimplementado.'];
const ESTADOS_FUS = { lista: 'Lista para probar', falta: f => `Te ${f.faltan === 1 ? 'falta 1 paso' : `faltan ${f.faltan} pasos`}`, 'sin-juego': 'No tenés el juego', otra: f => `Solo en ${(f.plataforma || []).map(p => ({ macos: 'macOS', linux: 'Linux' }[p] || p)).join(' y ')}` };
const RAYO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.2 2.5 4.8 13.4h6.1l-1.3 8.1 8.6-11.2h-6.2z" fill="currentColor"/></svg>';

/* La entrada del panel: una sola vez por apertura (no cuando se repinta una tarjeta). Las tarjetas suben escalonadas,
   las dos tapas se juntan con el rayo, las barritas de nivel se llenan en orden. Solo CSS, y nada con menos movimiento. */
function entradaPanel(c) {
  if (MENOS_MOVIMIENTO) return;
  c.querySelectorAll('.fus-tarjeta, .nube-tarjeta').forEach((el, i) => el.style.setProperty('--i', Math.min(i, 8)));
  c.classList.remove('panel-entra'); void c.offsetWidth; c.classList.add('panel-entra');
  clearTimeout(c._entra); c._entra = setTimeout(() => c.classList.remove('panel-entra'), 2200);
}

async function abrirFusiones() {
  const d = $('#fusiones'); if (!d.open) { d.showModal(); fus.entra = true; }
  pintarFusiones();
  try { fus.datos = await api('/api/fusiones'); } catch (e) { fallo(e); fus.datos = { fusiones: [], motores: [] }; }
  pintarFusiones();
}

const tapaDe = (ref, j) => imagenTapa(j && juegoPorId(j.id) || { nombre: ref?.nombre?.replace(/\s*\(.*\)$/, '') || '?', arte: {} });

function tarjetaFusion(f) {
  const est = typeof ESTADOS_FUS[f.estado] === 'function' ? ESTADOS_FUS[f.estado](f) : ESTADOS_FUS[f.estado];
  const pasos = f.chequeos.map(c => `<li class="${c.ok === true ? 'ok' : c.ok === false ? 'falta' : 'manual'}">
      <i aria-hidden="true">${c.ok === true ? icono('ok') : c.ok === false ? '' : '?'}</i><span>${esc(c.t)}${c.ok === null ? ' <small>(lo comprobás vos)</small>' : ''}</span>
      ${c.ok === false && c.enlace ? `<button type="button" class="enlace" data-fus-url="${esc(c.enlace)}" data-necesita-red>Conseguirlo</button>` : ''}</li>`).join('');
  const abierto = fus.nexus[f.id]?.abierto;
  return `<article class="fus-tarjeta" data-estado="${f.estado}" data-fus="${esc(f.id)}">
    <div class="fus-pareja">
      <figure>${tapaDe(f.anfitrion, f.anfitrion.juego)}<figcaption>Anfitrión</figcaption></figure>
      <span class="fus-chispa" aria-hidden="true">${RAYO}</span>
      <figure>${tapaDe(f.invitado, f.invitado.juego)}<figcaption>Invitado</figcaption></figure>
    </div>
    <div class="fus-info">
      <span class="fus-estado">${esc(est)}</span>
      <h3>${esc(f.titulo)}</h3>
      <div class="fus-nivel" title="${esc(NIVELES_AYUDA[f.nivel] || '')}"><span class="fus-barras">${[1, 2, 3, 4, 5].map(n => `<i class="${n <= f.nivel ? 'si' : ''}"></i>`).join('')}</span>
        Nivel ${f.nivel}: ${esc(NIVELES[f.nivel] || '')}</div>
      <p>${esc(f.como)}</p>
      ${pasos ? `<ul class="fus-pasos">${pasos}</ul>` : ''}
      ${f.nota ? `<p class="nota">${esc(f.nota)}</p>` : ''}
      <p class="nota">Lo que hace es lo que cuenta su autor${f.verificado ? '' : ': todavía no lo probamos'}.</p>
      <div class="fus-acciones">
        <button type="button" class="boton" data-fus-url="${esc(f.url)}" data-necesita-red>Ver el proyecto</button>
        <button type="button" class="boton fantasma" data-fus-video="${esc(f.id)}" data-necesita-red>${icono('jugar')} Ver un video</button>
        ${f.anfitrion.juego ? `<button type="button" class="boton fantasma" data-fus-nexus="${esc(f.id)}" aria-expanded="${!!abierto}" data-necesita-red>Más crossovers en Nexus</button>` : ''}
      </div>
      <div class="fus-video" hidden></div>
      <div class="fus-nexus"${abierto ? '' : ' hidden'}>${abierto ? listaNexus(fus.nexus[f.id]) : ''}</div>
    </div>
  </article>`;
}

function listaNexus(n) {
  if (!n || n.cargando) return `<p class="cargando">${icono('recargar').replace('<svg', '<svg class="girar"')}</p>`;
  if (n.error) return `<p class="vacio-mods">No pude llegar a Nexus: ${esc(n.error)}</p>`;
  if (!n.dominio) return '<p class="vacio-mods">Este juego no está en Nexus Mods.</p>';
  if (!n.resultados.length) return `<p class="vacio-mods">En Nexus no hay mods de ${esc(n.dominio.nombre)} que nombren a “${esc(n.buscado || '')}”.</p>`;
  return `<p class="nota">${n.total} mods de ${esc(n.dominio.nombre)} que nombran a “${esc(n.buscado)}”, los más votados primero.</p>
    <ul class="nexus-lista">${n.resultados.map(tarjetaNexus).join('')}</ul>`;
}

const tarjetaNexus = x => `<li class="mr-tarjeta nexus-tarjeta">
    <span class="nexus-img">${x.imagen ? `<img src="${esc(x.imagen)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : icono('caja')}</span>
    <span class="mr-info"><b>${esc(x.titulo)}</b>${x.autor ? `<small>de ${esc(x.autor)}</small>` : ''}<span class="mr-desc">${esc(x.desc)}</span>
      <span class="mr-datos"><span title="Votos (endorsements)">${icono('estrella')} ${milesMr(x.votos)}</span><span title="Bajadas">${icono('bajar')} ${milesMr(x.descargas)}</span></span></span>
    <button type="button" class="boton fantasma" data-fus-url="${esc(x.url)}" title="Abre el mod en Nexus. Bajarlo pide tu cuenta; después arrastralo a la pestaña Mods del juego.">Ver en Nexus</button>
  </li>`;

function pintarMotores() {
  const m = fus.datos.motores;
  if (!m.length) return '';
  const n = m.reduce((s, g) => s + g.juegos.length, 0);
  return `<details class="fus-motores"${fus.motoresAbierto ? ' open' : ''}>
    <summary><span><b>¿Con qué motor está hecho cada juego?</b><small>${n} juegos instalados, en ${m.length} motores. Es solo para curiosear: los del mismo motor suelen ser los más fáciles de mezclar.</small></span><i class="fus-flecha" aria-hidden="true"></i></summary>
    ${m.map(g => `<section class="fus-motor">
      <header><h3>${esc(g.nombre)}</h3><small>${g.juegos.length} ${g.juegos.length === 1 ? 'juego' : 'juegos'}</small></header>
      <p>${esc(g.mezcla)}</p>
      <ul class="fus-motor-juegos">${g.juegos.map(x => { const j = juegoPorId(x.id); return `<li class="${x.antitrampas ? 'gris' : ''}">
        <button type="button" data-ficha="${esc(x.id)}" title="${x.antitrampas ? 'Tiene anti-trampas: modearlo te puede costar un baneo' : 'Abrir su ficha'}">${j ? imagenTapa(j) : ''}<b>${esc(x.nombre)}</b>
        <small>${[x.bits ? `${x.bits} bits` : '', x.antitrampas ? 'anti-trampas' : '', x.en_linea ? 'en línea' : ''].filter(Boolean).join(' · ')}</small></button></li>`; }).join('')}</ul>
    </section>`).join('')}
  </details>`;
}

function pintarFusiones() {
  const c = $('#fusiones .fus-cuerpo');
  if (!fus.datos) { c.innerHTML = `<p class="cargando">${icono('recargar').replace('<svg', '<svg class="girar"')}</p>`; return; }
  const l = fus.datos.fusiones;
  const grupos = [['lista', 'Listas para probar'], ['falta', 'Te falta poco'], ['sin-juego', 'Te falta el juego'], ['otra', 'En otra plataforma']];
  c.innerHTML = `<p class="ayuda">Proyectos que meten un juego adentro de otro, entre los que tenés. Lo que Save Room puede comprobar en tu PC ya viene tildado.</p>` +
    grupos.map(([k, t]) => { const fs = l.filter(f => f.estado === k); return fs.length ? `<h3 class="fus-grupo">${t}<small>${fs.length}</small></h3>${fs.map(tarjetaFusion).join('')}` : ''; }).join('') +
    pintarMotores() +
    '<p class="nota fus-fuente">La lista sale de universal-modder (MIT). Si encontrás otra fusión, se suma en app/fusiones.json.</p>';
  if (fus.entra) { fus.entra = false; entradaPanel(c); }
}

async function cargarCruce(clave, anfitrion, invitado, alPintar) {
  fus.nexus[clave] = { ...(fus.nexus[clave] || {}), cargando: true, abierto: true };
  alPintar();
  try { fus.nexus[clave] = { abierto: true, ...(await api(`/api/nexus/cruce?anfitrion=${encodeURIComponent(anfitrion)}&invitado=${encodeURIComponent(invitado)}`)) }; }
  catch (e) { fus.nexus[clave] = { abierto: true, error: e.message }; }
  alPintar();
}

async function verVideoFusion(f, caja) {
  if (!caja.hidden) { caja.hidden = true; caja.innerHTML = ''; return; }
  caja.hidden = false; caja.innerHTML = `<p class="cargando">${icono('recargar').replace('<svg', '<svg class="girar"')}</p>`;
  try {
    const r = await api('/api/youtube?q=' + encodeURIComponent(f.video || f.titulo));
    const v = (r.resultados || [])[0];
    if (!v) { caja.innerHTML = '<p class="vacio-mods">No encontré un video.</p>'; return; }
    if (typeof audio !== 'undefined' && !audio.paused) controlReproductor('play');   // que no suenen dos cosas a la vez
    caja.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(v.id)}?autoplay=1&rel=0&modestbranding=1" title="${esc(v.titulo)}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>
      <p class="nota">${esc(v.titulo)}${v.canal ? ` · ${esc(v.canal)}` : ''}</p>`;
  } catch (e) { caja.innerHTML = `<p class="vacio-mods">No pude buscar el video: ${esc(e.message)}</p>`; }
}

$('#btn-fusiones').addEventListener('click', abrirFusiones);
$('#fusiones').addEventListener('click', ev => {
  const t = ev.target.closest('button'); if (!t) return;
  if ('cerrar' in t.dataset) return $('#fusiones').close();
  if (t.dataset.ficha) { $('#fusiones').close(); return; }   // la ficha la abre el manejador de siempre
  if (t.dataset.fusUrl) return api('/api/fusiones/abrir', { url: t.dataset.fusUrl }).then(() => aviso('Lo abrí en el navegador.')).catch(fallo);
  const f = fus.datos?.fusiones.find(x => x.id === (t.dataset.fusVideo || t.dataset.fusNexus));
  if (t.dataset.fusVideo && f) return verVideoFusion(f, t.closest('.fus-tarjeta').querySelector('.fus-video'));
  if (t.dataset.fusNexus && f) {
    const n = fus.nexus[f.id];
    const repintar = () => { const art = $(`#fusiones [data-fus="${CSS.escape(f.id)}"]`); if (art) art.outerHTML = tarjetaFusion(f); };
    if (n?.abierto) { n.abierto = false; return repintar(); }
    if (n && !n.error && !n.cargando) { n.abierto = true; return repintar(); }
    return cargarCruce(f.id, f.anfitrion.juego.id, (f.invitado.nombre || '').replace(/\s*\(.*\)$/, ''), repintar);
  }
});
$('#fusiones').addEventListener('toggle', ev => { if (ev.target.matches('.fus-motores')) fus.motoresAbierto = ev.target.open; }, true);
