/* Gestor de biblioteca: los fondos de pantalla (Wallpaper Engine y los tuyos). */
'use strict';

const cerrarAvisos = () => $$('.aviso').forEach(a => a.remove());
/* ---------- fondos de pantalla (Wallpaper Engine) ----------
   Las vistas previas son imagenes quietas; la animada se carga solo mientras el mouse esta encima. */
const fnd = { lista: null, tipo: '', q: '', origen: 'workshop', corriendo: false, hay: true, encendiendo: false };
const urlFondoArchivo = id => `/fondo-archivo?id=${encodeURIComponent(id)}&t=${encodeURIComponent(TOKEN)}`;
const urlFondo = (id, animada) => `/fondo-vista?id=${encodeURIComponent(id)}&t=${encodeURIComponent(TOKEN)}${animada ? '&animada=1' : ''}`;
async function abrirFondos() {
  const d = $('#fondos'); d.showModal(); fnd.capturas = null;   // las capturas se vuelven a buscar cada vez que se abre
  try { const r = await api('/api/fondos'); fnd.lista = r.hay ? r.fondos : []; fnd.corriendo = !!r.corriendo; fnd.hay = !!r.hay; fnd.pausado = !!r.pausado; fotoFondoPuesto(); }
  catch (e) { fallo(e); fnd.lista = []; }
  pintarFondos();
}
function pintarFondos() {
  const d = $('#fondos');
  // sin Wallpaper Engine en la compu, su pestaña queda en gris y se ven los tuyos
  if (!fnd.hay && fnd.origen === 'workshop') fnd.origen = 'propio';
  d.classList.toggle('sin-we', !fnd.hay);
  const we = $('#fondos [data-fondo-origen="workshop"]');
  we.disabled = !fnd.hay;
  we.title = fnd.hay ? '' : 'No encontré Wallpaper Engine en esta compu (se consigue en Steam).';
  d.dataset.origen = fnd.origen;
  $$('#fondos [data-fondo-origen]').forEach(b => b.setAttribute('aria-selected', b.dataset.fondoOrigen === fnd.origen));
  const q = sinAcentos(fnd.q.trim());
  const l = (fnd.lista || []).filter(f => f.origen === fnd.origen && (fnd.origen === 'propio' || !fnd.tipo || f.tipo === fnd.tipo) && (!q || coincide(sinAcentos(f.titulo), q)));
  $$('#fondos [data-fondo-tipo]').forEach(b => b.setAttribute('aria-pressed', b.dataset.fondoTipo === fnd.tipo));
  $('#fondos .fondos-grilla').innerHTML = l.length ? l.map(f => `<li class="fnd${f.puesto ? ' puesto' : ''}" data-fondo="${esc(f.id)}" data-animada="${f.animada ? 1 : 0}">
      <div class="fondo-img">${f.hay_vista ? `<img src="${urlFondo(f.id)}" alt="" loading="lazy" decoding="async">` : icono('fondos')}${f.puesto ? `<span class="sello">${fnd.pausado ? 'Puesto · en pausa' : 'Puesto'}</span>` : ''}</div>
      <div class="fondo-pie"><b title="${esc(f.titulo)}">${esc(f.titulo)}</b><small>${esc(f.tipo)}</small></div>
      <div class="fondo-acciones">${f.puesto && f.tipo === 'Foto' ? '' : f.puesto ? `<button type="button" class="boton fondo-pausa" data-fondo-pausa aria-pressed="${fnd.pausado}" title="${fnd.pausado ? 'Está en pausa: tocá para que siga' : 'Pausar el movimiento del fondo'}">${icono(fnd.pausado ? 'jugar' : 'pausa')}${fnd.pausado ? 'En pausa' : 'Pausar'}</button>` : `<button type="button" class="boton" data-fondo-poner="${esc(f.id)}">Ponerlo</button>`}${f.origen === 'propio' ? `<button type="button" class="icono-boton" data-fondo-borrar="${esc(f.id)}" data-titulo="${esc(f.titulo)}" title="Mandar a la Papelera" aria-label="Mandar a la Papelera">${icono('papelera')}</button>` : ''}${f.foto ? '' : `<button type="button" class="icono-boton" data-fondo-we title="Abrir en Wallpaper Engine (para cambiarle cosas o desuscribirte)" aria-label="Abrir en Wallpaper Engine">${icono('lapiz')}</button>`}</div>
    </li>`).join('') : `<li class="vacio-mods">${fnd.lista ? 'No hay fondos con eso.' : 'Cargando…'}</li>`;
  const g = $('#fondos .fondos-grilla');
  if (fnd.lista && !g.querySelector('.fnd')) g.innerHTML = `<li class="vacio-mods">${fnd.q || fnd.tipo ? 'No hay fondos con eso.' : fnd.origen === 'propio'
    ? 'Todavía no sumaste fondos tuyos. Soltá acá un video o una imagen, o usá una captura desde la ficha de un juego.'
    : 'No tenés fondos suscriptos. Buscá alguno en el Workshop (botón de abajo).'}</li>`;
  // Wallpaper Engine no se abre solo: adentro de su pestaña hay un boton de encendido
  if (fnd.origen === 'propio') pintarTuyos(l);
  const apagado = fnd.origen === 'workshop' && fnd.lista && !fnd.corriendo;
  d.classList.toggle('we-apagado', !!apagado);
  if (apagado) $('#fondos .fondos-grilla').innerHTML = panelEncender();
}
$('#btn-fondos').addEventListener('click', abrirFondos);
$('#fondos').addEventListener('click', async ev => {
  const d = $('#fondos');
  if (ev.target === d || ev.target.closest('[data-cerrar]')) return d.close();
  const tipo = ev.target.closest('[data-fondo-tipo]');
  if (tipo) { fnd.tipo = tipo.dataset.fondoTipo; return pintarFondos(); }
  const poner = ev.target.closest('[data-fondo-poner]');
  if (poner) return ocupado(poner, async () => {
    await api('/api/fondos/poner', { id: poner.dataset.fondoPoner });
    fnd.lista.forEach(f => { f.puesto = f.id === poner.dataset.fondoPoner; });
    aviso(poner.dataset.fondoPoner.startsWith('foto-') ? 'Foto puesta de fondo de Windows.' : 'Fondo puesto.'); pintarFondos(); fotoFondoPuesto();
  });
  const borrar = ev.target.closest('[data-fondo-borrar]');
  if (borrar) return ocupado(borrar, async () => {
    if (!await confirmar('¿Mandar el fondo a la Papelera?', `Se borra la copia de «${borrar.dataset.titulo}» que guardó Save Room y va a la Papelera de Windows (se puede recuperar). Tu foto o video original no se toca.`, 'Mandar a la Papelera', true)) return;
    await api('/api/fondos/borrar', { id: borrar.dataset.fondoBorrar });
    fnd.lista = fnd.lista.filter(f => f.id !== borrar.dataset.fondoBorrar); aviso('Fondo a la Papelera.'); pintarFondos();
  });
  const sacar = ev.target.closest('[data-fondo-sacar]');
  if (sacar) return ocupado(sacar, async () => {
    await api('/api/fondos/sacar', {}); (fnd.lista || []).forEach(f => { f.puesto = false; });
    aviso('Saqué el fondo animado.'); pintarFondos();
  });
});
$('#fondos-q').addEventListener('input', ev => { fnd.q = ev.target.value; pintarFondos(); });
// la animada solo mientras el mouse esta encima
$('#fondos').addEventListener('pointerover', ev => {
  const li = ev.target.closest('.fnd[data-animada="1"]'); const img = li?.querySelector('img');
  if (img && !img.dataset.quieta) { img.dataset.quieta = img.src; img.src = urlFondo(li.dataset.fondo, true); }
});
$('#fondos').addEventListener('pointerout', ev => {
  const li = ev.target.closest('.fnd'); if (!li || li.contains(ev.relatedTarget)) return;
  const img = li.querySelector('img'); if (img?.dataset.quieta) { img.src = img.dataset.quieta; delete img.dataset.quieta; }
});
// "Tuyos": arriba lo ultimo fijado (tus fondos propios) y abajo tus capturas, de a 5 por juego, para ponerlas de fondo
async function cargarCapturasFondo() {
  if (fnd.capturas || fnd.cargandoCapturas) return;
  fnd.cargandoCapturas = true;
  try { fnd.capturas = (await api('/api/fondos/capturas')).grupos || []; } catch { fnd.capturas = []; }
  fnd.cargandoCapturas = false;
  if (fnd.origen === 'propio') pintarFondos();
}
function pintarTuyos(propios) {
  const g = $('#fondos .fondos-grilla');
  if (!fnd.capturas) cargarCapturasFondo();
  const q = sinAcentos(fnd.q.trim());
  const grupos = (fnd.capturas || []).filter(x => !q || coincide(sinAcentos(x.nombre), q));
  const titulo = (t, extra = '') => `<li class="fnd-seccion"><h3>${t}</h3>${extra}</li>`;
  let html = '';
  const subir = `<button type="button" class="boton fantasma chico fnd-subir" data-fondo-subir>Subir una foto o un video</button>`;
  // arriba solo el ultimo que pusiste de fondo (no los que nada mas subiste)
  const ultimo = propios.filter(f => f.fijado || f.puesto).sort((a, b) => (b.puesto - a.puesto) || (b.fijado - a.fijado))[0];
  const tarjeta = ultimo && g.querySelector(`.fnd[data-fondo="${CSS.escape(ultimo.id)}"]`);
  if (tarjeta) html += titulo('Último fijado') + tarjeta.outerHTML;
  // tus subidos, como las capturas de cada juego: de a 5, con "Ver todos"; si son muchisimos, el resto en la carpeta
  const MAX = 40, todos = fnd.verSubidos;
  const subidos = [...propios].sort((a, b) => b.fecha - a.fecha);
  const visibles = subidos.slice(0, todos ? MAX : 5);
  const botones = `<span class="fnd-botones">${subidos.length > 5 ? `<button type="button" class="boton fantasma chico" data-ver-subidos>${todos ? 'Ver menos' : `Ver todos (${subidos.length})`}</button>` : ''}<button type="button" class="boton fantasma chico" data-fondos-carpeta>Abrir carpeta</button>${subir}</span>`;
  if (subidos.length || !q) html += titulo('Subidos por vos', `${subidos.length ? `<small>${subidos.length} fondo${subidos.length === 1 ? '' : 's'}</small>` : ''}${botones}`);
  if (subidos.length) html += `<li class="fnd-capturas"><ul>${visibles.map((f, k) => `
    <li class="fnd-captura${f.puesto ? ' puesto' : ''}">${f.hay_vista ? `<img src="${urlFondo(f.id)}" alt="Ver «${esc(f.titulo)}»" loading="lazy" decoding="async" data-subido-ver="${k}">` : `<span class="fnd-sin-vista" data-subido-ver="${k}">${icono('fondos')}</span>`}
      <span class="fnd-captura-nombre">${esc(f.titulo)}</span>
      <button type="button" class="captura-borrar" data-fondo-borrar="${esc(f.id)}" data-titulo="${esc(f.titulo)}" title="Mandar a la Papelera" aria-label="Mandar a la Papelera">${icono('papelera')}</button>
      <button type="button" class="captura-a-fondo" data-fondo-poner="${esc(f.id)}" title="Ponerlo de fondo de pantalla" aria-label="Ponerlo de fondo de pantalla">${icono('fondos')}</button></li>`).join('')}</ul></li>`
    + (todos && subidos.length > MAX ? `<li class="vacio-mods">Y ${subidos.length - MAX} más: <button type="button" class="boton fantasma chico" data-fondos-carpeta>Abrir la carpeta</button></li>` : '');
  else if (!q) html += `<li class="vacio-mods">Todavía no subiste fondos. Subí una foto o un video, soltalo acá, o tocá el botoncito de una captura de abajo.</li>`;
  fnd.subidos = visibles;
  html += grupos.map(x => titulo(esc(x.nombre), `<small>${x.total} captura${x.total === 1 ? '' : 's'}</small>`) + `<li class="fnd-capturas"><ul>${x.fotos.map((f, k) => `
    <li class="fnd-captura"><img src="${urlMiniatura(x.id, f.n)}" alt="Ver la captura" loading="lazy" decoding="async" data-fondo-ver="${esc(x.id)}" data-i="${k}">
      <button type="button" class="captura-a-fondo" data-captura-fondo="${esc(x.id)}" data-n="${f.n}" title="Ponerla de fondo de pantalla" aria-label="Ponerla de fondo de pantalla">${icono('fondos')}</button></li>`).join('')}</ul></li>`).join('');
  if (!fnd.capturas) html += `<li class="vacio-mods">Buscando tus capturas…</li>`;
  else if (q && !propios.length && !grupos.length) html = `<li class="vacio-mods">No hay fondos con eso.</li>`;
  g.innerHTML = html;
}
$('#fondos').addEventListener('click', ev => {
  if (ev.target.closest('[data-ver-subidos]')) { fnd.verSubidos = !fnd.verSubidos; return pintarFondos(); }
  if (ev.target.closest('[data-fondos-carpeta]')) return api('/api/fondos/carpeta', {}).catch(fallo);
  const sub = ev.target.closest('[data-subido-ver]');
  if (sub) return abrirVisorDe(null, fnd.subidos.map(f => ({ fondo: f.id, fecha: f.fecha, video: !f.foto, src: urlFondoArchivo(f.id) })), +sub.dataset.subidoVer);
  const ver = ev.target.closest('[data-fondo-ver]');
  if (ver) { const g = fnd.capturas?.find(x => x.id === ver.dataset.fondoVer); if (g) abrirVisorDe(g.id, g.fotos, +ver.dataset.i); return; }
  const b = ev.target.closest('[data-captura-fondo]'); if (!b) return;
  ocupado(b, async () => {
    aviso('Armando el fondo…', { ms: 20000 });
    await api('/api/fondos/desde-captura', { id: b.dataset.capturaFondo, n: +b.dataset.n, poner: true });
    const r = await api('/api/fondos'); fnd.lista = r.fondos || [];
    cerrarAvisos(); aviso('Listo: es tu fondo de pantalla.');
    pintarFondos(); fotoFondoPuesto();
  });
});

// soltar un video o una imagen en la ventana de fondos: se suma como fondo propio
$('#fondos').addEventListener('dragover', ev => { ev.preventDefault(); ev.stopPropagation(); $('#fondos').classList.add('encima'); });
$('#fondos').addEventListener('dragleave', ev => { if (!$('#fondos').contains(ev.relatedTarget)) $('#fondos').classList.remove('encima'); });
$('#fondos').addEventListener('drop', async ev => {
  ev.preventDefault(); ev.stopPropagation(); $('#fondos').classList.remove('encima');
  subirFondos([...ev.dataTransfer.files]);
});
$('#fondos').addEventListener('click', ev => { if (ev.target.closest('[data-fondo-subir]')) $('#fondos-archivo').click(); });
$('#fondos-archivo').addEventListener('change', ev => { subirFondos([...ev.target.files]); ev.target.value = ''; });
async function subirFondos(archivos) {
  for (const f of archivos) {
    aviso(`Sumando ${f.name}…`, { ms: 60000 });
    try {
      await fetch(`/api/fondos/subir?nombre=${encodeURIComponent(f.name)}`, { method: 'POST', headers: { 'X-Token': TOKEN }, body: f })
        .then(async r => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'No se pudo.'); });
      $$('.aviso').forEach(a => a.remove()); aviso(`Sumado: ${f.name}.`);
    } catch (e) { $$('.aviso').forEach(a => a.remove()); fallo(e); }
  }
  const r = await api('/api/fondos'); fnd.lista = r.fondos || []; pintarFondos(); fotoFondoPuesto();
}

// Fondos: dos pestañas. "Tuyos" (tus fotos y videos) se ve de entrada; "Wallpaper Engine" muestra lo que tenes suscripto
// y recien ahi abre Wallpaper Engine si estaba cerrado. Para buscar nuevos, el boton al Workshop.
$('#fondos').addEventListener('click', ev => {
  const b = ev.target.closest('[data-fondo-origen]'); if (!b) return;
  if (b.disabled) return;
  fnd.origen = b.dataset.fondoOrigen; fnd.tipo = '';
  pintarFondos();
});

// el boton de fondos de arriba: la foto del fondo puesto (como una foto apoyada), del tamaño del disco
async function fotoFondoPuesto() {
  const b = $('#btn-fondos');
  if (!fnd.lista) { try { const r = await api('/api/fondos'); fnd.lista = r.hay ? r.fondos : []; fnd.corriendo = !!r.corriendo; fnd.hay = !!r.hay; } catch { return; } }
  b.classList.toggle('sin-we', !fnd.hay);
  if (!fnd.hay) b.title = 'Los fondos necesitan Wallpaper Engine (se consigue en Steam).';
  const f = fnd.lista.find(x => x.puesto && x.hay_vista);
  const vieja = b.querySelector('.fondo-foto'); if (vieja) vieja.outerHTML = '';
  b.classList.toggle('con-foto', !!f);
  if (f) b.insertAdjacentHTML('beforeend', `<span class="fondo-foto" aria-hidden="true"><img src="${urlFondo(f.id)}" alt=""></span>`);
}
setTimeout(fotoFondoPuesto, 1500);

// Fondos: Wallpaper Engine va primero (es lo fuerte) pero no se abre solo: adentro de su pestaña hay un boton de
// encendido que se anima mientras arranca. Si la compu no tiene Wallpaper Engine, queda todo en gris.
function panelEncender() {
  const e = fnd.encendiendo;
  return `<li class="we-encender${e ? ' encendiendo' : ''}">
    <button type="button" class="we-boton" data-we-encender aria-label="Encender Wallpaper Engine"${e ? ' disabled' : ''}>
      <span class="we-anillo" aria-hidden="true"></span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M6.6 6.8a7.5 7.5 0 1 0 10.8 0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>
    </button>
    <b>${e ? 'Encendiendo Wallpaper Engine…' : 'Wallpaper Engine está apagado'}</b>
    <small>${e ? 'En un ratito aparecen tus fondos.' : 'Tocá el botón para encenderlo y ver los fondos que tenés suscriptos.'}</small>
  </li>`;
}
$('#fondos').addEventListener('click', async ev => {
  const b = ev.target.closest('[data-we-encender]'); if (!b || fnd.encendiendo) return;
  fnd.encendiendo = true; pintarFondos();
  try {
    await api('/api/fondos/arrancar', {});
    for (let i = 0; i < 40; i++) {   // hasta 20 s esperando que aparezca el proceso
      await new Promise(r => setTimeout(r, 500));
      if ((await api('/api/fondos')).corriendo) break;
    }
    fnd.corriendo = true;
    $('#fondos .we-encender')?.classList.add('encendido');
    await new Promise(r => setTimeout(r, 650));
  } catch (e) { fallo(e); }
  fnd.encendiendo = false; pintarFondos();
});

// Fondos: "Abrir en Wallpaper Engine" (en vez de la pagina de Steam) y pausar el fondo puesto
$('#fondos').addEventListener('click', ev => {
  const we = ev.target.closest('[data-fondo-we]');
  if (we) return ocupado(we, async () => { await api('/api/fondos/mostrar', {}); aviso('Abriendo Wallpaper Engine…'); });
  const pa = ev.target.closest('[data-fondo-pausa]');
  if (pa) return ocupado(pa, async () => {
    const r = await api('/api/fondos/pausa', { pausar: !fnd.pausado });
    fnd.pausado = !!r.pausado; pintarFondos();
  });
});

/* Imágenes (20/12): Fondos y Capturas son dos pestañas del mismo lugar; cambiar de una a otra cambia de panel sin cerrar */
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-imagenes]'); if (!b || b.getAttribute('aria-selected') === 'true') return;
  const de = b.closest('dialog'), a = b.dataset.imagenes;
  de?.close();
  if (a === 'fondos') abrirFondos(); else abrirGaleria();
});

