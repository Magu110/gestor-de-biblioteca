/* Gestor de biblioteca: los estantes de juegos, el destacado que rota, el modo historico y el buscador. */
'use strict';

/* ---------- pantalla principal ---------- */
async function cargar(refrescar = false, primera = false) {
  try {
    const d = await api('/api/juegos' + (refrescar ? '?refrescar=1' : ''));
    if (d.partidasSolas?.length) aviso(d.partidasSolas.length === 1 ? `Sumé las partidas de ${d.partidasSolas[0].nombre}: encontré su carpeta.` : `Sumé ${d.partidasSolas.length} carpetas de partidas que encontré (${[...new Set(d.partidasSolas.map(x => x.nombre))].slice(0, 3).join(', ')}${d.partidasSolas.length > 3 ? '…' : ''}).`);
    Object.assign(estado, { juegos: d.juegos.filter(j => !j.oculto), ocultos: d.juegos.filter(j => j.oculto), cuentaSteam: d.cuenta_steam, disco: d.disco, discos: d.discos, sugerencias: d.sugerencias, midiendo: d.midiendo, opiniones: d.opiniones || {}, estados: d.estados || {}, ajustes: d.ajustes || estado.ajustes });
    pintar(primera);
    cargarMusica();   // tambien al Actualizar: asi aparece la musica recien bajada
    if (d.supercarpeta?.aviso) aviso(d.supercarpeta.aviso, { ms: 6000 });
    // mientras mide pesos o pone al dia la supercarpeta, vuelve a preguntar en unos segundos
    if (d.midiendo || d.supercarpeta?.trabajando) setTimeout(() => cargar(false), 3500);
  } catch (e) {
    $('#destacado').innerHTML = `<div class="cargando">${esc(e.message)}</div>`;
  }
}

/* ---------- orden y filtro de los estantes (se recuerdan entre visitas) ---------- */
const ORDENES = { ultima: (a, b) => (b.ultima_vez || 0) - (a.ultima_vez || 0), horas: (a, b) => (b.minutos || 0) - (a.minutos || 0),
  peso: (a, b) => (b.bytes || b.bytes_restos || 0) - (a.bytes || a.bytes_restos || 0), nombre: (a, b) => a.nombre.localeCompare(b.nombre) };
estado.orden = ORDENES[localStorage.ordenEstante] ? localStorage.ordenEstante : 'ultima';
estado.filtro = 'todos';   // siempre arranca mostrando todos
if (localStorage.filtroEstante === 'olvidados') localStorage.filtroEstante = 'todos';   // ese filtro ya no esta (20/12)
estado.tienda = '';        // tienda y estado tambien arrancan en "todas"
estado.estadoJ = '';
// el estado de cada juego (lo elegis en su ficha): para jugar, en curso, terminado o lo dejaste
const ESTADOS_JUEGO = { pendiente: 'Para jugar', 'en-curso': 'En curso', terminado: 'Terminado', abandonado: 'Abandonado' };
const estadoDe = id => estado.estados?.[id]?.estado || '';
function reacomodar() {   // al cambiar filtro u orden, los estantes se reacomodan con una entrada suave
  if (MENOS_MOVIMIENTO) return;
  const m = document.querySelector('main'); m.classList.remove('reacomodar'); void m.offsetWidth; m.classList.add('reacomodar');
  clearTimeout(m._r); m._r = setTimeout(() => m.classList.remove('reacomodar'), 1400);
}
const ordenar = l => l.sort((a, b) => ORDENES[estado.orden](a, b) || a.nombre.localeCompare(b.nombre));
const HACE_MUCHO = 90 * 86400;   // "sin jugar hace mucho": mas de 3 meses
function pasaFiltro(li) {
  if (estado.tienda && li.dataset.tienda !== estado.tienda) return false;
  if (estado.estadoJ && (li.dataset.estado || 'sin') !== estado.estadoJ) return false;
  const f = estado.filtro;
  if (f === 'mods') return li.dataset.mods === '1';
  return true;
}
function pintarControlesEstante() {
  $$('[data-filtro-estante]').forEach(b => b.setAttribute('aria-pressed', b.dataset.filtroEstante === estado.filtro));
  $('#orden-estante').value = estado.orden;
  // "Ordenar por" con su lista propia (la del select de Windows quedaba blanca y fea)
  const ord = $('#orden-estante');
  $('#orden-texto').textContent = ord.selectedOptions[0]?.textContent || '';
  $('#orden-menu').innerHTML = [...ord.options].map(o => `<button type="button" class="filtro-opcion" role="menuitemradio" data-orden="${o.value}" aria-pressed="${o.value === ord.value}" aria-checked="${o.value === ord.value}">${esc(o.textContent)}</button>`).join('');
  // solo las tiendas que tienen algun juego
  const hay = [...new Set(estado.juegos.map(j => j.tienda))].sort((a, b) => (TIENDAS[a] || a).localeCompare(TIENDAS[b] || b));
  const sel = $('#tienda-estante');
  sel.innerHTML = '<option value="">Todas</option>' + hay.map(t => `<option value="${esc(t)}">${esc(TIENDAS[t] || t)}</option>`).join('');
  sel.value = hay.includes(estado.tienda) ? estado.tienda : (estado.tienda = '');
  $('#estado-estante').value = estado.estadoJ;
  // la barra de Filtros (20/12): el boton dice lo elegido; Tienda y Estado son listas que bajan
  const op = s => [...$(s).options].map(o => [o.value, o.textContent]);
  const menu = (id, sel, actual) => { $(id).innerHTML = op(sel).map(([v, t]) => `<button type="button" class="filtro-opcion" data-filtro-opcion="${sel}" value="${esc(v)}" aria-pressed="${v === actual}">${esc(t)}</button>`).join(''); };
  menu('#menu-tienda', '#tienda-estante', estado.tienda);
  menu('#menu-estado', '#estado-estante', estado.estadoJ);
  const partes = [{ todos: 'Todos', instalados: 'Instalados', mods: 'Con mods' }[estado.filtro] || 'Todos'];
  if (estado.tienda) partes.push(TIENDAS[estado.tienda] || estado.tienda);
  if (estado.estadoJ) partes.push($('#estado-estante').selectedOptions[0]?.textContent || '');
  $('#filtros-resumen').textContent = partes.join(' · ');
  $$('[data-filtro-sub]').forEach(b => b.classList.toggle('con-valor', !!(b.dataset.filtroSub === 'tienda' ? estado.tienda : estado.estadoJ)));
}

function pintar(animar) {
  const inst = ordenar(estado.juegos.filter(j => j.instalado));
  const desi = ordenar(estado.juegos.filter(j => !j.instalado && !j.solo_biblioteca));
  const antes = juegosDeTienda(antesTienda()).sort((a, b) => (b.minutos || 0) - (a.minutos || 0) || (b.ultima_vez || 0) - (a.ultima_vez || 0) || a.nombre.localeCompare(b.nombre));
  const pend = ordenar(estado.juegos.filter(j => estadoDe(j.id) === 'pendiente'));
  pintarControlesEstante();   // las tiendas de la lista de Filtros salen de los juegos: se rehace con cada carga
  document.body.classList.toggle('repartir', animar && !MENOS_MOVIMIENTO);
  ponerDestacados(inst);
  pintarDisco(inst);
  pintarSugerencias();

  const medir = estado.midiendo ? ' (midiendo…)' : '';
  $('#d-instalados').textContent = `${inst.length} juegos, ${peso(inst.reduce((s, j) => s + (j.bytes || 0), 0))}${medir}`;
  $('#d-desinstalados').textContent = `${desi.length} juegos. Sus partidas y datos siguen en la PC: si los reinstalás, los encuentran solos.`;

  // solo se rehace lo que cambio: si no, mientras mide pesos se redibujaba todo cada 3,5 s y se perdian clics
  // "Para jugar": los que marcaste en su ficha, instalados o no (tambien siguen en su estante de siempre)
  $('#d-para-jugar').textContent = pend.length === 1 ? 'Uno que marcaste para jugar.' : `${pend.length} que marcaste para jugar.`;
  poner($('#para-jugar'), pend.map((j, i) => tapa(j, i)).join(''));
  $('#estante-para-jugar').dataset.vacio = pend.length ? '' : '1';
  poner($('#instalados'), inst.map((j, i) => tapa(j, i)).join(''));
  poner($('#desinstalados'), desi.map((j, i) => tapa(j, i + inst.length)).join(''));
  // "Jugaste antes": se ven los primeros 18; el resto aparece con el boton o al buscar
  const ANTES_VISIBLES = Infinity;   // reemplazado por limitarFilas (dos filas por estante)
  poner($('#antes'), antes.map((j, i) => tapa(j, i + inst.length + desi.length, i >= ANTES_VISIBLES)).join(''));
  pintarTiendaAntes();
  $('#estante-antes').classList.toggle('abierto', estado.verAntes);
  const mas = $('#btn-mas-antes');
  mas.hidden = antes.length <= ANTES_VISIBLES;
  mas.textContent = estado.verAntes ? 'Mostrar menos' : `Mostrar los ${antes.length - ANTES_VISIBLES} restantes`;
  // los que ocultaste: al final, cerrados; desde su ficha se vuelven a mostrar
  const oc = estado.ocultos;
  $('#estante-ocultos').hidden = !oc.length;
  $('#estante-ocultos').classList.toggle('abierto', estado.verOcultos);
  $('#d-ocultos').textContent = oc.length === 1 ? 'Un juego que ocultaste.' : `${oc.length} juegos que ocultaste.`;
  $('#btn-ver-ocultos').textContent = estado.verOcultos ? 'Esconder' : 'Ver los ocultos';
  poner($('#ocultos'), estado.verOcultos ? oc.map((j, i) => tapa(j, i)).join('') : '');
  filtrar();
  if (numerosMeses === null) cargarNumeros(); else pintarNumeros();
  if (animar) setTimeout(() => document.body.classList.remove('repartir'), 2500);
}

/* "Jugaste en <tienda>" (20/12): el estante de lo que tenes en cada tienda sin instalar. Steam y Epic: tu biblioteca
   (Steam, lo que jugaste; Epic, todo lo de tu cuenta); Xbox y GOG: lo que Save Room conoce de esa tienda sin instalar.
   La pastilla muestra el logo de la tienda; al tocarla se elige otra. Se recuerda la ultima. */
const TIENDAS_ANTES = ['steam', 'epic', 'xbox', 'gog'];
const LOGO_TIENDA = {
  steam: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor" opacity=".18"/><circle cx="15.6" cy="8.6" r="3.2" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="15.6" cy="8.6" r="1.2" fill="currentColor"/><circle cx="8.4" cy="15.4" r="2.3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M2.6 13.2 7 15l6.2-4.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  epic: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 2.5h14v15.2L12 21.5 5 17.7z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9.3 7h5.2M9.3 10.6h4.4M9.3 14.2h5.2M9.3 7v7.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  xbox: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M6.2 5.6c3 1.6 5 4.2 5.8 6.4.8-2.2 2.8-4.8 5.8-6.4M5.4 18c1.4-3.2 4-5.6 6.6-6 2.6.4 5.2 2.8 6.6 6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  gog: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="4" fill="none" stroke="currentColor" stroke-width="1.7"/><text x="12" y="15.2" text-anchor="middle" font-size="7.4" font-weight="800" font-family="system-ui, sans-serif" fill="currentColor">GOG</text></svg>',
};
const NOMBRE_TIENDA = { steam: 'Steam', epic: 'Epic Games', xbox: 'Xbox', gog: 'GOG' };
// de donde sale cada numero de horas (22/12): corto para la portada y la ficha, largo para el cartelito
const ORIGEN_HORAS = {
  partidas: ['según tus partidas', 'Sumadas de tus partidas guardadas: la partida más avanzada de cada personaje'],
  logs: ['según los registros del juego', 'Sumadas de los registros que deja Minecraft cada vez que lo abrís (los muy viejos ya se borraron: es lo mínimo)'],
  gog: ['según GOG Galaxy', 'Las que cuenta GOG Galaxy'],
  steam: ['según Steam', 'Las que cuenta Steam'],
  epic: ['según Epic', 'Las que cuenta el launcher de Epic Games'],
  xbox: ['según Xbox', 'Las que anota Xbox (las lee con OpenXBL)'],
  sesiones: ['contadas por Save Room', 'Las que contó Save Room mientras estaba abierto (desde el 18/12)'],
};
function juegosDeTienda(t) {
  return estado.juegos.filter(j => !j.instalado && (j.solo_biblioteca ? j.solo_biblioteca === t : (t === 'xbox' || t === 'gog') && j.tienda === t));
}
function antesTienda() {
  const hay = TIENDAS_ANTES.filter(t => juegosDeTienda(t).length);
  const elegida = localStorage.antesTienda || 'steam';
  return hay.includes(elegida) ? elegida : (hay[0] || 'steam');
}
/* Pasos a paso (20/12): lo que tiene que hacer cada uno para que Save Room vea mas (Xbox con OpenXBL, horas por año
   con Steam Replay). Aparecen donde sirve haberlo hecho y se van con "Ya lo hice". */
const GUIAS = {
  xbox: { t: 'Ver toda tu biblioteca de Xbox y Microsoft Store', d: 'Windows no guarda la lista de lo que tenés en la Store: hay que pedírsela a Xbox con una clave tuya.',
    pasos: ['Entrá en <a href="https://xbl.io" target="_blank" rel="noopener">xbl.io</a> y tocá <b>Login</b> con tu cuenta de Microsoft (la de tu Xbox).',
      'En tu perfil de xbl.io, copiá tu <b>API Key</b>.',
      'Pegala acá abajo y tocá <b>Guardar</b>. Save Room la prueba con Xbox y la guarda solo en tu PC (no se sube a ningún lado).'],
    campo: '<form class="guia-campo" data-guia-openxbl><input type="password" name="clave" placeholder="Tu API Key de xbl.io" autocomplete="off" required aria-label="Tu API Key de OpenXBL"><button type="submit" class="boton chico">Guardar</button></form>' },
  replay: { t: 'Tus horas de cada año, con Steam Replay', d: 'Steam arma un resumen de cada año desde 2022, pero solo lo comparte si lo hacés público.',
    pasos: ['Abrí <a href="https://store.steampowered.com/replay" target="_blank" rel="noopener">Steam Replay</a> con tu cuenta.',
      'Elegí el año y, abajo de todo, ponelo <b>visible para todos</b>. Repetilo con cada año.',
      'En <a href="https://steamcommunity.com/my/edit/settings" target="_blank" rel="noopener">la privacidad de tu perfil</a>, dejá público <b>Detalles de juegos</b>.'] },
};
function guiaPasos(id) {
  const g = GUIAS[id];
  if (!g || (id === 'xbox' && estado.openxbl) || (id === 'replay' && estado.replay)) return '';   // se va sola cuando ya está hecho
  return `<details class="guia"><summary><b>${g.t}</b><small>Paso a paso</small></summary>
    <p>${g.d}</p><ol>${g.pasos.map(p => `<li>${p}</li>`).join('')}</ol>${g.campo || ''}
    ${g.campo ? '' : '<p class="guia-nota">Cuando Steam lo muestre público, este paso a paso se va solo.</p>'}</details>`;
}

function pintarTiendaAntes() {
  const t = antesTienda(), n = juegosDeTienda(t).length;
  const b = $('#antes-tienda');
  b.dataset.tienda = t;
  b.innerHTML = `${LOGO_TIENDA[t]}<span>${NOMBRE_TIENDA[t]}</span><small>${n}</small><svg class="flechita" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
  b.title = `${n} ${n === 1 ? 'juego' : 'juegos'} de ${NOMBRE_TIENDA[t]} sin instalar. Tocá para ver otra tienda.`;
  const hay = TIENDAS_ANTES.filter(x => juegosDeTienda(x).length);
  b.disabled = hay.length < 2;
  $('#antes-guia').innerHTML = t === 'xbox' ? guiaPasos('xbox') : '';
  $('#antes-tiendas').innerHTML = hay.map(x => `<button type="button" role="menuitemradio" aria-checked="${x === t}" class="tienda-opcion" data-tienda="${x}" data-antes-elegir="${x}">${LOGO_TIENDA[x]}<span>${NOMBRE_TIENDA[x]}</span><small>${juegosDeTienda(x).length}</small></button>`).join('');
}
function menuTiendaAntes(abrir) {
  const m = $('#antes-tiendas'), b = $('#antes-tienda');
  abrir ??= m.hidden;
  m.hidden = !abrir; b.setAttribute('aria-expanded', abrir);
  if (abrir) m.querySelector('[aria-checked="true"]')?.focus();
}
document.addEventListener('click', ev => {
  const t = ev.target;
  if (t.closest('#antes-tienda')) return menuTiendaAntes();
  const op = t.closest('[data-antes-elegir]');
  if (op) { localStorage.antesTienda = op.dataset.antesElegir; menuTiendaAntes(false); pintar(false); return $('#antes-tienda').focus(); }
  if (!t.closest('#antes-tiendas') && !$('#antes-tiendas').hidden) menuTiendaAntes(false);
});
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && !$('#antes-tiendas').hidden) { ev.stopPropagation(); menuTiendaAntes(false); $('#antes-tienda').focus(); }
}, true);

const TEXTO_ACTUALIZAR = { pendiente: 'Steam tiene una actualización para bajar', pausada: 'La actualización quedó a medias, en pausa', bajando: 'Steam lo está actualizando' };
function tapa(j, i, extra = false) {
  const nMods = j.mods.filter(m => m.id !== 'workshop' && m.existe && !m.soloVer).length;
  let meta;
  if (j.instalado) meta = `${j.bytes ? peso(j.bytes) : '…'}, ${haceCuanto(j.ultima_vez)}`;
  else if (j.restos && j.bytes_restos > 10 * 2 ** 20) meta = `<span class="resto">Quedan restos: ${j.bytes_restos ? peso(j.bytes_restos) : '…'}</span>`;
  else if (j.solo_biblioteca) meta = [horas(j.minutos), j.ultima_vez ? `jugado ${haceCuanto(j.ultima_vez)}` : ''].filter(Boolean).join(', ') || `En tu biblioteca de ${NOMBRE_TIENDA[j.solo_biblioteca] || 'la tienda'}`;
  else meta = j.ultima_vez ? `Jugado ${haceCuanto(j.ultima_vez)}` : 'Partidas guardadas';
  const est = estadoDe(j.id);
  if (est === 'terminado' || est === 'abandonado') meta = `<span class="meta-estado ${est}">${ESTADOS_JUEGO[est]}</span> · ${meta}`;
  const giro = ((i * 7) % 5) - 2;
  return `<li class="tapa${extra ? ' extra' : ''}${estaJugando(j.id) ? ' jugando' : ''}" style="--i:${Math.min(i, 30)};--giro:${giro}" data-nombre="${esc(sinAcentos(j.nombre))}" data-mods="${nMods ? 1 : 0}" data-ultima="${j.ultima_vez || 0}" data-id="${j.id}" data-tienda="${esc(j.tienda)}"${est ? ` data-estado="${est}"` : ''}${j.solo_en_linea ? ' data-en-linea="1"' : ''}>
    <button type="button" data-ficha="${j.id}" aria-label="${esc(j.nombre)}: ver ficha">
      ${imagenTapa(j, `data-tapa="${j.id}"`)}
      ${nMods ? `<span class="sello">${icono('caja')} Mods</span>` : ''}
      ${j.solo_en_linea ? '<span class="sello sello-red">Solo en línea</span>' : ''}
      ${j.actualizar ? `<span class="sello sello-act" title="${esc(TEXTO_ACTUALIZAR[j.actualizar])}">${icono('bajar')} Actualizar</span>` : ''}
      <span class="sello sello-jugando">Jugando</span>
      ${opinionDe(j.id)?.estrellas ? estrellas(opinionDe(j.id).estrellas, { clase: 'tapa-estrellas', todas: false }) : ''}
      <span class="tapa-nombre">${esc(j.nombre)}</span>
      <span class="tapa-meta">${meta}</span>
      ${!j.instalado && !j.solo_biblioteca && TIENDAS[j.tienda] && j.tienda !== 'otra' ? `<span class="tapa-tienda" data-tienda="${esc(j.tienda)}">${LOGO_TIENDA[j.tienda] || ''}${esc(NOMBRE_TIENDA[j.tienda] || TIENDAS[j.tienda])}</span>` : ''}
    </button></li>`;
}

function poner(el, html) {
  if (el._html === html) return false;
  el._html = html; el.innerHTML = html;
  return true;
}

/* ---------- portada grande: rota entre lo ultimo que jugaste y los que mas jugas ---------- */
const ROTAR_MS = 9000;
const rot = { ids: [], i: 0, ultimo: null, t: null, visible: true };

// "Los que mas jugas o venis jugando seguido": horas totales que pierden la mitad del peso cada 30 dias sin jugar.
// Asi un juego de 300 h que no tocas hace un año queda atras de uno de 3 h que jugaste ayer.
function elegirDestacados(inst) {
  if (!inst.length) return [];
  const ahora = Date.now() / 1000;
  const puntos = j => j.ultima_vez ? ((j.minutos || 0) + 60) * Math.pow(.5, Math.max(0, ahora - j.ultima_vez) / 86400 / 30) : 0;
  const ultimo = inst[0];   // vienen ordenados por ultima vez jugado
  const top = inst.filter(j => puntos(j) > 0).sort((a, b) => puntos(b) - puntos(a)).slice(0, 5);
  return [ultimo, ...top.filter(j => j !== ultimo)];   // si el ultimo esta entre los 5, quedan 5; si no, 6
}

function motivo(j, k) {
  if (estaJugando(j.id)) return '<i class="motivo-vivo" aria-hidden="true"></i>Jugando ahora';
  if (k === 0) return 'Lo último que jugaste';
  const dias = (Date.now() / 1000 - (j.ultima_vez || 0)) / 86400;
  return dias <= 14 ? 'Lo venís jugando seguido' : 'De los que más jugaste';
}

/* ---------- la marca toma el color del juego que pasa por el destacado ----------
   Se lee la imagen ya cargada en un lienzo de 24x24, una sola vez por juego (casi no gasta). */
const tintes = new Map();
function tinteDe(j) {
  if (tintes.has(j.id)) return Promise.resolve(tintes.get(j.id));
  const tipo = j.arte.fondo ? 'fondo' : j.arte.portada ? 'portada' : null;
  if (!tipo) return Promise.resolve(null);
  return new Promise(ok => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = c.height = 24;
        const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 24, 24);
        const d = x.getImageData(0, 0, 24, 24).data;
        // promedio pesado por saturacion: gana el color con caracter, no el gris del fondo
        let r = 0, g = 0, b = 0, w = 0;
        for (let i = 0; i < d.length; i += 4) {
          const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
          const p = (mx - mn) ** 2 + 1; r += d[i] * p; g += d[i + 1] * p; b += d[i + 2] * p; w += p;
        }
        r /= w; g /= w; b /= w;
        const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, l = (mx + mn) / 2, dd = mx - mn;
        let h = 0;
        if (dd) h = mx === r / 255 ? ((g - b) / 255 / dd) % 6 : mx === g / 255 ? (b - r) / 255 / dd + 2 : (r - g) / 255 / dd + 4;
        h = Math.round(h * 60 + 360) % 360;
        const s = dd ? Math.round(Math.min(90, Math.max(45, dd / (1 - Math.abs(2 * l - 1)) * 100))) : 0;
        const t = s ? [`hsl(${h} ${s}% 72%)`, `hsl(${(h + 35) % 360} ${s}% 62%)`] : null;   // claro, para que se lea sobre el azul noche
        tintes.set(j.id, t); ok(t);
      } catch { tintes.set(j.id, null); ok(null); }
    };
    img.onerror = () => { tintes.set(j.id, null); ok(null); };
    img.src = urlArte(j, tipo);
  });
}
async function teñirMarca(j) {
  pintarIcono(j);
  const m = $('.marca');
  if (m) {
    const t = j && await tinteDe(j);
    if (!t) m.style.removeProperty('--m1');   // sin color: queda el azul marino
    else m.style.setProperty('--m1', t[0]);
  }
  // las cajas del icono toman el mismo color
  const m1 = $('.marca')?.style.getPropertyValue('--m1');
  m1 ? marcaIcono().style.setProperty('--m1', m1) : marcaIcono().style.removeProperty('--m1');
  // y el titulo de texto del panel (los juegos sin logo): su raya doble va del color del juego
  const d = $('#destacado');
  if (d) m1 ? d.style.setProperty('--m1', m1) : d.style.removeProperty('--m1');
}

function pintarDestacado() {
  const el = $('#destacado');
  const j = estado.juegos.find(x => x.id === rot.ids[rot.i]);
  teñirMarca(j);
  if (!j) { el._clave = null; poner(el, '<div class="cargando">No encontré juegos todavía.</div>'); return; }
  const fondo = j.arte.fondo ? `<div class="fondo" style="background-image:url('${urlArte(j, 'fondo')}')"></div>` : `<div class="fondo" style="background:linear-gradient(120deg,hsl(${tono(j.nombre)} 50% 30%),var(--noche))"></div>`;
  const titulo = j.arte.logo ? `<img class="logo" src="${urlArte(j, 'logo')}" alt="${esc(j.nombre)}">` : `<h2 class="titulo-juego">${esc(j.nombre)}</h2>`;
  const h = horas(j.minutos);
  const op = opinionDe(j.id);
  const cita = op ? `<figure class="opinion-destacada${esCorta(op.texto) ? '' : ' larga'}" data-ficha="${j.id}" data-ficha-pestana="opinion" title="Ver tu opinión en la ficha">
      ${op.estrellas ? estrellas(op.estrellas, { clase: 'animar' }) : ''}
      ${op.texto ? `<blockquote>${textoOpinion(op.texto)}</blockquote>` : ''}
    </figure>` : '';
  const datos = `
      ${estaJugando(j.id) ? `<div class="dato" style="--k:0"><b>Ahora</b><span>abierto hace ${duracion(minutosDesde(estado.jugando.find(x => x.id === j.id)))}</span></div>`
        : `<div class="dato" style="--k:0"><b>${esc(haceCuanto(j.ultima_vez))}</b><span>última vez, ${FUENTE_FECHA[j.origen_fecha] || ''}</span></div>`}
      ${h ? `<div class="dato" style="--k:1"><b>${h}</b><span>${ORIGEN_HORAS[j.origen_horas] ? `jugadas, ${ORIGEN_HORAS[j.origen_horas][0]}` : 'jugadas en total'}</span></div>` : ''}
      ${j.instalado ? `<div class="dato" style="--k:2"><b>${j.bytes ? peso(j.bytes) : '…'}</b><span>ocupa en el disco</span></div>` : `<div class="dato" style="--k:2"><b>Sin instalar</b><span>${j.solo_biblioteca ? `está en tu biblioteca de ${NOMBRE_TIENDA[j.solo_biblioteca]}` : 'quedan sus partidas'}</span></div>`}`;
  // con muchos juegos (modo historico) los puntitos no entran: va un contador con flechas
  const puntos = rot.ids.length > 15 ? `<button class="punto-flecha" data-rotar="${rot.i - 1}" aria-label="Anterior">‹</button><span class="punto-cuenta">${rot.i + 1} / ${rot.ids.length}</span><button class="punto-flecha" data-rotar="${rot.i + 1}" aria-label="Siguiente">›</button>`
    : rot.ids.length > 1 ? rot.ids.map((id, k) => {
    const x = estado.juegos.find(y => y.id === id);
    return `<button class="punto" data-rotar="${k}" aria-label="Mostrar ${esc(x?.nombre || '')}"${k === rot.i ? ' aria-current="true"' : ''}></button>`;
  }).join('') : '';
  const clave = rot.ids.join(',') + '|' + rot.i + '|' + j.instalado + '|' + cita + '|' + estaJugando(j.id);

  // mismo juego: solo se ponen al dia los numeros, sin volver a cargar la imagen ni las animaciones
  if (el._clave === clave && $('.datos', el)) { poner($('.datos', el), datos); return; }
  const habia = el._clave && $('.fondo', el);
  el._clave = clave; el._html = null;
  el.classList.toggle('hist', rot.modo === 'historico');   // en el historico, de un juego a otro se pasa con un fundido lento, como un recuerdo

  if (!habia) el.innerHTML = '<div class="rotacion"><span class="puntos"></span><span class="motivo"></span></div>';
  const rotacion = $('.rotacion', el);
  const caja = $('.puntos', rotacion);
  if (caja.children.length === rot.ids.length && rot.ids.length > 1 && rot.ids.length <= 15) {
    // mismos puntos: el activo se estira con una transicion en vez de rehacerlos
    [...caja.children].forEach((b, k) => { if (k === rot.i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  } else caja.innerHTML = puntos;
  rotacion.querySelector('.motivo').outerHTML = `<span class="motivo">${estado.historico ? motivoHistorico(j) : motivo(j, rot.i)}</span>`;

  $$(':scope > :not(.fondo):not(.rotacion)', el).forEach(n => n.remove());
  const viejos = $$('.fondo', el);
  rotacion.insertAdjacentHTML('beforebegin', fondo);
  if (viejos.length) {
    rotacion.previousElementSibling.classList.add('entra');   // el fondo nuevo entra fundiendose sobre el anterior
    // 22/12: en el historico una neblina cruza desde la izquierda y deja el juego nuevo a su paso
    if (rot.modo === 'historico' && !MENOS_MOVIMIENTO && !LIVIANO) {
      el.querySelector(':scope > .neblina')?.remove();
      rotacion.insertAdjacentHTML('beforebegin', '<div class="neblina" aria-hidden="true"><i></i><i></i><i></i><i></i></div>');
      const n = rotacion.previousElementSibling; setTimeout(() => n.remove(), 3200);
    }
    setTimeout(() => viejos.forEach(v => v.remove()), rot.modo === 'historico' ? 3200 : 1300);
  }
  rotacion.insertAdjacentHTML('afterend', `${cita}${titulo}
    <div class="datos">${datos}</div>
    <div class="acciones">
      ${botonJugar(j)}
      <button class="boton fantasma grande" data-ficha="${j.id}">Ver ficha</button>
    </div>`);
  el.classList.remove('entrando'); void el.offsetWidth; el.classList.add('entrando');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('entrando'), rot.modo === 'historico' ? 3200 : 1400);
}

function ponerDestacados(inst) {
  const actual = rot.ids[rot.i];
  const hist = estado.historico ? elegirHistoricos() : [];
  if (hist.length) {
    // mismo grupo que antes: se respeta el orden al azar que ya tenia, para no saltar en cada actualizacion
    const mismo = rot.modo === 'historico' && [...rot.ids].sort().join() === hist.map(j => j.id).sort().join();
    if (!mismo) { rot.ids = mezclar(hist.map(j => j.id)); rot.i = 0; }
    rot.modo = 'historico';
  } else {
    let ids = elegirDestacados(inst).map(j => j.id);
    // un juego abierto pasa adelante de todo y la portada se queda en el (22/12)
    const abiertos = (estado.jugando || []).map(x => x.id).filter(id => inst.some(j => j.id === id));
    if (abiertos.length) ids = [...abiertos, ...ids.filter(id => !abiertos.includes(id))];
    const venia = rot.modo === 'historico';
    rot.ids = ids;
    rot.i = venia ? 0 : Math.max(0, ids.indexOf(actual));
    if (ids[0] !== rot.ultimo) { rot.ultimo = ids[0]; rot.i = 0; }   // jugaste otro: vuelve a mostrar ese
    rot.modo = 'normal';
  }
  pintarDestacado();
  programarRotacion();
}

/* ---------- modo historico: todos los que mejor valoraste y tus 25 con mas horas, mezclados al azar ---------- */
const HISTORICO_MAX = 60, TOP_HORAS = 25;
const topHoras = () => estado.juegos.filter(j => j.minutos > 0).sort((a, b) => b.minutos - a.minutos).slice(0, TOP_HORAS);
const topeEstrellas = () => Math.ceil((estado.ajustes.estrellas || 7) * .7);   // con 7 estrellas: 5 o mas

function elegirHistoricos() {
  const valorados = estado.juegos.filter(j => (opinionDe(j.id)?.estrellas || 0) >= topeEstrellas())
    .sort((a, b) => opinionDe(b.id).estrellas - opinionDe(a.id).estrellas);
  // entran todos los bien valorados y los de mas horas (con un tope alto, por las dudas)
  return [...new Map([...valorados, ...topHoras()].map(j => [j.id, j])).values()].slice(0, HISTORICO_MAX);
}

function mezclar(a) {
  for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; }
  return a;
}

function motivoHistorico(j) {
  const enTop = topHoras().includes(j);
  const est = opinionDe(j.id)?.estrellas || 0;
  const tope = topeEstrellas();
  const h = horas(j.minutos);
  if (enTop && est >= tope) return `${h} y ${est} estrellas`;
  if (enTop) return `Le metiste ${h}`;
  return `Le pusiste ${est} estrellas`;
}

function cambiarModo() {
  estado.historico = !estado.historico;
  localStorage.setItem('modoHistorico', estado.historico ? '1' : '0');
  // cada vez que se entra o se sale, la historia vuelve a arrancar cerrada y en Total
  estado.numAbierto = false; estado.numAnio = 'total'; estado.numAnios = false;
  if ($('#numeros')) pintarNumeros();
  mostrarModo(true);
  ponerDestacados(estado.juegos.filter(j => j.instalado));
}

function mostrarModo(ola) {
  const b = $('#btn-historico');
  b.setAttribute('aria-pressed', estado.historico);
  b.classList.toggle('historico', estado.historico);
  $('#marca-modo').hidden = !estado.historico;
  $('#estante-numeros').hidden = !estado.historico || !!$('#buscar')?.value.trim();
  if (ola && !MENOS_MOVIMIENTO) { b.classList.remove('ola'); void b.offsetWidth; b.classList.add('ola'); setTimeout(() => b.classList.remove('ola'), 1100); }
}

const ROTAR_RAPIDO_MS = 5500;   // modo historico: los que no tienen opinion escrita pasan mas rapido

function programarRotacion() {
  clearTimeout(rot.t);
  if (rot.ids.length < 2 || MENOS_MOVIMIENTO || (rot.modo !== 'historico' && estaJugando(rot.ids[rot.i]))) return;   // jugando: se queda en ese
  const ms = (rot.modo === 'historico' && !opinionDe(rot.ids[rot.i])?.texto ? ROTAR_RAPIDO_MS : ROTAR_MS) * (LIVIANO ? 15 / 9 : 1);   // liviano: cada 15 s
  rot.t = setTimeout(() => rotar(rot.i + 1), ms);
}

async function rotar(i, manual = false) {
  const el = $('#destacado');
  const foco = document.activeElement;
  const leyendo = $('.opinion-destacada:hover, .acciones:hover', el);   // si estas leyendo la opinion o por tocar un boton, espera
  const quieto = document.hidden || !rot.visible || leyendo || (el.contains(foco) && !foco.matches('.punto, .punto-flecha')) || !$('#ficha').hidden;
  if (!manual && quieto) { programarRotacion(); return; }   // no cambia mientras lo estas mirando de cerca o no se ve
  i = (i + rot.ids.length) % rot.ids.length;
  const j = estado.juegos.find(x => x.id === rot.ids[i]);
  // se carga la imagen antes de cambiar, para que el fundido sea parejo
  // se cargan fondo y logo antes de cambiar, para que el fundido sea parejo y el logo no aparezca tarde
  await Promise.all(['fondo', 'logo'].filter(t => j?.arte[t]).map(t => { const img = new Image(); img.src = urlArte(j, t); return img.decode().catch(() => {}); }));
  // lo de adelante (logo, numeros, botones) se va suave antes de poner lo nuevo, en vez de desaparecer de golpe
  if (!MENOS_MOVIMIENTO) { el.classList.add('cambiando'); await new Promise(r => setTimeout(r, rot.modo === 'historico' ? 800 : 260)); el.classList.remove('cambiando'); }
  rot.i = i;
  pintarDestacado();
  programarRotacion();
}
// fondos de pantalla: el lugar ya esta; la ventana llega con el item 11 de PENDIENTES
new IntersectionObserver(([e]) => { rot.visible = e.isIntersecting; }).observe($('#destacado'));

/* ---------- filas por estante (20/12): de base, dos filas (Para jugar y Desinstalados, una). Abajo, "Ver más" suma
   una fila; después quedan "Ver menos" (vuelve a la base) y "Ver todo (N restantes)". ---------- */
const FILAS_BASE = { desinstalados: 1, 'para-jugar': 1 };
const filasVistas = {};   // id de la fila -> 'mas' (una fila mas) o 'todo'; sin valor, la base
function limitarFilas() {
  $$('.estante-fila').forEach(fila => {
    const sec = fila.closest('.estante');
    if (!sec || sec.id === 'estante-ocultos') return;
    let caja = sec.querySelector('.mas-filas-caja');
    if (!caja) {
      caja = document.createElement('div'); caja.className = 'mas-filas-caja';
      caja.innerHTML = ['mas', 'menos', 'todo'].map(k => `<button type="button" class="boton fantasma mas-filas" data-filas="${k}"></button>`).join('');
      fila.after(caja);
      caja.addEventListener('click', ev => {
        const k = ev.target.closest('[data-filas]')?.dataset.filas; if (!k) return;
        if (k === 'menos') { delete filasVistas[fila.id]; sec.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
        else filasVistas[fila.id] = k;
        limitarFilas();
      });
    }
    const cols = getComputedStyle(fila).gridTemplateColumns.split(' ').length || 1;
    const base = FILAS_BASE[fila.id] || 2, modo = filasVistas[fila.id];
    const vis = $$('.tapa:not([hidden])', fila);
    const max = modo === 'todo' ? Infinity : cols * (base + (modo === 'mas' ? 1 : 0));
    vis.forEach((li, k) => li.classList.toggle('sobra', k >= max));
    const quedan = Math.max(0, vis.length - max);
    const [mas, menos, todo] = caja.children;
    caja.hidden = vis.length <= cols * base;
    mas.hidden = !!modo; mas.textContent = 'Ver más';
    menos.hidden = !modo; menos.textContent = 'Ver menos';
    todo.hidden = !modo || !quedan; todo.textContent = `Ver todo (${quedan} ${quedan === 1 ? 'restante' : 'restantes'})`;
  });
}
let filasT; addEventListener('resize', () => { clearTimeout(filasT); filasT = setTimeout(limitarFilas, 150); });

function filtrar() {
  // la busqueda no filtra los estantes (18/12): sus resultados van solo en la lista de abajo del buscador, asi un texto
  // olvidado en el buscador no deja juegos escondidos. Los estantes solo responden a los filtros y al orden.
  const q = '';
  document.body.classList.toggle('buscando', !!q);
  let visibles = 0;
  $$('.estante .tapa').forEach(li => { const ok = q ? coincide(li.dataset.nombre, q) : pasaFiltro(li); li.hidden = !ok; visibles += ok; });
  $('#sin-resultados').hidden = !q || visibles > 0;
  $('#sin-filtro').hidden = !!q || visibles > 0;
  requestAnimationFrame(limitarFilas);
  $$('.estante').forEach(s => {
    if (s.id === 'estante-ocultos') return;   // ese lo maneja su propio boton
    if (s.id === 'estante-numeros') { s.hidden = !estado.historico || !!q; return; }   // sin portadas: va con el modo historico
    if (s.id === 'estante-para-jugar' && (s.dataset.vacio || estado.filtro === 'instalados')) { s.hidden = true; return; }
    s.hidden = q ? !$$('.tapa:not([hidden])', s).length : (estado.filtro === 'instalados' ? s.id !== 'estante-instalados' : !$$('.tapa:not([hidden])', s).length);
  });
}

/* ---------- animaciones con sentido ----------
   1) los numeros de la ficha (horas, mods, respaldos) cuentan desde cero al abrirla;
   2) la tapa que tenes debajo del mouse se inclina hacia el y un brillo lo sigue. */
const quieto = matchMedia('(prefers-reduced-motion: reduce)');
function contarDatos(raiz) {
  if (!raiz || quieto.matches) return;
  $$('.dato b', raiz).forEach(b => {
    const m = b.textContent.match(/^(\D*)([\d.,]+)(.*)$/s); if (!m) return;
    const fin = parseFloat(m[2].replace(/\./g, '').replace(',', '.')); if (!(fin > 1)) return;
    const dec = m[2].includes(',') ? 1 : 0, t0 = performance.now(), dur = 650;
    const paso = ahora => {
      const k = Math.min(1, (ahora - t0) / dur), v = fin * (1 - (1 - k) ** 3);
      b.textContent = m[1] + (k < 1 ? v.toLocaleString('es', { maximumFractionDigits: dec, minimumFractionDigits: dec }) : m[2]) + m[3];
      if (k < 1) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  });
}
document.addEventListener('pointermove', ev => {
  if (quieto.matches || ev.pointerType !== 'mouse') return;
  const img = ev.target.closest?.('.tapa > button')?.querySelector('.tapa-img'); if (!img) return;
  const r = img.getBoundingClientRect();
  img.style.setProperty('--mx', ((ev.clientX - r.left) / r.width).toFixed(3));
  img.style.setProperty('--my', ((ev.clientY - r.top) / r.height).toFixed(3));
}, { passive: true });

/* ---------- lista de resultados del buscador: juegos, discos y temas, recorrible con flechas ---------- */
const res = { sel: 0, items: [], online: { q: '', yt: [], sp: null }, reloj: 0 };
// YouTube y Spotify se buscan un rato despues de dejar de escribir (no en cada letra), y solo con conexion
function buscarOnline(q) {
  clearTimeout(res.reloj);
  if (q.length < 3 || !enLinea() || res.online.q === q) return;
  res.reloj = setTimeout(async () => {
    const conSp = spo.estado ? !!spo.estado.conectado : await api('/api/spotify').then(e => !!(spo.estado = e).conectado).catch(() => false);
    const [y, s] = await Promise.all([
      api('/api/youtube?q=' + encodeURIComponent(q)).then(r => r.resultados || []).catch(() => []),
      conSp ? api('/api/spotify/buscar?q=' + encodeURIComponent(q)).catch(() => null) : null,
    ]);
    if (sinAcentos(estado.busqueda.trim()).toLowerCase() !== q) return;   // ya escribiste otra cosa
    res.online = { q, yt: y, sp: s };
    if (!$('#resultados').hidden) pintarResultados(true);
  }, 450);
}
function pintarResultados(mantener) {
  const ul = $('#resultados'), q = sinAcentos(estado.busqueda.trim()).toLowerCase();
  if (!q) { ul.hidden = true; $('#buscar').setAttribute('aria-expanded', 'false'); res.items = []; return; }
  const juegos = estado.juegos.filter(j => !j.oculto && coincide(sinAcentos(j.nombre), q)).slice(0, 6).map(j => ({ tipo: 'juego', j }));
  const discos = [], temas = [];
  for (const x of estado.musica || []) {
    if (coincide(sinAcentos(x.corto || x.nombre), q) || coincide(sinAcentos(x.nombre), q)) discos.push({ tipo: 'disco', x });
    const f = formatoDe(x);
    if (q.length >= 3) (x.formatos[f] || []).forEach((t, k) => { if (sinAcentos(t.titulo).toLowerCase().includes(q)) temas.push({ tipo: 'tema', x, f, k, t }); });
  }
  const sel = res.sel;
  res.items = [...juegos, ...discos.slice(0, 3), ...temas.slice(0, 5)];
  buscarOnline(q);
  const on = res.online.q === q ? res.online : null;
  if (on) res.items.push(...on.yt.slice(0, 3).map((v, k) => ({ tipo: 'yt', v, k })), ...(on.sp?.temas || []).slice(0, 3).map((t, k) => ({ tipo: 'sp', t, k })));
  res.sel = mantener ? Math.min(sel, res.items.length - 1) : 0;
  const grupo = { juego: 'Juegos', disco: 'Discos', tema: 'Temas', yt: 'En YouTube', sp: 'En Spotify' };
  let antes = '';
  ul.innerHTML = res.items.length ? res.items.map((r, k) => {
    const cab = r.tipo !== antes ? `<li class="res-grupo" role="presentation">${grupo[r.tipo]}</li>` : ''; antes = r.tipo;
    if (r.tipo === 'juego') {
      const j = r.j, img = j.arte?.portada ? `<img src="${urlArte(j, 'portada')}" alt="" loading="lazy">` : '';
      const sub = [j.minutos ? horas(j.minutos) : '', j.instalado ? 'Instalado' : 'No instalado'].filter(Boolean).join(' · ');
      return `${cab}<li data-k="${k}" role="option"><span class="res-img">${img}</span><span><b>${esc(j.nombre)}</b><small>${esc(sub)}</small></span></li>`;
    }
    if (r.tipo === 'yt') return `${cab}<li data-k="${k}" role="option"><span class="res-img"><img src="https://i.ytimg.com/vi/${esc(r.v.id)}/mqdefault.jpg" alt="" loading="lazy"></span><span><b>${esc(r.v.titulo)}</b><small>${esc([r.v.canal, r.v.duracion].filter(Boolean).join(' · '))}</small></span></li>`;
    if (r.tipo === 'sp') return `${cab}<li data-k="${k}" role="option"><span class="res-img cuadrada">${r.t.img ? `<img src="${esc(r.t.img)}" alt="" loading="lazy">` : icono('nota')}</span><span><b>${esc(r.t.titulo)}</b><small>${esc(r.t.artista)}${r.t.seg ? ' · ' + mmss(r.t.seg) : ''}</small></span></li>`;
    const img = r.x.tapa ? `<img src="${urlTapaDisco(r.x.id)}" alt="" loading="lazy">` : icono('nota');
    if (r.tipo === 'disco') return `${cab}<li data-k="${k}" role="option"><span class="res-img cuadrada">${img}</span><span><b>${esc(r.x.corto || r.x.nombre)}</b><small>Disco · ${Object.values(r.x.formatos)[0].length} temas · Enter para escuchar</small></span></li>`;
    return `${cab}<li data-k="${k}" role="option"><span class="res-img cuadrada">${img}</span><span><b>${esc(r.t.titulo)}</b><small>${esc(r.x.corto || r.x.nombre)}</small></span></li>`;
  }).join('') + (res.online.q !== q && q.length >= 3 && enLinea() ? '<li class="res-vacio res-buscando">Buscando en YouTube y Spotify…</li>' : '')
    : (q.length >= 3 && enLinea() && res.online.q !== q ? '<li class="res-vacio">Buscando también en YouTube y Spotify…</li>' : '<li class="res-vacio">Nada con ese nombre.</li>');
  ul.hidden = false; $('#buscar').setAttribute('aria-expanded', 'true'); marcarResultado();
}
function marcarResultado() {
  $$('#resultados li[data-k]').forEach((li, k) => { li.classList.toggle('sel', k === res.sel); li.setAttribute('aria-selected', k === res.sel); if (k === res.sel) li.scrollIntoView({ block: 'nearest' }); });
}
function elegirResultado(k) {
  const r = res.items[k]; if (!r) return;
  const b = $('#buscar'); b.blur(); $('#resultados').hidden = true;
  if (r.tipo === 'juego') return abrirFicha(r.j.id);
  if (r.tipo === 'yt') { yt.q = res.online.q; yt.res = res.online.yt; return ytDesdeBusqueda(r.k); }
  if (r.tipo === 'sp') { spb.q = res.online.q; spb.res = res.online.sp; return spTocarBusqueda(r.k); }
  if (r.tipo === 'disco') return tocar(r.x.id, formatoDe(r.x), rep.azar ? Math.floor(Math.random() * r.x.formatos[formatoDe(r.x)].length) : 0);
  tocar(r.x.id, r.f, r.k);
}
$('#resultados').addEventListener('pointerdown', ev => {
  const li = ev.target.closest('li[data-k]'); if (!li) return;
  ev.preventDefault(); elegirResultado(+li.dataset.k);
});
$('#resultados').addEventListener('pointermove', ev => {
  const li = ev.target.closest('li[data-k]'); if (li && res.sel !== +li.dataset.k) { res.sel = +li.dataset.k; marcarResultado(); }
});
$('#buscar').addEventListener('focus', () => { if (estado.busqueda.trim()) pintarResultados(); });
$('#buscar').addEventListener('blur', () => setTimeout(() => { $('#resultados').hidden = true; }, 120));

/* ---------- 16/12: "Tus numeros": totales, lo mas jugado, horas por mes y lo que hace mucho no tocas ---------- */
let numerosMeses = null, numerosAnios = null;
// barras finas de un solo color (un solo dato), con el valor al lado y el detalle al pasar el mouse; crecen al aparecer
function barrasNumeros(filas, max) {
  return `<ol class="num-barras">${filas.map((f, k) => `<li title="${esc(f.titulo)}" style="--k:${k}"><span class="num-etq">${f.id ? `<button type="button" class="num-juego" data-ficha="${esc(f.id)}">${f.etq}</button>` : f.etq}</span>
    <span class="num-pista"><i style="--w:${f.v ? Math.max(2, Math.round(f.v / max * 100)) : 0}%"></i></span><span class="num-val">${esc(f.val)}</span></li>`).join('')}</ol>`;
}
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const tileNum = (n, t, sub = '', k = 0) => `<div class="num-tile" style="--k:${k}"><b>${n}</b><span>${t}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;

/* "Tus numeros" (con el modo historico): cerrado, es un boton ancho "Ver historia". Abierto: el total de siempre y,
   con el selector de año, lo que se sabe de cada año (logros de Steam, capturas y ultima vez; horas desde 16/12/2026). */
function pintarNumeros(animar = false) {
  const caja = $('#numeros'); if (!caja) return;
  const js = estado.juegos.filter(j => j.minutos > 0);
  if (!js.length) { caja.innerHTML = '<p class="vacio-mods">Todavía no hay horas anotadas.</p>'; return; }
  const total = js.reduce((s, j) => s + j.minutos, 0);
  const anios = numerosAnios ? Object.keys(numerosAnios).sort().reverse() : [];
  const sel = estado.numAnio || 'total', abierto = !!estado.numAbierto;
  const cuantos = a => a === 'total' ? js.length : Object.keys(numerosAnios?.[a]?.juegos || {}).length;
  caja.innerHTML = `<button type="button" class="num-abrir" data-num-abrir aria-expanded="${abierto}">
      <span class="num-abrir-t">${abierto ? 'Esconder la historia' : 'Ver historia'}</span>
      <small>${nf0.format(total / 60)} horas en ${js.length} juegos${anios.length ? ` · desde ${anios[anios.length - 1]}` : ''}</small>
      <span class="num-abrir-f">${icono('flecha')}</span></button>
    <div class="num-cuerpo${abierto ? ' abierto' : ''}"><div class="num-dentro">
      <div class="num-filtro">
        <button type="button" class="num-anio-caja" data-num-anios aria-expanded="${!!estado.numAnios}" title="Elegir el año">
          <b>${sel === 'total' ? 'Total' : sel}</b><small>${cuantos(sel)} juegos</small><span>${icono('flecha')}</span></button>
        ${estado.numAnios ? `<ol class="num-anios" aria-label="Elegir el año">${['total', ...anios].map(a => `<li><button type="button" data-num-anio="${a}" aria-pressed="${a === sel}">${a === 'total' ? 'Total' : a}<small>${cuantos(a)} juegos</small></button></li>`).join('')}
          ${numerosAnios ? '' : `<li class="num-cargando">${icono('recargar').replace('<svg', '<svg class="girar"')} Buscando tus años…</li>`}</ol>` : ''}
      </div>
      <div class="num-vista${animar ? '' : ' entra'}" id="num-vista">${sel === 'total' || !numerosAnios?.[sel] ? vistaTotal(js, total) : vistaAnio(sel)}</div>
    </div></div>`;
  if (abierto && animar) animarNumeros();
}

function vistaTotal(js, total) {
  const top = [...js].sort((a, b) => b.minutos - a.minutos);
  const anio = new Date().getFullYear(), inicioAnio = new Date(anio, 0, 1) / 1000;
  const esteAnio = js.filter(j => (j.ultima_vez || 0) >= inicioAnio);
  const delAnio = [...esteAnio].sort((a, b) => b.minutos - a.minutos)[0];
  const olvidados = estado.juegos.filter(j => j.instalado && j.ultima_vez && Date.now() / 1000 - j.ultima_vez > 90 * 86400)
    .sort((a, b) => a.ultima_vez - b.ultima_vez).slice(0, 5);
  const meses = (numerosMeses || []).filter(m => m.minutos > 0);
  const nombre = id => juegoPorId(id)?.nombre || id;
  const mesLargo = m => new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  return `${guiaPasos('replay')}<div class="num-tiles">
      ${tileNum(nf0.format(total / 60), 'horas jugadas en total', `en ${js.length} juegos`, 0)}
      ${tileNum(esc(top[0].nombre), 'el que más jugaste', horas(top[0].minutos), 1)}
      ${delAnio ? tileNum(esc(delAnio.nombre), `tu juego de ${anio}`, `de los ${esteAnio.length} que tocaste este año, el de más horas`, 2) : ''}
      ${tileNum(String(esteAnio.length), `juegos que tocaste en ${anio}`, '', 3)}
    </div>
    <div class="num-grilla">
      <section><h3>Lo que más jugaste</h3>${barrasNumeros(top.slice(0, 8).map(j => ({ id: j.id, etq: esc(j.nombre), v: j.minutos, val: horas(j.minutos), titulo: `${j.nombre}: ${horas(j.minutos)}` })), top[0].minutos)}</section>
      <section><h3>Por mes</h3>${meses.length ? barrasNumeros(meses.slice(-6).reverse().map(m => {
        const mas = Object.entries(m.juegos).sort((a, b) => b[1] - a[1])[0];
        return { etq: mesLargo(m.mes), v: m.minutos, val: horas(m.minutos), titulo: mas ? `Lo que más jugaste: ${nombre(mas[0])} (${horas(mas[1])})` : '' };
      }), Math.max(...meses.map(m => m.minutos), 1)) : '<p class="nota">Las horas de cada mes se anotan desde el 16 de diciembre de 2026: en unas semanas aparecen acá.</p>'}
      ${olvidados.length ? `<h3>Hace mucho que no tocás</h3><ul class="num-olvidados">${olvidados.map(j => `<li><button type="button" class="enlace" data-ficha="${esc(j.id)}">${esc(j.nombre)}</button><small>${haceCuanto(j.ultima_vez)}</small></li>`).join('')}</ul>` : ''}</section>
    </div>`;
}

// un año: lo que dicen tus logros de Steam, tus capturas y la ultima vez que jugaste (las horas, solo si Save Room ya las anotaba)
function vistaAnio(a) {
  const d = numerosAnios[a], filas = Object.entries(d.juegos).map(([id, x]) => ({ id, ...x, nombre: juegoPorId(id)?.nombre || id,
    puntos: x.logros * 2 + x.capturas + x.minutos / 30 + x.ultima * 3 }));
  filas.sort((p, q) => q.puntos - p.puntos);
  const logros = filas.reduce((s, x) => s + x.logros, 0), caps = filas.reduce((s, x) => s + x.capturas, 0), min = filas.reduce((s, x) => s + x.minutos, 0);
  const top = filas[0];
  const meses = MESES_CORTOS.map((m, i) => ({ m, ...(d.meses[String(i + 1).padStart(2, '0')] || { act: 0, min: 0 }) }));
  const rp = !!d.replay;   // con Steam Replay público, las barras son horas reales de Steam
  const maxMes = Math.max(1, ...meses.map(m => rp ? m.min : m.act));
  const detalle = x => [x.minutos ? horas(x.minutos) : '', x.logros ? `${x.logros} ${x.logros === 1 ? 'logro' : 'logros'}` : '', x.capturas ? `${x.capturas} ${x.capturas === 1 ? 'captura' : 'capturas'}` : '', !x.logros && !x.capturas && !x.minutos && x.ultima ? 'lo jugaste por última vez' : ''].filter(Boolean).join(' · ');
  return `<div class="num-tiles">
      ${tileNum(String(filas.length), 'juegos que tocaste', '', 0)}
      ${top ? tileNum(esc(top.nombre), 'tu juego del año', esc(detalle(top)), 1) : ''}
      ${tileNum(nf0.format(logros), 'logros desbloqueados', 'en Steam', 2)}
      ${rp ? tileNum(nf0.format(d.replay / 60), 'horas jugadas en Steam', 'según tu Steam Replay', 3) : min ? tileNum(nf0.format(min / 60), 'horas anotadas', 'desde el 16 de diciembre de 2026', 3) : caps ? tileNum(nf0.format(caps), 'capturas', 'sacadas en tus juegos', 3) : tileNum(String(meses.filter(m => m.act).length), 'meses con actividad', 'de 12', 3)}
    </div>
    <div class="num-grilla">
      <section><h3>Lo que más jugaste</h3>${barrasNumeros(filas.slice(0, 8).map(x => ({ id: x.id, etq: esc(x.nombre), v: x.puntos, val: detalle(x), titulo: `${x.nombre}: ${detalle(x)}` })), Math.max(1, top?.puntos || 1))}</section>
      <section><h3>Mes a mes</h3>
        <div class="num-meses">${meses.map((m, i) => `<span class="num-mes" style="--k:${i}" title="${rp ? horas(m.min) + ' en Steam' : `${m.act} logros y capturas${m.min ? ' · ' + horas(m.min) : ''}`}"><i style="--h:${(rp ? m.min : m.act) ? Math.max(6, Math.round((rp ? m.min : m.act) / maxMes * 100)) : 0}%"></i><small>${m.m}</small></span>`).join('')}</div>
        <p class="nota">${rp ? 'Las horas de Steam de este año salen de tu Steam Replay (las barras son horas por mes). Lo de las otras tiendas sale de tus logros, tus capturas y la última vez que jugaste cada juego.' : `Las horas de cada año no quedan guardadas en ningún lado: lo de este año sale de tus logros de Steam (con su fecha), tus capturas y la última vez que jugaste cada juego. Desde el 16 de diciembre de 2026, Save Room anota también las horas.`}</p>
      </section>
      ${!rp && +a >= 2022 ? `<p class="num-replay">¿Jugaste en Steam en ${a}? <button type="button" class="boton chico fantasma" data-replay-anio="${a}">Sumar las horas de ${a}</button><small>Se abre tu Steam Replay de ${a} en Steam: abajo de todo, ponelo visible para todos y volvé. Save Room lo lee solo.</small></p>` : ''}
    </div>`;
}

// al abrir o cambiar de año: las tarjetas suben y las barras crecen (sin movimiento si esta pedido)
function animarNumeros() {
  const v = $('#num-vista'); if (!v || MENOS_MOVIMIENTO) return;
  v.classList.remove('entra'); void v.offsetWidth;
  requestAnimationFrame(() => v.classList.add('entra'));
}

async function cargarNumeros() {
  try { numerosMeses = (await api('/api/estadisticas')).meses; } catch { numerosMeses = []; }
  pintarNumeros();
}
// Steam Replay de un año que todavia no es publico: se abre en Steam y, al volver a Save Room, se pregunta de nuevo
let replayEsperando = null;
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-replay-anio]'); if (!b) return;
  replayEsperando = b.dataset.replayAnio;
  api('/api/replay/abrir', { anio: +replayEsperando }).then(() => aviso(`Se abrió tu Replay de ${replayEsperando} en Steam. Ponelo visible para todos y volvé: lo leo solo.`, { ms: 8000 })).catch(fallo);
});
addEventListener('focus', async () => {
  if (!replayEsperando) return;
  const anio = replayEsperando;
  await new Promise(r => setTimeout(r, 1500));   // Steam tarda un toque en publicarlo
  try {
    const r = await api('/api/estadisticas?anios=1&replay=1');
    numerosAnios = r.anios;
    if (r.anios?.[anio]?.replay) { replayEsperando = null; estado.replay = true; aviso(`Listo: sumé tus horas de Steam de ${anio}.`); }
    pintarNumeros();
  } catch { }
});

async function cargarAnios() {
  if (numerosAnios) return;
  try { numerosAnios = (await api('/api/estadisticas?anios=1')).anios; } catch { numerosAnios = {}; }
  pintarNumeros();
}
