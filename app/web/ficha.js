/* Gestor de biblioteca: la ficha de un juego (configuracion, capturas, opinion, Minecraft y Modrinth). */
'use strict';

/* ---------- ficha de un juego ---------- */
function transicion(fn, origen) {
  if (!document.startViewTransition || MENOS_MOVIMIENTO) { fn(); return; }
  if (origen) origen.style.viewTransitionName = 'tapa-elegida';
  document.startViewTransition(() => { if (origen) origen.style.viewTransitionName = ''; fn(); });
}

// guardada: la ficha que ya se tenia (al volver desde Musica). Se muestra al instante y se refresca por detras.
async function abrirFicha(id, pestana = null, guardada) {   // sin pestaña: la primera (ver pintarFicha)
  try {
    const d = guardada?.juego.id === id ? guardada : await api('/api/juego?id=' + encodeURIComponent(id));
    const origen = $(`.estante [data-tapa="${CSS.escape(id)}"]`);
    transicion(() => {
      estado.ficha = d; estado.pestana = pestana; estado.editando = false; estado.borrador = null;
      pintarFicha(true);
      contarDatos($('#ficha'));
      $('#ficha').hidden = false; $('#ficha-fondo').hidden = false; $('#ficha').scrollTop = 0;   // cada ficha arranca arriba, aunque la anterior quedara desplazada
      document.body.style.overflow = 'hidden';
      $('#ficha .cerrar').focus({ preventScroll: true });
    }, origen && origen.getBoundingClientRect().width ? origen : null);
    if (d === guardada) recargarFicha().catch(() => {});
  } catch (e) { fallo(e); }
}

function cerrarFicha() {
  if ($('#ficha').hidden) return;
  const id = estado.ficha?.juego.id;
  const destino = id && $(`.estante [data-tapa="${CSS.escape(id)}"]`);
  transicion(() => {
    $('#ficha').hidden = true; $('#ficha-fondo').hidden = true;
    document.body.style.overflow = '';
    if (destino) destino.style.viewTransitionName = 'tapa-elegida';
    estado.ficha = null; estado.editando = false; estado.borrador = null;
  });
  if (destino) setTimeout(() => { destino.style.viewTransitionName = ''; destino.closest('button')?.focus({ preventScroll: true }); }, 500);
}

async function recargarFicha() {
  if (!estado.ficha) return;
  const id = estado.ficha.juego.id;
  const d = await api('/api/juego?id=' + encodeURIComponent(id));
  if (estado.ficha?.juego.id !== id || $('#ficha').hidden) return;   // mientras tanto se cerro o se abrio otra
  estado.ficha = d;
  pintarFicha(false);
}

function pintarFicha(completa) {
  const { juego: j, mods, respaldos } = estado.ficha;
  const tieneMods = j.instalado;   // 22/12: todos los instalados, aunque no se sepa donde van: abajo esta la tienda de Nexus
  const nMods = mods.reduce((s, u) => s + (u.soloVer ? 0 : u.items.filter(i => i.activo).length), 0);
  // 22/12: Carpetas va junto con Partidas, y los Logs adentro de Configuración (desplegables). Si el juego esta
  // instalado, la descripcion importa menos: va despues de Mods y la ficha abre en Partidas.
  const descripcion = ['opinion', 'Descripción'];
  const pestanas = [
    ...(j.instalado ? [] : [descripcion]),
    ['partidas', 'Partidas y carpetas', respaldos.length || null],
    ...(tieneMods ? [['mods', 'Mods', nMods || null]] : []),
    ...(j.instalado ? [descripcion] : []),
    ...(estado.ficha.capturas?.total || estado.ficha.capturas?.videos ? [['capturas', 'Capturas', estado.ficha.capturas.total + estado.ficha.capturas.videos]] : []),
    ['config', 'Configuración'],
  ];
  estado.pestana = { resumen: 'partidas', historial: 'config' }[estado.pestana] || estado.pestana;   // las de antes
  if (!pestanas.some(p => p[0] === estado.pestana)) estado.pestana = pestanas[0][0];
  const ficha = $('#ficha');
  if (completa || !$('.ficha-cabeza', ficha)) {
    const fondo = j.arte.fondo ? `<div class="fondo" style="background-image:url('${urlArte(j, 'fondo')}')"></div>` : '';
    const h = horas(j.minutos);
    ficha.innerHTML = `
      <header class="ficha-cabeza">${fondo}
        ${imagenTapa(j, 'style="view-transition-name:tapa-elegida"', false)}
        <div>
          <h2 class="titulo-juego" id="ficha-titulo">${esc(j.nombre)}</h2>
          <p class="ficha-sub">
            <span>Última vez <b>${esc(haceCuanto(j.ultima_vez))}</b></span>
            ${h ? `<span title="${ORIGEN_HORAS[j.origen_horas]?.[1] || ''}"><b>${h}</b> jugadas${ORIGEN_HORAS[j.origen_horas] ? `, ${ORIGEN_HORAS[j.origen_horas][0]}` : ''}</span>` : ''}
            ${j.instalado && j.bytes ? `<span>Ocupa <b>${peso(j.bytes)}</b></span>` : ''}
          </p>
          ${j.solo_steam ? `<p class="ficha-origen">No queda nada de este juego en la PC: las horas y la fecha salen de tu historial de Steam${estado.cuentaSteam ? ` (cuenta ${esc(estado.cuentaSteam)})` : ''}.</p>` : ''}
          ${j.solo_biblioteca === 'epic' ? `<p class="ficha-origen">Está en tu biblioteca de Epic Games${j.minutos ? ': las horas y la fecha salen del launcher de Epic' : ', sin jugar todavía'}.</p>` : ''}
          ${typeof lineaNube === 'function' ? lineaNube(j) : ''}
          <div class="opinion-cabeza" id="opinion-cabeza"></div>
          <div id="estado-elegido">${estadoElegido(j)}</div>
          ${botonJugar(j)}
          ${musicaDelJuego(j)}
          ${origenTienda(j)}
        </div>
        <button class="icono-boton cerrar" data-cerrar aria-label="Cerrar ficha">${icono('cerrar')}</button>
      </header>
      <nav class="pestanas" role="tablist"></nav>
      <div class="panel" role="tabpanel"></div>`;
    // la tapa de la ficha pierde el nombre de transicion cuando termina de abrir
    setTimeout(() => { const t = $('.ficha-cabeza .tapa-img', ficha); if (t && !ficha.hidden) t.style.viewTransitionName = ''; }, 600);
  }
  $('.pestanas', ficha).innerHTML = pestanas.map(([id, t, n]) =>
    `<button role="tab" data-pestana="${id}" aria-selected="${estado.pestana === id}">${t}${n ? `<span class="cuenta">${n}</span>` : ''}</button>`).join('');
  ficha.classList.toggle('viendo-opinion', estado.pestana === 'opinion');
  pintarOpinionCabeza();
  const panel = $('.panel', ficha);
  panel.innerHTML = { partidas: panelPartidasYCarpetas, mods: panelMods, capturas: panelCapturas, opinion: panelDescripcion, config: panelConfigYLogs }[estado.pestana]();
  if (estado.pestana === 'opinion' && estado.editando) prepararEditor();
  if (estado.pestana === 'opinion') cargarDescripcion(j);
  if (estado.pestana === 'mods' && j.id === 'minecraft') cargarMinecraft();
  if (estado.pestana === 'mods' && j.id !== 'minecraft') pintarNexusTienda(j);
}

function filaRuta(tipo, ruta, sub = '', { existe = true, crear = null } = {}) {
  const acciones = existe
    ? `<button class="icono-boton" data-copiar="${esc(ruta)}" title="Copiar la ruta" aria-label="Copiar la ruta">${icono('copiar')}</button>
       <button class="icono-boton" data-carpeta="${esc(ruta)}" title="Abrir en el Explorador" aria-label="Abrir en el Explorador">${icono('carpeta')}</button>`
    : `<button class="icono-boton" data-copiar="${esc(ruta)}" title="Copiar la ruta" aria-label="Copiar la ruta">${icono('copiar')}</button>
       ${crear ? `<button class="boton fantasma" data-crear="${crear}">${icono('mas')} Crear carpeta</button>` : ''}`;
  return `<div class="ruta"><span class="ruta-tipo">${tipo}${sub ? `<small>${sub}</small>` : ''}</span><code>${esc(ruta)}</code><span class="ruta-acciones">${acciones}</span></div>`;
}

// Partidas y carpetas: los respaldos arriba (lo que mas se usa) y todas las carpetas del juego abajo
function panelPartidasYCarpetas() {
  return panelPartidas() + `<section class="bloque"><div class="bloque-cabeza"><h3>Carpetas</h3></div>${panelCarpetas()}</section>`;
}
// Configuracion, y al pie los logs plegados
function panelConfigYLogs() {
  const n = estado.ficha.registro?.length || 0;
  return panelConfig() + `<details class="bloque ficha-logs"${estado.logsAbiertos ? ' open' : ''}>
    <summary><b>Logs</b><small>${n ? `${n} cosas que hizo Save Room con este juego` : 'Todavía no se hizo nada con este juego'}</small></summary>
    ${panelHistorial()}</details>`;
}

function panelCarpetas() {
  const j = estado.ficha.juego;
  const filas = [];
  if (j.instalacion) filas.push(filaRuta('Instalación', j.instalacion, j.bytes ? peso(j.bytes) : ''));
  j.peso_extra?.forEach(p => filas.push(filaRuta('Datos del juego', p, 'versiones, mods y ajustes')));
  j.partidas.forEach((p, i) => filas.push(filaRuta('Partidas y configuración', p, j.partidas.length > 1 ? `carpeta ${i + 1} de ${j.partidas.length}` : '')));
  j.respaldo.forEach(p => filas.push(filaRuta('Respaldo viejo', p, 'copia que guardaste vos')));
  (j.capturas || []).forEach(p => filas.push(filaRuta('Capturas', p,
    /\\760\\remote\\/.test(p) ? 'de Steam (F12)' : /\\Videos\\Captures\\/i.test(p) ? 'de Xbox Game Bar' : /Capturas de juegos/.test(p) ? 'guardadas en Imágenes' : 'del juego')));
  j.mods.filter(m => m.existe && m.id !== 'workshop').forEach(m => filas.push(filaRuta('Mods', m.ruta, m.nombre)));
  j.mods.filter(m => m.id === 'workshop').forEach(m => filas.push(filaRuta('Workshop', m.ruta, 'lo maneja Steam')));
  let restos = '';
  if (j.restos && j.bytes_restos > 10 * 2 ** 20) restos = `<div class="alerta">${icono('aviso')}<span>Quedaron ${j.bytes_restos ? peso(j.bytes_restos) : 'archivos'} de una instalación anterior en la carpeta de abajo. El juego no está instalado: si no tenés mods ni archivos tuyos ahí, se puede borrar a mano para liberar espacio.</span></div>` + filaRuta('Restos de instalación', j.restos, j.bytes_restos ? peso(j.bytes_restos) : '');
  return `<p class="ayuda">Todas las carpetas de ${esc(j.nombre)}. Copiá la ruta o abrila en el Explorador. Nada se mueve de lugar: el juego y su launcher las siguen encontrando donde están.</p>
    <div class="rutas">${filas.join('') || `<p class="nota">${j.solo_biblioteca ? 'Este juego no dejó carpetas en la PC. Si lo instalás, aparecen solas.' : 'No hay carpetas anotadas para este juego.'}</p>`}</div>${restos}`;
}

function panelPartidas() {
  const { juego: j, respaldos } = estado.ficha;
  if (!j.partidas.length) return `<p class="ayuda">No sé dónde guarda las partidas ${esc(j.nombre)}. Cuando aparezca una carpeta con su nombre en Documentos, Saved Games o AppData, te la voy a sugerir en la pantalla principal.</p>`;
  const total = j.bytes_partidas ? ` (${peso(j.bytes_partidas)})` : '';
  return `
    <section class="bloque">
      <div class="bloque-cabeza">
        <h3>Respaldos</h3>
        <button class="boton fantasma" data-carpeta="${esc(estado.ficha.carpeta_respaldos)}" ${respaldos.length ? '' : 'hidden'}>${icono('carpeta')} Ver carpeta</button>
        <button class="boton" data-respaldar>${icono('caja')} Hacer respaldo ahora${total}</button>
      </div>
      <p class="nota">Cada respaldo es un .zip con fecha en MaguFiles\\Juegos\\Respaldos. Al restaurar, primero se guarda otro respaldo de cómo están las partidas ahora, por si te arrepentís.</p>
      ${respaldos.length ? `<ul class="respaldos">${respaldos.map(r => `
        <li class="respaldo">
          <span><b>${esc(fechaLarga(r.fecha))}</b><small>${esc(r.archivo)}, ${peso(r.bytes)}</small></span>
          <span class="acciones">
            <button class="boton fantasma" data-restaurar="${esc(r.archivo)}">${icono('restaurar')} Restaurar</button>
            <button class="icono-boton" data-carpeta="${esc(r.ruta)}" data-seleccionar title="Mostrar en la carpeta" aria-label="Mostrar en la carpeta">${icono('carpeta')}</button>
            <button class="icono-boton" data-papelera="${esc(r.archivo)}" title="Mandar a la Papelera" aria-label="Mandar a la Papelera">${icono('papelera')}</button>
          </span>
        </li>`).join('')}</ul>` : '<p class="vacio-mods">Todavía no hay respaldos de este juego.</p>'}
    </section>`;
}

function panelMods() {
  const { juego: j, mods } = estado.ficha;
  const intro = j.vortex ? `<p class="ayuda">Los mods de ${esc(j.nombre)} los administra Vortex: acá ves cuáles tenés, cuándo se bajaron y dónde quedaron. Save Room no los mueve.</p>` : `<p class="ayuda">Dónde están los mods de ${esc(j.nombre)} y dónde se ponen los nuevos. Al desactivar un mod se mueve a la carpeta de desactivados del mismo juego, y antes se guarda una copia .zip. No se borra nada.</p>`;
  if (j.id !== 'minecraft') return (mods.length ? intro : `<p class="ayuda">Todavía no sé dónde van los mods de ${esc(j.nombre)}. Abajo están los de Nexus y las herramientas para su motor; lo que bajes se instala siguiendo las instrucciones de cada mod.</p>`)
    + bloqueVortex() + mods.map(bloqueMods).join('') + '<section class="bloque modrinth nexus-tienda" id="nexus-tienda" data-necesita-red="Sin conexión: Nexus vuelve cuando haya internet. Tus mods se pueden activar y desactivar igual."></section>';
  // Minecraft: arriba se elige que ver (mods, shaders o paquetes de recursos); debajo, lo que tenes y lo que podes bajar de Modrinth
  const sec = estado.mcSeccion || 'mods';
  const tabs = MC_SECCIONES.map(s => {
    const u = mods.find(s.es), n = u ? u.items.filter(i => i.activo).length : 0;
    return `<button role="tab" aria-selected="${sec === s.id}" data-mc-seccion="${s.id}">${s.titulo}<small>${n}</small></button>`;
  }).join('');
  const u = mods.find(MC_SECCIONES.find(s => s.id === sec).es);
  const cuerpo = !u ? '' : u.minecraft ? `<section class="bloque" id="mc-bloque"><div class="cargando">${icono('recargar').replace('<svg', '<svg class="girar"')}</div></section>` : bloqueMods(u);
  return intro + `<div class="segmentos mc-secciones" role="tablist" aria-label="Qué ver">${tabs}</div>` + cuerpo + '<section class="bloque modrinth" id="modrinth" data-necesita-red="Sin conexión: Modrinth vuelve cuando haya internet. Tus mods se pueden activar y desactivar igual."></section>';
}
// 23/12: los mods que bajó e instaló Vortex (cuándo y dónde), si Vortex administra el juego
function bloqueVortex() {
  const v = estado.ficha.vortex; if (!v) return '';
  const fila = m => `<li class="mod mod-vortex${m.activo ? '' : ' apagado-mod'}">
      <span class="mod-nombre">${esc(m.nombre)}${m.version ? `<small>v${esc(m.version)}${m.activo ? '' : ' · desactivado en Vortex'}</small>` : ''}</span>
      <span class="mod-meta"><small>${m.bajado ? `Bajado el ${esc(fechaLarga(m.bajado))}${m.bytes ? ` · ${peso(m.bytes)}` : ''}` : 'Sin el archivo bajado'}<br>Instalado el ${esc(fechaLarga(m.instalado))}</small></span>
      <span class="acciones">${m.nexus ? `<button type="button" class="icono-boton" data-nx-url="${esc(m.nexus)}" title="Ver en Nexus" aria-label="Ver ${esc(m.nombre)} en Nexus">${icono('externo')}</button>` : ''}
        <button type="button" class="icono-boton" data-carpeta="${esc(m.archivo || m.carpeta)}" data-seleccionar title="${m.archivo ? 'Mostrar el archivo bajado' : 'Mostrar su carpeta en Vortex'}" aria-label="Mostrar en la carpeta">${icono('carpeta')}</button></span>
    </li>`;
  const rutas = [v.descargas && filaRuta('Bajados', v.descargas, 'los comprimidos que bajó Vortex'), v.staging && filaRuta('Instalados', v.staging, 'una carpeta por mod; Vortex los enlaza al juego')].filter(Boolean);
  return `<section class="bloque"><div class="bloque-cabeza"><h3>Mods de Vortex</h3><span class="estado">${v.mods.filter(m => m.activo).length} activos de ${v.mods.length}</span></div>
    <p class="nota">Lo más nuevo primero. Se activan, desactivan y ordenan en Vortex.</p>
    <p class="mods-vortex"><button type="button" class="boton" data-vortex-abrir>${icono('externo')} Administrar en Vortex</button></p>
    <div class="rutas">${rutas.join('')}</div>
    ${v.mods.length ? deASeis('vortex', v.mods, fila) : '<p class="vacio-mods">Vortex todavía no tiene mods para este juego.</p>'}</section>`;
}
const MC_SECCIONES = [
  { id: 'mods', titulo: 'Mods', tipo: 'mod', es: u => u.minecraft },
  { id: 'shaders', titulo: 'Shaders', tipo: 'shader', es: u => u.mcpack === 'shader' },
  { id: 'recursos', titulo: 'Paquetes de recursos', tipo: 'resourcepack', es: u => u.mcpack === 'recursos' },
];
const mcSeccion = () => MC_SECCIONES.find(s => s.id === (estado.mcSeccion || 'mods'));

// las listas largas de mods se ven de a 6: "Ver 6 más" suma otros 6
const DE_A = 6;
function deASeis(clave, items, fila) {
  const ver = (estado.verMods ||= {})[clave] || DE_A, quedan = items.length - ver;
  return `<ul class="mods">${items.slice(0, ver).map(fila).join('')}</ul>${quedan > 0
    ? `<button class="boton fantasma ver-mas-mods" data-ver-mas-mods="${esc(clave)}">Ver ${Math.min(DE_A, quedan)} más <small>(quedan ${quedan})</small></button>` : ''}`;
}

function bloqueMods(u) {
  const activos = u.items.filter(i => i.activo).length, inactivos = u.items.length - activos;
  const cuenta = u.soloVer ? (u.existe ? `<span class="estado">${u.items.length} elementos</span>` : '')
    : `<span class="estado si">${activos} activos</span>${inactivos ? `<span class="estado">${inactivos} desactivados</span>` : ''}`;
  const rutas = [filaRuta(u.existe ? 'Dónde van' : 'Dónde irían', u.ruta, u.existe ? '' : 'Todavía no existe', { existe: u.existe, crear: u.existe ? null : u.id })];
  if (u.desactivados && !u.soloVer) rutas.push(filaRuta('Desactivados', u.desactivados, 'acá se guardan los que apagás', { existe: true }));
  const lista = u.items.length ? deASeis(u.id, u.items, i => filaMod(u, i)) : (u.existe ? '<p class="vacio-mods">La carpeta está vacía.</p>' : '');
  return `<section class="bloque" data-ubicacion="${u.id}">
    <div class="bloque-cabeza"><h3>${esc(u.nombre)}</h3>${cuenta}
      ${u.existe && u.id !== 'workshop' ? `<button class="boton fantasma" data-respaldar-carpeta="${u.id}" title="Guarda un .zip con todo lo que hay en esta carpeta">${icono('caja')} Respaldar esta carpeta</button>` : ''}
    </div>
    ${u.aviso ? `<div class="alerta roja">${icono('aviso')}<span>${esc(u.aviso)}</span></div>` : ''}
    ${u.nota ? `<p class="nota">${esc(u.nota)}</p>` : ''}
    <div class="rutas">${rutas.join('')}</div>
    ${lista}
    ${!u.soloVer && u.existe ? `<div class="soltar" data-soltar="${u.id}">Soltá acá un archivo para instalarlo${u.filtro ? ` (${u.filtro.join(', ')}, o el .zip, .7z o .rar tal como lo bajaste)` : ' (un .zip, .7z o .rar va en su propia carpeta)'}</div>` : ''}
  </section>`;
}

function filaMod(u, i, extra = {}) {
  const meta = `${peso(i.bytes)}<br>${fechaCorta(i.fecha)}`;
  const interruptor = u.soloVer ? '<span></span>' : `<label class="interruptor" title="${i.protegido ? 'Necesario para que funcionen los demás mods' : i.activo ? 'Desactivar' : 'Activar'}">
      <input type="checkbox" ${i.activo ? 'checked' : ''} ${i.protegido ? 'disabled' : ''} data-mod="${esc(i.nombre)}" data-ubic="${u.id}" aria-label="${esc((i.activo ? 'Desactivar ' : 'Activar ') + i.nombre)}"><span></span></label>`;
  const iconoMod = extra.icono || `<span class="mod-icono">${icono(i.carpeta ? 'carpeta' : 'caja')}</span>`;
  const nombre = extra.nombre || `${esc(i.nombre)}${i.pack ? `<small>${esc(i.pack)}</small>` : ''}${i.sin_origen ? '<small>Lo desactivaste a mano: al activarlo vuelve a esta carpeta.</small>' : ''}${i.protegido ? '<small>Necesario para los demás mods</small>' : ''}${i.vortex ? '<small>De Vortex</small>' : ''}`;
  const tacho = u.soloVer || i.protegido ? '<span></span>' : `<button class="icono-boton mod-tacho" data-mod-papelera="${esc(i.nombre)}" data-ubic="${u.id}" data-activo="${i.activo ? 1 : 0}" title="Mandar a la Papelera" aria-label="Mandar ${esc(i.nombre)} a la Papelera">${icono('papelera')}</button>`;
  return `<li class="mod${i.activo ? '' : ' apagado-mod'}">${iconoMod}<span class="mod-nombre">${nombre}</span><span class="mod-meta">${meta}</span>${interruptor}${tacho}${extra.avisos || ''}</li>`;
}

function panelHistorial() {
  const { juego: j, registro, respaldos_mods: rm } = estado.ficha;
  const filas = registro.map(r => `<li><span>${esc(r.fecha)}</span><span>${esc(r.accion[0].toUpperCase() + r.accion.slice(1))}</span><span>${esc(r.detalle)}</span></li>`).join('');
  const copias = rm.map(r => `
    <li class="respaldo">
      <span><b>${esc(r.archivo.replace(/\.zip$/i, ''))}</b><small>${peso(r.bytes)}</small></span>
      <span></span>
      <span class="acciones"><button class="icono-boton" data-carpeta="${esc(r.ruta)}" data-seleccionar title="Mostrar en la carpeta" aria-label="Mostrar en la carpeta">${icono('carpeta')}</button></span>
    </li>`).join('');
  return `<p class="ayuda">Todo lo que hizo Save Room con ${esc(j.nombre)}: respaldos, restauraciones, mods activados o desactivados y cambios de configuración.</p>
    <section class="bloque">${filas ? `<ul class="registro">${filas}</ul>` : '<p class="vacio-mods">Todavía no se hizo nada con este juego.</p>'}</section>
    ${copias ? `<section class="bloque"><div class="bloque-cabeza"><h3>Copias de mods</h3></div>
      <p class="nota">La copia .zip que se guarda antes de activar o desactivar cada mod. Para volver atrás, descomprimila en su carpeta.</p>
      <ul class="respaldos">${copias}</ul></section>` : ''}`;
}

/* ---------- configuracion del juego: lo que se puede cambiar, en un solo lugar ---------- */
const OPCIONES_TIENDA = [['steam', 'Steam'], ['xbox', 'Microsoft Store o Xbox'], ['epic', 'Epic Games'], ['gog', 'GOG'], ['otra', 'No sé']];

function panelConfig() {
  const { juego: j, capturas: c } = estado.ficha;
  const a = j.ajustes || {};
  const bloques = [];
  const lanzador = j.tienda === 'otra' ? 'su programa' : TIENDAS[j.tienda];
  if (j.instalado) {
    bloques.push(`<section class="bloque">
      <div class="bloque-cabeza"><h3>Cómo se abre</h3></div>
      <p class="nota">${j.abrir_directo
        ? `Jugar abre este archivo directo, sin pasar por ${esc(lanzador)}: así no se actualiza solo y no se rompen los mods.`
        : `Jugar lo abre con ${esc(lanzador)}. Si tiene mods que una actualización rompería, pegá acá el .exe (o el acceso directo) que usás para abrirlo.`}</p>
      <form class="campo" data-form="abrirDirecto">
        <input name="valor" type="text" value="${esc(j.abrir_directo || '')}" placeholder="Por ejemplo C:\\Juegos\\juego.exe" aria-label="Archivo que abre el juego" spellcheck="false" autocomplete="off">
        <button class="boton">Guardar</button>
        ${j.abrir_directo ? `<button type="button" class="boton fantasma" data-config="abrirDirecto" data-valor="">Volver a abrir con ${esc(lanzador)}</button>` : ''}
      </form>
    </section>`);
  } else if (!j.solo_biblioteca) {
    const actual = a.tienda || 'otra';
    bloques.push(`<section class="bloque">
      <div class="bloque-cabeza"><h3>De qué tienda es</h3></div>
      <p class="nota">El botón Instalar abre esta tienda. Si elegís "No sé", te pregunta cada vez.</p>
      <div class="segmentos" role="radiogroup" aria-label="Tienda">${OPCIONES_TIENDA.map(([v, t]) =>
        `<button role="radio" aria-checked="${actual === v}" data-config="tienda" data-valor="${v}">${t}</button>`).join('')}</div>
    </section>`);
  }
  const todas = c?.todas || [];
  if (todas.length || a.fondo || a.portada) {
    const recientes = todas.slice(0, 8);
    bloques.push(`<section class="bloque">
      <div class="bloque-cabeza"><h3>Fondo y portada</h3>
        ${a.fondo ? '<button class="boton fantasma" data-config="fondo" data-valor="">Volver al fondo original</button>' : ''}
        ${a.portada ? '<button class="boton fantasma" data-config="portada" data-valor="">Volver a la portada original</button>' : ''}
      </div>
      <p class="nota">Usá una de tus capturas como fondo (en la ficha y arriba de todo) o como portada en los estantes. ${a.fondo || a.portada ? '' : 'Hoy se usa el arte de Steam.'}</p>
      ${recientes.length ? `<ul class="elegir-capturas">${recientes.map((x, i) => `
        <li style="--k:${i}"><img src="${urlMiniatura(j.id, x.n)}" alt="Captura del ${esc(fechaLarga(x.fecha))}" loading="lazy" decoding="async">
          <span><button class="boton chico" data-config="fondo" data-valor="${esc(x.ruta)}">Fondo</button><button class="boton chico fantasma" data-config="portada" data-valor="${esc(x.ruta)}">Portada</button></span></li>`).join('')}</ul>
      ${todas.length > recientes.length ? `<p class="nota">Las ${recientes.length} más nuevas de ${todas.length}.</p>` : ''}` : ''}
    </section>`);
  }
  if (!j.solo_biblioteca) {
    const propias = new Set((j.partidas_catalogo || []).map(x => x.toLowerCase()));
    bloques.push(`<section class="bloque">
      <div class="bloque-cabeza"><h3>Carpetas de partidas</h3></div>
      <p class="nota">Dónde busca las partidas para mostrarlas, respaldarlas y contar horas. Quitar una de la lista no borra nada.</p>
      <div class="rutas">${j.partidas.map(r => `<div class="ruta"><span class="ruta-tipo">Partidas</span><code>${esc(r)}</code><span class="ruta-acciones">
        <button class="icono-boton" data-carpeta="${esc(r)}" title="Abrir en el Explorador" aria-label="Abrir en el Explorador">${icono('carpeta')}</button>
        ${propias.has(r.toLowerCase()) ? `<button class="boton fantasma chico" data-config="partidaQuitar" data-valor="${esc(r)}">Quitar de la lista</button>` : ''}</span></div>`).join('')
        || '<p class="vacio-mods">Todavía no hay ninguna anotada.</p>'}</div>
      <form class="campo" data-form="partidaAgregar">
        <input name="valor" type="text" placeholder="Pegá la ruta de una carpeta, copiada del Explorador" aria-label="Carpeta de partidas para agregar" spellcheck="false" autocomplete="off" required>
        <button class="boton">${icono('mas')} Agregar</button>
      </form>
    </section>`);
  }
  const dentro = j.instalado && j.instalacion ? j.mods.filter(m => m.existe && m.id !== 'workshop' && !m.soloVer
    && m.ruta.toLowerCase().startsWith(j.instalacion.toLowerCase())) : [];
  const desinstalar = j.instalado ? `<section class="bloque desinstalar">
      <div class="bloque-cabeza"><h3>Desinstalar</h3></div>
      <p class="nota">${j.tienda === 'steam'
        ? 'Abre la ventana de desinstalar de Steam, que te pregunta antes de borrar. Tus partidas y respaldos no se tocan.'
        : 'Abre la lista de aplicaciones de Windows: buscá el juego ahí y desinstalalo. Tus partidas y respaldos no se tocan.'}
        ${dentro.length ? `<b class="ojo">Tus mods de ${esc(dentro.map(m => m.nombre).join(', '))} están dentro de la carpeta del juego. Antes de desinstalar se copian a Respaldos${'\\'}Mods, así se conservan.</b>` : ''}</p>
      <button class="boton chico rojo" data-desinstalar="${j.id}">Desinstalar</button>
    </section>` : '';
  const ocultar = `<section class="bloque ocultar">
      <div class="bloque-cabeza"><h3>${j.oculto ? 'Este juego está oculto' : 'Ocultar este juego'}</h3></div>
      <p class="nota">${j.oculto
        ? 'No aparece en los estantes ni arriba. Volvé a mostrarlo cuando quieras.'
        : 'Lo saca de los estantes, de la portada y del modo histórico. Sirve, por ejemplo, para juegos que jugó otra persona con tu cuenta. No borra ni mueve nada: lo volvés a mostrar desde el estante <i>Ocultos</i>, al final de la página.'}</p>
      <button class="boton fantasma" data-ocultar="${j.oculto ? 0 : 1}">${j.oculto ? 'Volver a mostrar' : 'Ocultar juego'}</button>
    </section>`;
  return `<p class="ayuda">Lo que podés cambiar de ${esc(j.nombre)}. Todo queda anotado en el catálogo: no se mueve ni se borra ningún archivo del juego.</p>
    ${bloques.join('')}
    ${ocultar}
    ${desinstalar}`;
}

async function configurar(campo, valor, boton) {
  const j = estado.ficha.juego;
  await api('/api/configurar', { id: j.id, campo, valor });
  await recargarFicha();
  cargar(false);
  const textos = {
    tienda: 'Listo: Instalar va a abrir esa tienda.', abrirDirecto: valor ? 'Listo: Jugar abre ese archivo directo.' : 'Listo: vuelve a abrirse como antes.',
    fondo: valor ? 'Listo: nuevo fondo.' : 'Volvió el fondo original.', portada: valor ? 'Listo: nueva portada.' : 'Volvió la portada original.',
    partidaAgregar: 'Carpeta agregada.', partidaQuitar: 'Carpeta quitada de la lista. No se borró nada.',
  };
  aviso(textos[campo] || 'Guardado.');
}

// Instalar un juego que no es de Steam: pregunta de que tienda, si no se sabe
function elegirTienda(j) {
  const d = $('#tiendas');
  $('#tiendas-titulo').textContent = `¿Desde dónde instalás ${j.nombre}?`;
  d.returnValue = '';
  d.showModal();
  return new Promise(res => d.addEventListener('close', () => res(d.returnValue ? { donde: d.returnValue, recordar: $('#tiendas-recordar').checked } : null), { once: true }));
}

async function instalarJuego(id, donde) {
  const j = juegoPorId(id);
  let recordar = false;
  if (!donde) {
    const r = await elegirTienda(j);
    if (!r) return;
    ({ donde, recordar } = r);
  }
  await api('/api/instalar', { id, donde, recordar });
  aviso({ steam: 'Abriendo Steam: elegí dónde instalarlo.', xbox: 'Abriendo Microsoft Store.', epic: 'Abriendo la tienda de Epic en el navegador.', gog: 'Abriendo la tienda de GOG en el navegador.' }[donde]);
  if (recordar) { await cargar(false); if (estado.ficha) await recargarFicha(); }
}

/* ---------- estado del juego: un toque lo marca, otro toque al mismo lo saca ---------- */
// arriba, encima de Jugar: solo si elegiste uno (se elige en la pestaña Descripción)
function estadoElegido(j) {
  const e = estadoDe(j.id);
  return e ? `<span class="estado-pildora" data-estado="${e}">${ESTADOS_JUEGO[e]}</span>` : '';
}
// debajo de la musica: de que tienda es y si esta instalado. Solo si se sabe la tienda.
function origenTienda(j) {
  if (!j.tienda || j.tienda === 'otra' || !TIENDAS[j.tienda] || j.agregado_a_mano) return '';
  return `<p class="ficha-tienda">${LOGO_TIENDA[j.tienda] ? `<span class="tapa-tienda solo-logo" data-tienda="${esc(j.tienda)}">${LOGO_TIENDA[j.tienda]}</span>` : ''}
    Obtenido en ${esc(NOMBRE_TIENDA[j.tienda] || TIENDAS[j.tienda])} · <b>${j.instalado ? 'Instalado' : 'Desinstalado'}</b></p>`;
}
// la pestaña Descripcion: lo que dice la tienda, cuanto dura, tu opinion y el estado
function panelDescripcion() {
  const j = estado.ficha.juego, d = descripciones[j.id];
  return `<div class="descripcion">
      <p class="desc-texto" id="desc-texto">${d === undefined ? '' : d.texto ? `${esc(d.texto)} <small>Según ${esc(d.fuente)}</small>` : ''}</p>
      <button type="button" class="boton fantasma desc-dura" data-hltb="${j.id}" data-necesita-red="Sin conexión: HowLongToBeat necesita internet." title="Cuánto dura la historia y el 100 %, en HowLongToBeat">¿Cuánto dura?</button>
    </div>
    <h3 class="desc-titulo">Tu opinión</h3>
    ${panelOpinion()}
    <h3 class="desc-titulo">Estado</h3>
    <div class="estado-juego" role="group" aria-label="Estado del juego" id="estado-juego">${botonesEstado(j)}</div>`;
}
const descripciones = {};
async function cargarDescripcion(j) {
  if (descripciones[j.id] !== undefined) return;
  try { descripciones[j.id] = await api('/api/descripcion?id=' + encodeURIComponent(j.id)); } catch { return; }
  const el = $('#desc-texto');
  if (el && estado.ficha?.juego.id === j.id && descripciones[j.id].texto) el.innerHTML = `${esc(descripciones[j.id].texto)} <small>Según ${esc(descripciones[j.id].fuente)}</small>`;
}

function botonesEstado(j) {
  const actual = estadoDe(j.id);
  return Object.entries(ESTADOS_JUEGO).map(([k, t]) =>
    `<button type="button" class="chip" data-estado-juego="${k}" data-id="${j.id}" aria-pressed="${actual === k}">${t}</button>`).join('');
}
async function marcarEstado(b) {
  const id = b.dataset.id, nuevo = b.getAttribute('aria-pressed') === 'true' ? '' : b.dataset.estadoJuego;
  const r = await api('/api/estado-juego', { id, estado: nuevo });
  estado.estados ||= {};
  if (r.estado) estado.estados[id] = r.estado; else delete estado.estados[id];
  const g = $('#estado-juego'); if (g) g.innerHTML = botonesEstado(juegoPorId(id));
  const e = $('#estado-elegido'); if (e) e.innerHTML = estadoElegido(juegoPorId(id));
  pintar(false);
  if (nuevo === 'pendiente') aviso('Anotado en «Para jugar».');
}

/* ---------- jugar o instalar ---------- */
function botonJugar(j) {
  const act = j.instalado && j.actualizar ? `<button class="boton fantasma" data-steam-descargas data-necesita-red="Sin conexión: Steam actualiza cuando vuelva internet." title="${esc(TEXTO_ACTUALIZAR[j.actualizar])}">${icono('bajar')} ${j.actualizar === 'bajando' ? 'Actualizando…' : 'Actualizar en Steam'}</button>` : '';
  if (j.instalado) return act + `<button class="boton grande" data-jugar="${j.id}"${j.solo_en_linea ? ` data-necesita-red="Sin conexión: ${esc(j.nombre)} solo se juega en línea."` : ''}${j.abrir_directo && j.tienda === 'steam'
    ? ' title="Se abre directo, sin pasar por Steam, para que no lo actualice y no se rompan los mods. Las horas se leen de tus partidas."' : ''}>${textoJugar(j)}</button>`;
  const t = j.solo_steam || (j.steam && j.tienda === 'steam') ? 'steam' : (j.tienda !== 'otra' ? j.tienda : '');
  const ayuda = t === 'steam' ? 'Abre la ventana de instalar de Steam' : t === 'epic' && j.epic ? 'Abre la ventana de instalar del launcher de Epic' : t ? `Abre ${{ xbox: 'Microsoft Store', epic: 'la tienda de Epic', gog: 'la tienda de GOG' }[t]} para instalarlo` : 'Te pregunta desde qué tienda instalarlo';
  return `<button class="boton grande azul" data-instalar="${j.id}"${t ? ` data-donde="${t}"` : ''} data-necesita-red="Sin conexión: para instalar hace falta internet." title="${ayuda}">${icono('bajar')} Instalar</button>`;
}

async function ocultarJuego(ocultar) {
  const j = estado.ficha.juego;
  await api('/api/ocultar', { id: j.id, ocultar: !!ocultar });
  if (ocultar) cerrarFicha(); else { j.oculto = false; pintarFicha(false); }
  await cargar(false);
  aviso(ocultar ? `Ocultaste ${j.nombre}.` : `${j.nombre} vuelve a aparecer.`, ocultar ? {
    accion: { texto: 'Deshacer', fn: async () => { await api('/api/ocultar', { id: j.id, ocultar: false }); await cargar(false); } },
  } : {});
}

/* ---------- capturas ---------- */
const urlCaptura = (id, n) => `/captura?id=${encodeURIComponent(id)}&n=${n}&t=${encodeURIComponent(TOKEN)}`;
const urlVideo = (id, n) => urlCaptura(id, n) + '&video=1';
const urlMiniatura = (id, n) => urlCaptura(id, n) + '&chica=1';   // jpg chico, para grillas y collage

// Cada vez que abris la ficha salen otras: unas al azar de todas las que sacaste (se ordenan por fecha).
function elegirCapturas() {
  const c = estado.ficha.capturas;
  const elegidas = mezclar([...c.todas]).slice(0, c.muestra || 5).sort((a, b) => b.fecha - a.fecha);
  const grande = elegidas.splice(Math.floor(Math.random() * elegidas.length), 1);   // la grande puede ser cualquiera
  c.elegidas = grande.concat(elegidas);
}

function panelCapturas() {
  const { juego: j, capturas: c } = estado.ficha;
  if (!c.elegidas) elegirCapturas();
  const vids = c.lista_videos || [];
  const videos = vids.length ? `<section class="bloque videos-bloque">
      <div class="bloque-cabeza"><h3>Videos</h3><span class="estado">${vids.length}</span></div>
      <div class="videos">${vids.slice(0, 6).map((x, i) => `
        <button type="button" class="video" data-video="${i}" style="--k:${i}" aria-label="Ver el video del ${esc(fechaLarga(x.fecha))}">
          <video src="${urlVideo(j.id, x.n)}#t=0.5" preload="metadata" muted playsinline></video>
          <span class="video-play">${icono('jugar')}</span>
          <span class="captura-fecha">${esc(fechaCorta(x.fecha))}, ${peso(x.bytes)}</span>
        </button>`).join('')}</div>
      ${vids.length > 6 ? `<p class="nota">Los 6 más nuevos de ${vids.length}. Los demás están en la carpeta.</p>` : ''}
    </section>` : '';
  if (!c.total) return `<p class="ayuda">Tocá un video para verlo. Otro toque o Esc lo cierra.</p>${videos}
    ${c.carpeta ? `<div class="capturas-pie"><span></span><button class="boton fantasma" data-carpeta="${esc(c.carpeta)}">${icono('carpeta')} Abrir la carpeta</button></div>` : ''}`;
  const fotos = c.elegidas.map((x, i) => `
    <button type="button" class="captura${i === 0 ? ' principal' : ''}" data-captura="${i}" style="--k:${i}" aria-label="Ver en grande la captura del ${esc(fechaLarga(x.fecha))}">
      <img src="${urlMiniatura(j.id, x.n)}" alt="" decoding="async">
      <span class="captura-fecha">${esc(fechaCorta(x.fecha))}</span>
    </button>`).join('');
  const muestra = c.elegidas.length, resto = c.total - muestra;
  const cuenta = resto > 0 ? `${muestra} al azar de ${c.total}` : (c.total === 1 ? 'Es la única captura' : `Son todas: ${c.total}`);
  return `<p class="ayuda">Tocá una para verla en grande. Con la rueda o pellizcando el touchpad hacés zoom; otro toque la cierra.</p>
    <div class="capturas n${muestra}">${fotos}</div>
    <div class="capturas-pie">
      <span>${cuenta}.</span>
      ${resto > 0 ? `<button class="boton fantasma" data-mezclar-capturas>${icono('mezclar')} Mostrar otras</button>` : ''}
      ${c.carpeta ? `<button class="boton fantasma" data-carpeta="${esc(c.carpeta)}">${icono('carpeta')} ${resto > 0 ? `Ver las ${c.total} en la carpeta` : 'Abrir la carpeta'}</button>` : ''}
    </div>
    ${videos}`;
}

const visor = { lista: [], i: 0, z: 1, x: 0, y: 0, arrastre: null, id: null };
// la barra y las flechas se esconden si no moves el mouse por un rato, y vuelven al moverlo
let quietoVisor = 0;
function despertarVisor() {
  const v = $('#visor');
  v.classList.remove('quieto');
  clearTimeout(quietoVisor);
  quietoVisor = setTimeout(() => { if (!v.matches(':has(.visor-barra:hover, .visor-paso:hover)')) v.classList.add('quieto'); }, 2200);
}
$('#visor').addEventListener('pointermove', despertarVisor);
$('#visor').addEventListener('keydown', despertarVisor);

function abrirVisor(i, videos = false) {
  abrirVisorDe(estado.ficha.juego.id, videos ? estado.ficha.capturas.lista_videos.map(x => ({ ...x, video: true })) : estado.ficha.capturas.elegidas, i);
}
// lista: [{ n, fecha, video? }] de las capturas del juego id
function abrirVisorDe(id, lista, i) {
  visor.id = id; visor.lista = lista;
  mostrarCaptura(i);
  $('#visor').showModal();
}
function mostrarCaptura(i) {
  const n = visor.lista.length;
  visor.i = (i + n) % n;
  const x = visor.lista[visor.i];
  const vid = $('#visor-video'), img = $('#visor-img');
  vid.pause();
  img.hidden = !!x.video; vid.hidden = !x.video;
  $('#visor-zoom').hidden = !!x.video;
  if (x.video) { vid.src = x.src || urlVideo(visor.id, x.n); vid.play().catch(() => {}); img.removeAttribute('src'); }
  else { img.src = x.src || urlCaptura(visor.id, x.n); vid.removeAttribute('src'); vid.load(); }
  $('#visor-pie').innerHTML = `${x.nombre ? `<b class="visor-juego">${esc(x.nombre)}</b>` : ''}<span class="visor-fecha">${esc(fechaLarga(x.fecha))}</span>${n > 1 ? `<span class="visor-cuenta">${visor.i + 1} de ${n}</span>` : ''}`;
  despertarVisor();
  $$('.visor-paso').forEach(b => { b.hidden = n < 2; });
  zoomVisor(1);
}
function zoomVisor(z, punto) {
  const nuevo = Math.min(8, Math.max(1, z));
  if (punto && nuevo !== visor.z) {   // el punto que esta bajo el mouse se queda quieto
    const r = $('#visor-lienzo').getBoundingClientRect();
    const cx = punto.clientX - r.left - r.width / 2, cy = punto.clientY - r.top - r.height / 2;
    const k = nuevo / visor.z;
    visor.x = cx - (cx - visor.x) * k; visor.y = cy - (cy - visor.y) * k;
  }
  visor.z = nuevo;
  if (nuevo === 1) visor.x = visor.y = 0;
  $('#visor-img').style.transform = `translate(${visor.x}px, ${visor.y}px) scale(${visor.z})`;
  $('#visor-zoom').textContent = visor.z === 1 ? 'Ajustada a la pantalla' : `Zoom ${nf1.format(visor.z)}×`;
  $('#visor-lienzo').classList.toggle('con-zoom', visor.z > 1);
}
const lienzo = $('#visor-lienzo');
const moverImg = () => { $('#visor-img').style.transform = `translate(${visor.x}px, ${visor.y}px) scale(${visor.z})`; };
let rueda = 0;
lienzo.addEventListener('wheel', ev => {
  ev.preventDefault();   // tambien frena el zoom de toda la pagina cuando pellizcas
  if (visor.lista[visor.i]?.video) return;   // los videos no tienen zoom
  lienzo.classList.add('arrastrando');   // sin transicion: sigue al dedo
  clearTimeout(rueda); rueda = setTimeout(() => lienzo.classList.remove('arrastrando'), 160);
  const touchpad = !ev.ctrlKey && (ev.deltaX !== 0 || (Math.abs(ev.deltaY) < 40 && !Number.isInteger(ev.deltaY)));
  if (touchpad && visor.z > 1) {   // dos dedos con zoom puesto: mueve la imagen
    visor.x -= ev.deltaX; visor.y -= ev.deltaY; return moverImg();
  }
  const dy = Math.max(-120, Math.min(120, ev.deltaY * (ev.deltaMode === 1 ? 33 : 1)));
  zoomVisor(visor.z * Math.exp(-dy * (ev.ctrlKey ? 0.012 : 0.0022)), ev);   // pellizco: pasos chicos y seguidos
}, { passive: false });
let toque = 0;
lienzo.addEventListener('dblclick', ev => { clearTimeout(toque); if (!visor.lista[visor.i]?.video) zoomVisor(visor.z > 1 ? 1 : 2.5, ev); });
lienzo.addEventListener('pointerdown', ev => {
  visor.arrastre = { px: ev.clientX, py: ev.clientY, x: visor.x, y: visor.y, movio: false };
  if (visor.z === 1) return;
  lienzo.setPointerCapture(ev.pointerId); lienzo.classList.add('arrastrando');
});
lienzo.addEventListener('pointermove', ev => {
  const a = visor.arrastre; if (!a || visor.z === 1) return;
  if (Math.hypot(ev.clientX - a.px, ev.clientY - a.py) > 4) a.movio = true;
  visor.x = a.x + ev.clientX - a.px; visor.y = a.y + ev.clientY - a.py;
  moverImg();
});
const soltar = () => { lienzo.classList.remove('arrastrando'); };
lienzo.addEventListener('pointerup', soltar);
lienzo.addEventListener('pointercancel', () => { visor.arrastre = null; soltar(); });
// un toque (sin arrastrar) cierra, sobre la imagen o al costado; se espera un poquito por si es doble clic
lienzo.addEventListener('click', ev => {
  const movio = visor.arrastre?.movio; visor.arrastre = null;
  if (movio || ev.target.tagName === 'VIDEO') return;   // en el video, el toque es para sus botones
  clearTimeout(toque); toque = setTimeout(() => $('#visor').close(), 230);
});

/* ---------- opinion ---------- */
function pintarOpinionCabeza() {
  const el = $('#opinion-cabeza');
  if (!el) return;
  const op = opinionDe(estado.ficha.juego.id);
  const corta = op && esCorta(op.texto);
  el.innerHTML = op ? `${op.estrellas ? estrellas(op.estrellas, { clase: 'animar' }) : ''}${corta ? `<q>${textoOpinion(op.texto)}</q>` : ''}` : '';
  el.hidden = !op || (!op.estrellas && !corta);
}

function panelOpinion() {
  const j = estado.ficha.juego, op = opinionDe(j.id);
  if (estado.editando) {
    const b = estado.borrador;
    return `<div class="opinion editando">
      ${estrellas(b.estrellas, { editable: true, clase: 'grandes' })}
      <textarea id="opinion-texto" class="opinion-texto" rows="5" maxlength="5000" placeholder="¿Qué te pareció ${esc(j.nombre)}?">${esc(b.texto)}</textarea>
      <div class="opinion-pie">
        <span class="opinion-cuenta" id="opinion-cuenta"></span>
        <span class="opinion-teclas">Ctrl+Enter guarda, Esc cancela</span>
        <button class="boton fantasma" data-cancelar-opinion>Cancelar</button>
        <button class="boton" data-guardar-opinion>Guardar</button>
      </div>
    </div>`;
  }
  const accion = op ? 'Cambiar tu opinión' : 'Escribir tu opinión';
  return `<div class="opinion">
    ${op?.estrellas ? estrellas(op.estrellas, { clase: 'animar grandes' }) : ''}
    ${op?.texto ? `<blockquote class="opinion-texto">${textoOpinion(op.texto)}</blockquote>` : `<p class="opinion-texto vacia">Todavía no escribiste qué te pareció.</p>`}
    <div class="opinion-pie">
      <button class="icono-boton lapiz" data-editar-opinion title="${accion}" aria-label="${accion}">${icono('lapiz')}</button>
      ${op?.fecha ? `<span class="opinion-fecha">Escrita el ${esc(fechaCorta(op.fecha))}</span>` : ''}
    </div>
  </div>`;
}

function contarOpinion() {
  const t = $('#opinion-texto').value.trim(), max = estado.ajustes.opinionCorta;
  $('#opinion-cuenta').textContent = !t.length ? '' : t.length <= max
    ? `${t.length} de ${max}: corta, se ve también arriba en la ficha`
    : `${t.length} caracteres: pasa de ${max}, se ve solo en esta pestaña`;
}
function prepararEditor() {
  const ta = $('#opinion-texto');
  ta.addEventListener('input', () => { estado.borrador.texto = ta.value; contarOpinion(); });
  contarOpinion();
  ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
}
function editarOpinion() {
  const op = opinionDe(estado.ficha.juego.id);
  estado.editando = true;
  estado.borrador = { texto: op?.texto || '', estrellas: op?.estrellas || 0 };
  pintarFicha(false);
}
function cancelarOpinion() {
  estado.editando = false; estado.borrador = null;
  pintarFicha(false);
  $('[data-editar-opinion]')?.focus();
}
async function guardarOpinion(boton) {
  const j = estado.ficha.juego, b = estado.borrador;
  await ocupado(boton, async () => {
    const r = await api('/api/opinion', { id: j.id, texto: b.texto, estrellas: b.estrellas });
    if (r.opinion) estado.opiniones[j.id] = r.opinion; else delete estado.opiniones[j.id];
    estado.editando = false; estado.borrador = null;
    pintarFicha(false);
    pintar(false);
    aviso(r.opinion ? 'Opinión guardada.' : 'Opinión borrada.');
    $('[data-editar-opinion]')?.focus();
  });
}
function elegirEstrella(n) {
  const b = estado.borrador;
  b.estrellas = b.estrellas === n ? 0 : n;   // tocar la misma estrella la saca
  const viejo = $('.opinion.editando .estrellas');
  viejo.outerHTML = estrellas(b.estrellas, { editable: true, clase: 'grandes' });
  const nueva = $(`.opinion.editando [data-estrella="${n}"]`);
  nueva?.classList.add('pop'); nueva?.focus();
}

/* ---------- Minecraft ---------- */
async function cargarMinecraft() {
  try {
    const d = await api('/api/minecraft' + (estado.mcVersion ? '?version=' + encodeURIComponent(estado.mcVersion) : ''));
    estado.mc = d;
    estado.mcVersion = d.version;
    pintarMinecraft(); pintarModrinth();
  } catch (e) { fallo(e); }
}

function pintarMinecraft() {
  const d = estado.mc, el = $('#mc-bloque');
  if (!el || !d?.hay) return;
  const u = estado.ficha.mods.find(m => m.minecraft);
  // solo las de tus perfiles del launcher (las que tenes para jugar), no todas las bajadas
  const versionesMc = d.versiones.some(v => v.mc === d.version) ? d.versiones : [{ mc: d.version, cargador: null, tipo: '' }, ...d.versiones];
  const opciones = versionesMc.map(v => `<option value="${esc(v.mc)}" ${v.mc === d.version ? 'selected' : ''}>Minecraft ${esc(v.mc)}${v.cargador ? ' con ' + v.cargador : ''}${v.tipo === 'snapshot' ? ' (snapshot)' : ''}</option>`).join('');
  const r = d.resumen;
  // los que no sirven en la version elegida no se muestran, salvo que los pidas con el boton
  const noSirven = d.items.filter(i => i.estado === 'no');
  const base = estado.mcVerNoSirven ? d.items : d.items.filter(i => i.estado !== 'no');
  const conProblema = i => i.activo && (i.estado === 'no' || i.estado === 'dudoso' || i.duplicado);
  const filtros = [['todos', 'Todos', base.length], ['activos', 'Activos', base.filter(i => i.activo).length],
    ['problemas', 'Con problemas', base.filter(conProblema).length], ['desactivados', 'Desactivados', base.filter(i => !i.activo).length]];
  const visibles = base.filter(i => ({ todos: true, activos: i.activo, desactivados: !i.activo, problemas: conProblema(i) }[estado.mcFiltro]));
  const botonNoSirven = noSirven.length ? `<button class="chip chip-ver" data-mc-no-sirven aria-pressed="${!!estado.mcVerNoSirven}">${estado.mcVerNoSirven
    ? `Esconder los que no sirven en ${esc(d.version)}` : `Mostrar los ${noSirven.length} que no sirven en ${esc(d.version)}`}</button>` : '';
  const ESTADO = { si: 'Sirve', no: 'No sirve', dudoso: 'Dudoso' };
  const filas = deASeis(u.id, visibles, i => {
    const m = i.mc || {};
    const ico = m.icono ? `<span class="mod-icono"><img src="/mc-icono?archivo=${encodeURIComponent(i.nombre)}&activo=${i.activo ? 1 : 0}" alt="" loading="lazy"></span>` : `<span class="mod-icono">${icono('caja')}</span>`;
    const nombre = `${esc(m.nombre || i.nombre)}${m.version ? ` <span class="estado">${esc(m.version)}</span>` : ''}<small>${esc(i.nombre)}</small>`;
    const avisos = [];
    if (i.estado) avisos.push(`<span class="estado ${i.estado}" title="${esc(i.motivo)}">${ESTADO[i.estado]} en ${esc(d.version)}</span>`);
    else avisos.push(`<span class="estado" title="${esc(i.motivo)}">Sin dato de versión</span>`);
    if (m.cargador && m.cargador !== 'Fabric') avisos.push(`<span class="estado dudoso">Es para ${esc(m.cargador)}</span>`);
    if (i.duplicado) avisos.push(`<span class="estado no">Repetido con ${esc(i.duplicado.join(', '))}</span>`);
    if (m.error) avisos.push(`<span class="estado no">${esc(m.error)}</span>`);
    return filaMod(u, i, { icono: ico, nombre, avisos: `<span class="mod-avisos">${avisos.join('')}</span>` });
  });
  el.dataset.ubicacion = u.id;
  el.innerHTML = `
    <div class="bloque-cabeza"><h3>Mods de Minecraft</h3>
      <button class="boton fantasma" data-respaldar-carpeta="${u.id}" title="Guarda un .zip con todos los mods activos">${icono('caja')} Respaldar esta carpeta</button></div>
    <div class="mc-tablero">
      <div class="mc-version"><label for="mc-version">Revisar si sirven para</label><select id="mc-version">${opciones}</select></div>
      <div class="mc-cuentas">
        <div class="dato"><b>${r.activos}</b><span>activos</span></div>
        <div class="dato ${r.no ? 'malo' : ''}"><b>${r.no}</b><span>no sirven</span></div>
        <div class="dato ${r.duplicados ? 'ojo' : ''}"><b>${r.duplicados}</b><span>repetidos</span></div>
      </div>
    </div>
    <ul class="mc-perfiles">${d.perfiles.slice(0, 4).map(p => `<li><b>${esc(p.nombre)}</b><span>${esc(p.mc)}${p.cargador ? ' con ' + p.cargador : ''}, ${esc(haceCuanto(p.usado))}</span></li>`).join('')}</ul>
    <div class="mc-conjuntos">
      <h4>Conjuntos de mods</h4>
      ${Object.entries(d.conjuntos || {}).sort((a, b) => b[1].fecha - a[1].fecha).map(([n, c]) => `<span class="conjunto"><button class="chip" data-conjunto-usar="${esc(n)}" title="Deja activos solo estos ${c.mods.length} mods (con respaldo antes)">${esc(n)}<small>${c.mods.length}</small></button><button class="icono-boton" data-conjunto-borrar="${esc(n)}" title="Olvidar este conjunto (no borra mods)" aria-label="Olvidar ${esc(n)}">${icono('cerrar')}</button></span>`).join('') || '<span class="tenue">Todavía no guardaste ninguno.</span>'}
      <form class="conjunto-nuevo" data-conjunto-form><input name="nombre" placeholder="Nombre" value="Minecraft ${esc(d.version)}" maxlength="60" aria-label="Nombre del conjunto"><button class="boton fantasma">Guardar los ${r.activos} activos</button></form>
    </div>
    <p class="nota">${esc(u.nota)}</p>
    <div class="rutas">${filaRuta('Dónde van', u.ruta)}${filaRuta('Desactivados', u.desactivados, 'corregir_mods')}</div>
    <div class="bloque-cabeza"><div class="chips" role="group" aria-label="Filtrar mods">${filtros.map(([id, t, n]) => `<button class="chip" data-mcfiltro="${id}" aria-pressed="${estado.mcFiltro === id}">${t}<small>${n}</small></button>`).join('')}</div>${botonNoSirven}</div>
    ${visibles.length ? filas : `<p class="vacio-mods">${noSirven.length && !estado.mcVerNoSirven ? `Ninguno de este grupo sirve en ${esc(d.version)}.` : 'No hay mods en este grupo.'}</p>`}
    <div class="soltar" data-soltar="${u.id}">Soltá acá un .jar para instalarlo</div>
`;
}

/* ---------- Modrinth: buscar e instalar sin salir de la app ----------
   Un bloque desplegable debajo de la seccion elegida (mods, shaders o paquetes de recursos). Muestra solo lo que
   no tenes, de a 6, con el orden y las categorias de la pagina de Modrinth. */
const MR_ORDENES = [['downloads', 'Más bajados'], ['follows', 'Mejor valorados'], ['relevance', 'Más relevantes'], ['newest', 'Más nuevos'], ['updated', 'Actualizados hace poco']];
const MR_GRUPOS = { categories: 'Categoría', features: 'Características', resolutions: 'Resolución', 'performance impact': 'Exigencia' };
const MR_NOMBRES = { adventure: 'Aventura', cursed: 'Raros', decoration: 'Decoración', economy: 'Economía', equipment: 'Equipamiento', food: 'Comida',
  'game-mechanics': 'Mecánicas de juego', library: 'Bibliotecas', magic: 'Magia', management: 'Gestión', minigame: 'Minijuegos', mobs: 'Criaturas',
  optimization: 'Optimización', social: 'Social', storage: 'Almacenamiento', technology: 'Tecnología', transportation: 'Transporte', utility: 'Utilidades',
  worldgen: 'Generación del mundo', atmosphere: 'Atmósfera', bloom: 'Resplandor', cartoon: 'Caricatura', 'colored-lighting': 'Luces de colores',
  fantasy: 'Fantasía', foliage: 'Vegetación', high: 'Exigente', low: 'Liviano', medium: 'Medio', 'path-tracing': 'Path tracing', pbr: 'PBR',
  potato: 'Para PC muy justa', realistic: 'Realista', reflections: 'Reflejos', screenshot: 'Para capturas', 'semi-realistic': 'Semirrealista',
  shadows: 'Sombras', 'vanilla-like': 'Parecido al original', audio: 'Sonido', blocks: 'Bloques', combat: 'Combate', 'core-shaders': 'Core shaders',
  entities: 'Entidades', environment: 'Entorno', fonts: 'Letras', gui: 'Interfaz', items: 'Objetos', locale: 'Idioma', modded: 'Para mods',
  models: 'Modelos', simplistic: 'Simple', themed: 'Temático', tweaks: 'Retoques' };
const MR_PAGINA = { mod: 'mods', shader: 'shaders', resourcepack: 'resourcepacks' };
const mrCats = {};
let mrT = 0;
const mr = { pedido: 0, items: [], desde: 0, total: 0, ver: DE_A };
const sinSignos = t => (t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const milesMr = n => n >= 1e6 ? (n / 1e6).toLocaleString('es', { maximumFractionDigits: 1 }) + ' M' : n >= 1000 ? Math.round(n / 1000).toLocaleString('es') + ' mil' : String(n);

function pintarModrinth() {
  const el = $('#modrinth'); if (!el || !estado.mc) return;
  const s = mcSeccion(), v = estado.mc.version, abierto = !!estado.mrAbierto;
  const que = { mod: 'Mods con Fabric', shader: 'Shaders', resourcepack: 'Paquetes de recursos' }[s.tipo];
  el.innerHTML = `<button type="button" class="modrinth-cabeza" data-mr-abrir aria-expanded="${abierto}">
      <span class="mr-logo">${icono('bajar')}</span>
      <span class="mr-titulo"><b>Bajar más de Modrinth</b><small>${que} para Minecraft ${esc(v)}, sin los que ya tenés</small></span>
      <span class="mr-flecha">${icono('flecha')}</span></button>
    <div class="modrinth-cuerpo"${abierto ? '' : ' hidden'}>
      <div class="modrinth-barra">
        <input id="modrinth-q" type="search" placeholder="Buscar por nombre…" value="${esc(estado.mrQ || '')}" autocomplete="off" aria-label="Buscar en Modrinth">
        <select id="modrinth-orden" aria-label="Ordenar">${MR_ORDENES.map(([o, t]) => `<option value="${o}" ${(estado.mrOrden || 'downloads') === o ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <select id="modrinth-cat" aria-label="Categoría"><option value="">Todas las categorías</option></select>
        <button type="button" class="boton fantasma" data-mr-tienda title="Abre Modrinth en tu navegador, con esta versión elegida, y copia la ruta de la carpeta para pegarla al guardar">${icono('copiar')} Abrir en Modrinth</button>
      </div>
      <ul class="modrinth-lista" id="modrinth-lista"></ul>
      <div class="modrinth-pie" id="modrinth-pie"></div>
      <p class="nota">Se baja directo a su carpeta. Lo de CurseForge: <button type="button" class="enlace" data-mr-curseforge data-necesita-red>buscalo en el navegador</button> y arrastralo a la zona de soltar.</p>
    </div>`;
  if (abierto) { llenarCategorias(s.tipo); buscarModrinth(true); }
}

async function llenarCategorias(tipo) {
  try {
    mrCats[tipo] ||= (await api('/api/modrinth/categorias?tipo=' + tipo)).categorias;
    const sel = $('#modrinth-cat'); if (!sel || mcSeccion().tipo !== tipo) return;
    const grupos = {};
    mrCats[tipo].forEach(c => (grupos[c.grupo] ||= []).push(c));
    sel.innerHTML = '<option value="">Todas las categorías</option>' + Object.entries(grupos).map(([g, cs]) => `<optgroup label="${esc(MR_GRUPOS[g] || g)}">${cs
      .map(c => ({ ...c, t: MR_NOMBRES[c.nombre] || c.nombre })).sort((a, b) => a.t.localeCompare(b.t, 'es', { numeric: true }))
      .map(c => `<option value="${esc(c.nombre)}" ${estado.mrCat === c.nombre ? 'selected' : ''}>${esc(c.t)}</option>`).join('')}</optgroup>`).join('');
  } catch { }
}

// lo que ya esta en la carpeta de esa seccion (activo o desactivado)
function loTengo(x) {
  const s = mcSeccion(), slug = sinSignos(x.slug), tit = sinSignos(x.titulo);
  if (s.tipo === 'mod' && estado.mc.items.some(i => sinSignos(i.mc?.id) === slug)) return true;
  const u = estado.ficha?.mods.find(s.es);
  return !!u && u.items.some(i => { const n = sinSignos(i.nombre); return (slug.length > 3 && n.includes(slug)) || (tit.length > 3 && n.includes(tit)); });
}

async function buscarModrinth(reiniciar = true) {
  const ul = $('#modrinth-lista'); if (!ul || !estado.mc) return;
  const tipo = mcSeccion().tipo, n = ++mr.pedido;
  if (reiniciar) { Object.assign(mr, { items: [], desde: 0, total: Infinity, ver: DE_A }); ul.innerHTML = `<li class="cargando">${icono('recargar').replace('<svg', '<svg class="girar"')}</li>`; $('#modrinth-pie').innerHTML = ''; }
  try {
    // se piden paginas hasta juntar los que se van a mostrar (los que ya tenes no cuentan)
    while (mr.items.length < mr.ver + 1 && mr.desde < mr.total) {
      const r = await api(`/api/modrinth?q=${encodeURIComponent(estado.mrQ || '')}&tipo=${tipo}&version=${encodeURIComponent(estado.mc.version || '')}&orden=${estado.mrOrden || 'downloads'}&categoria=${encodeURIComponent(estado.mrCat || '')}&desde=${mr.desde}`);
      if (n !== mr.pedido) return;
      mr.total = r.resultados.length ? r.total : mr.desde;
      mr.desde += r.resultados.length;
      mr.items.push(...r.resultados.filter(x => !loTengo(x) && !mr.items.some(y => y.id === x.id)));
    }
    pintarListaModrinth();
  } catch (e) { if (n === mr.pedido) ul.innerHTML = `<li class="vacio-mods">No pude llegar a Modrinth: ${esc(e.message)}</li>`; }
}

function pintarListaModrinth() {
  const ul = $('#modrinth-lista'); if (!ul) return;
  const vis = mr.items.slice(0, mr.ver);
  ul.innerHTML = vis.length ? vis.map(x => `<li class="mr-tarjeta">
      <span class="mod-icono">${x.icono ? `<img src="${esc(x.icono)}" alt="" loading="lazy">` : icono('caja')}</span>
      <span class="mr-info"><b>${esc(x.titulo)}</b>${x.autor ? `<small>de ${esc(x.autor)}</small>` : ''}<span class="mr-desc">${esc(x.desc)}</span>
        <span class="mr-datos"><span title="Bajadas">${icono('bajar')} ${milesMr(x.descargas)}</span><span title="Lo siguen">${icono('estrella')} ${milesMr(x.seguidores || 0)}</span></span></span>
      <button class="boton fantasma" data-modrinth="${esc(x.id)}" data-titulo="${esc(x.titulo)}">${icono('bajar')} Instalar</button>
    </li>`).join('') : '<li class="vacio-mods">No hay nada nuevo para esta versión con ese filtro.</li>';
  const hayMas = mr.items.length > mr.ver || mr.desde < mr.total;
  $('#modrinth-pie').innerHTML = hayMas ? `<button class="boton fantasma ver-mas-mods" data-mr-mas>Ver ${DE_A} más</button>` : '';
}

function abrirModrinthWeb() {
  const s = mcSeccion(), u = estado.ficha?.mods.find(s.es), v = estado.mc?.version;
  const p = new URLSearchParams();
  if (v) p.set('v', v);
  if (s.tipo === 'mod') p.set('g', 'categories:fabric');
  if (estado.mrQ) p.set('q', estado.mrQ);
  if (u?.ruta) navigator.clipboard.writeText(u.ruta).catch(() => { });
  api('/api/modrinth/abrir', { url: `https://modrinth.com/${MR_PAGINA[s.tipo]}?${p}` })
    .then(() => aviso(u?.ruta ? 'Abrí Modrinth en el navegador y copié la carpeta: al bajar, pegala en "Guardar como".' : 'Abrí Modrinth en el navegador.', { ms: 6000 }))
    .catch(fallo);
}

document.addEventListener('input', ev => {
  if (ev.target.id !== 'modrinth-q') return;
  estado.mrQ = ev.target.value; clearTimeout(mrT); mrT = setTimeout(buscarModrinth, 350);
});

document.addEventListener('submit', async ev => {
  if (!ev.target.matches('[data-conjunto-form]')) return;
  ev.preventDefault();
  try {
    await api('/api/mc/conjunto', { accion: 'guardar', nombre: ev.target.nombre.value });
    aviso('Conjunto guardado.'); await cargarMinecraft();
  } catch (e) { fallo(e); }
});

// la ficha abre con su fondo ya cargado: se pide al pasar el mouse por la tapa (una vez por juego)
const precargados = new Set();
document.addEventListener('pointerover', ev => {
  const b = ev.target.closest?.('[data-ficha]'); if (!b || precargados.has(b.dataset.ficha)) return;
  const j = estado.juegos.find(x => x.id === b.dataset.ficha); precargados.add(b.dataset.ficha);
  if (j?.arte?.fondo) new Image().src = urlArte(j, 'fondo');
  if (j?.arte?.logo) new Image().src = urlArte(j, 'logo');
}, { passive: true });

// Los links a Steam (steam://...) se abren por un recuadro invisible y no por la pagina: abrirlos desde la pagina hace
// creer al reproductor de Spotify que la ventana se cierra, y se desconecta (de ahi el "Device not found").
document.addEventListener('click', ev => {
  const a = ev.target.closest?.('a[href^="steam:"]'); if (!a) return;
  ev.preventDefault();
  const f = document.createElement('iframe'); f.hidden = true; f.src = a.href; document.body.append(f);
  setTimeout(() => f.remove(), 3000);
}, true);

/* ---------- Nexus Mods: la tienda de cualquier juego (22/12) ----------
   Debajo de los mods de la ficha (todos los juegos menos Minecraft, que tiene Modrinth). La API publica de Nexus
   deja buscar sin cuenta; bajar pide tu cuenta, asi que "Ver en Nexus" abre la pagina del mod y despues se arrastra
   a la zona de soltar. Arriba, el motor detectado y las herramientas para modearlo. */
const NX_ORDENES = [['votos', 'Más votados'], ['bajadas', 'Más bajados'], ['actualizados', 'Actualizados hace poco'], ['nuevos', 'Más nuevos']];
const nx = { juego: null, info: null, pedido: 0, items: [], desde: 0, total: 0, abierto: false, q: '', orden: 'votos' };
let nxT = 0;

async function pintarNexusTienda(j) {
  const el = $('#nexus-tienda'); if (!el) return;
  if (nx.juego !== j.id) Object.assign(nx, { juego: j.id, info: null, items: [], desde: 0, total: 0, abierto: false, q: '' });
  const d = nx.info?.dominio, m = nx.info?.motor;
  const sub = !nx.info ? 'Buscando el juego en Nexus…' : d ? `${d.mods ? milesMr(d.mods) + ' mods de ' : 'Mods de '}${esc(d.nombre)}, los más votados primero` : 'Este juego no está en Nexus Mods';
  el.innerHTML = `<button type="button" class="modrinth-cabeza" data-nx-abrir aria-expanded="${nx.abierto}" ${d ? '' : 'disabled'}>
      <span class="mr-logo">${icono('bajar')}</span>
      <span class="mr-titulo"><b>Bajar mods de Nexus</b><small>${sub}</small></span>
      <span class="mr-flecha">${icono('flecha')}</span></button>
    ${m?.motor || nx.info?.herramientas?.length ? `<p class="nexus-motor">${m?.nombre ? `<span>Motor: <b>${esc(m.nombre)}</b>${m.bits ? ` · ${m.bits} bits` : ''}</span>` : ''}
      ${m?.antitrampas ? '<span class="nexus-aviso">Tiene anti-trampas: modearlo en línea te puede costar un baneo.</span>' : ''}
      ${(nx.info.herramientas || []).map(h => `<button type="button" class="chip" data-nx-url="${esc(h.url)}">${esc(h.t)}</button>`).join('')}</p>` : ''}
    ${nx.info?.sitios?.length ? `<div class="mod-sitios"><span class="mod-sitios-t">${m?.nombre ? `Dónde hay mods para ${esc(m.nombre.split(' (')[0])}` : 'Otros sitios con mods'}</span>
      ${nx.info.sitios.map(x => `<button type="button" class="mod-sitio" data-nx-url="${esc(x.url)}" title="Abrir ${esc(x.t)} en el navegador"><b>${esc(x.t)}</b><small>${esc(x.que)}</small>${icono('externo')}</button>`).join('')}</div>` : ''}
    <div class="modrinth-cuerpo"${nx.abierto ? '' : ' hidden'}>
      <div class="modrinth-barra">
        <input id="nexus-q" type="search" placeholder="Buscar por nombre…" value="${esc(nx.q)}" autocomplete="off" aria-label="Buscar en Nexus">
        <select id="nexus-orden" aria-label="Ordenar">${NX_ORDENES.map(([o, t]) => `<option value="${o}" ${nx.orden === o ? 'selected' : ''}>${t}</option>`).join('')}</select>
        ${d ? `<button type="button" class="boton fantasma" data-nx-url="https://www.nexusmods.com/${esc(d.dominio)}/mods/">Abrir en Nexus</button>` : ''}
      </div>
      <ul class="nexus-lista" id="nexus-lista"></ul>
      <div class="modrinth-pie" id="nexus-pie"></div>
      <p class="nota">Bajar de Nexus pide tu cuenta (es gratis). Bajá el mod como siempre: cuando aparezca en tus Descargas, Save Room te ofrece instalarlo y te muestra antes a dónde va cada cosa. También podés soltar el comprimido arriba, en la zona punteada.</p>
    </div>`;
  if (!nx.info) {
    try { nx.info = await api(`/api/nexus?juego=${encodeURIComponent(j.id)}&lista=0`); }
    catch (e) { nx.info = { dominio: null, herramientas: [], error: e.message }; }
    if (nx.juego === j.id && $('#nexus-tienda')) pintarNexusTienda(j);
    return;
  }
  if (nx.abierto) buscarNexus(!nx.items.length);
}

async function buscarNexus(reiniciar = true) {
  const ul = $('#nexus-lista'); if (!ul || !nx.info?.dominio) return;
  const n = ++nx.pedido;
  if (reiniciar) { Object.assign(nx, { items: [], desde: 0, total: Infinity }); ul.innerHTML = `<li class="cargando">${icono('recargar').replace('<svg', '<svg class="girar"')}</li>`; $('#nexus-pie').innerHTML = ''; }
  try {
    const r = await api(`/api/nexus?juego=${encodeURIComponent(nx.juego)}&q=${encodeURIComponent(nx.q)}&orden=${nx.orden}&desde=${nx.desde}`);
    if (n !== nx.pedido) return;
    nx.total = r.total; nx.desde += r.resultados.length;
    nx.items.push(...r.resultados.filter(x => !nx.items.some(y => y.id === x.id)));
    ul.innerHTML = nx.items.length ? nx.items.map(x => tarjetaNexus(x).replace('data-fus-url=', 'data-nx-url=')).join('') : '<li class="vacio-mods">No hay mods con ese nombre.</li>';
    $('#nexus-pie').innerHTML = nx.desde < nx.total ? `<button class="boton fantasma ver-mas-mods" data-nx-mas>Ver ${DE_A} más</button>` : '';
  } catch (e) { if (n === nx.pedido) ul.innerHTML = `<li class="vacio-mods">No pude llegar a Nexus: ${esc(e.message)}</li>`; }
}

document.addEventListener('click', ev => {
  const t = ev.target.closest?.('[data-nx-abrir], [data-nx-mas], [data-nx-url]'); if (!t) return;
  if ('nxAbrir' in t.dataset) { nx.abierto = !nx.abierto; return pintarNexusTienda(estado.ficha.juego); }
  if ('nxMas' in t.dataset) return buscarNexus(false);
  const j = estado.ficha?.juego;
  api('/api/fusiones/abrir', { url: t.dataset.nxUrl }).then(() => {
    if (j?.vortex && /nexusmods\.com/.test(t.dataset.nxUrl)) {   // con Vortex: que lo baje Vortex
      aviso(`Lo abrí en el navegador. Como ${j.nombre} lo administra Vortex, bajá el mod con el botón «Mod Manager Download»: va directo a Vortex.`, { ms: 10000 });
    } else if (j && /nexusmods\.com/.test(t.dataset.nxUrl)) {   // 23/12: lo que bajes de ahi, Save Room lo ve en tus Descargas
      api('/api/mods/esperar', { id: j.id }).catch(() => { });
      aviso(`Lo abrí en el navegador. Bajá el mod como siempre: cuando aparezca en tus Descargas, te ofrezco instalarlo en ${j.nombre}.`, { ms: 9000 });
    } else aviso('Lo abrí en el navegador.');
  }).catch(fallo);
});
document.addEventListener('input', ev => {
  if (ev.target.id !== 'nexus-q') return;
  nx.q = ev.target.value; clearTimeout(nxT); nxT = setTimeout(buscarNexus, 400);
});
document.addEventListener('change', ev => {
  if (ev.target.id === 'nexus-orden') { nx.orden = ev.target.value; buscarNexus(); }
});

document.addEventListener('toggle', ev => { if (ev.target.matches?.('.ficha-logs')) estado.logsAbiertos = ev.target.open; }, true);

// 23/12: Vortex (opcional: solo aparece si esta instalado y administra el juego)
document.addEventListener('click', ev => {
  const t = ev.target.closest?.('[data-vortex-abrir]'); if (!t || !estado.ficha) return;
  ocupado(t, () => api('/api/vortex/abrir', { id: estado.ficha.juego.id }).then(() => aviso('Abrí Vortex en este juego.')));
});
