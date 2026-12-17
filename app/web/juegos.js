/* Gestor de biblioteca: los estantes de juegos, el destacado que rota, el modo historico y el buscador. */
'use strict';

/* ---------- pantalla principal ---------- */
async function cargar(refrescar = false, primera = false) {
  try {
    const d = await api('/api/juegos' + (refrescar ? '?refrescar=1' : ''));
    Object.assign(estado, { juegos: d.juegos.filter(j => !j.oculto), ocultos: d.juegos.filter(j => j.oculto), cuentaSteam: d.cuenta_steam, disco: d.disco, sugerencias: d.sugerencias, midiendo: d.midiendo, opiniones: d.opiniones || {}, ajustes: d.ajustes || estado.ajustes });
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
function reacomodar() {   // al cambiar filtro u orden, los estantes se reacomodan con una entrada suave
  if (MENOS_MOVIMIENTO) return;
  const m = document.querySelector('main'); m.classList.remove('reacomodar'); void m.offsetWidth; m.classList.add('reacomodar');
  clearTimeout(m._r); m._r = setTimeout(() => m.classList.remove('reacomodar'), 1400);
}
const ordenar = l => l.sort((a, b) => ORDENES[estado.orden](a, b) || a.nombre.localeCompare(b.nombre));
const HACE_MUCHO = 90 * 86400;   // "sin jugar hace mucho": mas de 3 meses
function pasaFiltro(li) {
  const f = estado.filtro;
  if (f === 'mods') return li.dataset.mods === '1';
  if (f === 'olvidados') return Date.now() / 1000 - (+li.dataset.ultima || 0) > HACE_MUCHO;
  return true;
}
function pintarControlesEstante() {
  $$('[data-filtro-estante]').forEach(b => b.setAttribute('aria-pressed', b.dataset.filtroEstante === estado.filtro));
  $('#orden-estante').value = estado.orden;
}

function pintar(animar) {
  const inst = ordenar(estado.juegos.filter(j => j.instalado));
  const desi = ordenar(estado.juegos.filter(j => !j.instalado && !j.solo_steam));
  const antes = estado.juegos.filter(j => j.solo_steam).sort((a, b) => (b.minutos || 0) - (a.minutos || 0) || a.nombre.localeCompare(b.nombre));
  document.body.classList.toggle('repartir', animar && !MENOS_MOVIMIENTO);
  ponerDestacados(inst);
  pintarDisco(inst);
  pintarSugerencias();

  const medir = estado.midiendo ? ' (midiendo…)' : '';
  $('#d-instalados').textContent = `${inst.length} juegos, ${peso(inst.reduce((s, j) => s + (j.bytes || 0), 0))}${medir}`;
  $('#d-desinstalados').textContent = `${desi.length} juegos. Sus partidas siguen guardadas: si los reinstalás, las encuentran solas.`;

  // solo se rehace lo que cambio: si no, mientras mide pesos se redibujaba todo cada 3,5 s y se perdian clics
  poner($('#instalados'), inst.map((j, i) => tapa(j, i)).join(''));
  poner($('#desinstalados'), desi.map((j, i) => tapa(j, i + inst.length)).join(''));
  // "Jugaste antes": se ven los primeros 18; el resto aparece con el boton o al buscar
  const ANTES_VISIBLES = Infinity;   // reemplazado por limitarFilas (dos filas por estante)
  poner($('#antes'), antes.map((j, i) => tapa(j, i + inst.length + desi.length, i >= ANTES_VISIBLES)).join(''));
  $('#d-antes').textContent = `${antes.length} juegos que jugaste en Steam y no dejaron nada en esta PC.`;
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

function tapa(j, i, extra = false) {
  const nMods = j.mods.filter(m => m.id !== 'workshop' && m.existe && !m.soloVer).length;
  let meta;
  if (j.instalado) meta = `${j.bytes ? peso(j.bytes) : '…'}, ${haceCuanto(j.ultima_vez)}`;
  else if (j.restos && j.bytes_restos > 10 * 2 ** 20) meta = `<span class="resto">Quedan restos: ${j.bytes_restos ? peso(j.bytes_restos) : '…'}</span>`;
  else if (j.solo_steam) meta = [horas(j.minutos), j.ultima_vez ? `jugado ${haceCuanto(j.ultima_vez)}` : ''].filter(Boolean).join(', ') || 'En tu biblioteca de Steam';
  else meta = j.ultima_vez ? `Jugado ${haceCuanto(j.ultima_vez)}` : 'Partidas guardadas';
  const giro = ((i * 7) % 5) - 2;
  return `<li class="tapa${extra ? ' extra' : ''}" style="--i:${Math.min(i, 30)};--giro:${giro}" data-nombre="${esc(sinAcentos(j.nombre))}" data-mods="${nMods ? 1 : 0}" data-ultima="${j.ultima_vez || 0}">
    <button type="button" data-ficha="${j.id}" aria-label="${esc(j.nombre)}: ver ficha">
      ${imagenTapa(j, `data-tapa="${j.id}"`)}
      ${nMods ? `<span class="sello">${icono('caja')} Mods</span>` : ''}
      ${opinionDe(j.id)?.estrellas ? estrellas(opinionDe(j.id).estrellas, { clase: 'tapa-estrellas', todas: false }) : ''}
      <span class="tapa-nombre">${esc(j.nombre)}</span>
      <span class="tapa-meta">${meta}</span>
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
      <div class="dato" style="--k:0"><b>${esc(haceCuanto(j.ultima_vez))}</b><span>última vez, ${FUENTE_FECHA[j.origen_fecha] || ''}</span></div>
      ${h ? `<div class="dato" style="--k:1"><b>${h}</b><span>${{ partidas: 'jugadas, según tus partidas', logs: 'jugadas, según los registros del juego', gog: 'jugadas, según GOG Galaxy' }[j.origen_horas] || 'jugadas en total'}</span></div>` : ''}
      ${j.instalado ? `<div class="dato" style="--k:2"><b>${j.bytes ? peso(j.bytes) : '…'}</b><span>ocupa en el disco</span></div>` : `<div class="dato" style="--k:2"><b>Sin instalar</b><span>${j.solo_steam ? 'está en tu biblioteca de Steam' : 'quedan sus partidas'}</span></div>`}`;
  const puntos = rot.ids.length > 1 ? rot.ids.map((id, k) => {
    const x = estado.juegos.find(y => y.id === id);
    return `<button class="punto" data-rotar="${k}" aria-label="Mostrar ${esc(x?.nombre || '')}"${k === rot.i ? ' aria-current="true"' : ''}></button>`;
  }).join('') : '';
  const clave = rot.ids.join(',') + '|' + rot.i + '|' + j.instalado + '|' + cita;

  // mismo juego: solo se ponen al dia los numeros, sin volver a cargar la imagen ni las animaciones
  if (el._clave === clave && $('.datos', el)) { poner($('.datos', el), datos); return; }
  const habia = el._clave && $('.fondo', el);
  el._clave = clave; el._html = null;

  if (!habia) el.innerHTML = '<div class="rotacion"><span class="puntos"></span><span class="motivo"></span></div>';
  const rotacion = $('.rotacion', el);
  const caja = $('.puntos', rotacion);
  if (caja.children.length === rot.ids.length && rot.ids.length > 1) {
    // mismos puntos: el activo se estira con una transicion en vez de rehacerlos
    [...caja.children].forEach((b, k) => { if (k === rot.i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  } else caja.innerHTML = puntos;
  rotacion.querySelector('.motivo').outerHTML = `<span class="motivo">${estado.historico ? motivoHistorico(j) : motivo(j, rot.i)}</span>`;

  $$(':scope > :not(.fondo):not(.rotacion)', el).forEach(n => n.remove());
  const viejos = $$('.fondo', el);
  rotacion.insertAdjacentHTML('beforebegin', fondo);
  if (viejos.length) {
    rotacion.previousElementSibling.classList.add('entra');   // el fondo nuevo entra fundiendose sobre el anterior
    setTimeout(() => viejos.forEach(v => v.remove()), 1300);
  }
  rotacion.insertAdjacentHTML('afterend', `${cita}${titulo}
    <div class="datos">${datos}</div>
    <div class="acciones">
      ${botonJugar(j)}
      <button class="boton fantasma grande" data-ficha="${j.id}">Ver ficha</button>
    </div>`);
  el.classList.remove('entrando'); void el.offsetWidth; el.classList.add('entrando');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('entrando'), 1400);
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
    const ids = elegirDestacados(inst).map(j => j.id);
    const venia = rot.modo === 'historico';
    rot.ids = ids;
    rot.i = venia ? 0 : Math.max(0, ids.indexOf(actual));
    if (ids[0] !== rot.ultimo) { rot.ultimo = ids[0]; rot.i = 0; }   // jugaste otro: vuelve a mostrar ese
    rot.modo = 'normal';
  }
  pintarDestacado();
  programarRotacion();
}

/* ---------- modo historico: tus 10 juegos con mas horas y los que mejor valoraste, mezclados al azar ---------- */
const HISTORICO_MAX = 15;
const topHoras = () => estado.juegos.filter(j => j.minutos > 0).sort((a, b) => b.minutos - a.minutos).slice(0, HISTORICO_MAX);
const topeEstrellas = () => Math.ceil((estado.ajustes.estrellas || 7) * .7);   // con 7 estrellas: 5 o mas

function elegirHistoricos() {
  const valorados = estado.juegos.filter(j => (opinionDe(j.id)?.estrellas || 0) >= topeEstrellas())
    .sort((a, b) => opinionDe(b.id).estrellas - opinionDe(a.id).estrellas);
  // hasta 15: entran todos los bien valorados y se completa con los de mas horas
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
  mostrarModo(true);
  ponerDestacados(estado.juegos.filter(j => j.instalado));
}

function mostrarModo(ola) {
  const b = $('#btn-historico');
  b.setAttribute('aria-pressed', estado.historico);
  b.classList.toggle('historico', estado.historico);
  $('#marca-modo').hidden = !estado.historico;
  if (ola && !MENOS_MOVIMIENTO) { b.classList.remove('ola'); void b.offsetWidth; b.classList.add('ola'); setTimeout(() => b.classList.remove('ola'), 1100); }
}

const ROTAR_RAPIDO_MS = 5500;   // modo historico: los que no tienen opinion escrita pasan mas rapido

function programarRotacion() {
  clearTimeout(rot.t);
  if (rot.ids.length < 2 || MENOS_MOVIMIENTO) return;
  const ms = rot.modo === 'historico' && !opinionDe(rot.ids[rot.i])?.texto ? ROTAR_RAPIDO_MS : ROTAR_MS;
  rot.t = setTimeout(() => rotar(rot.i + 1), ms);
}

async function rotar(i, manual = false) {
  const el = $('#destacado');
  const foco = document.activeElement;
  const leyendo = $('.opinion-destacada:hover, .acciones:hover', el);   // si estas leyendo la opinion o por tocar un boton, espera
  const quieto = document.hidden || !rot.visible || leyendo || (el.contains(foco) && !foco.classList.contains('punto')) || !$('#ficha').hidden;
  if (!manual && quieto) { programarRotacion(); return; }   // no cambia mientras lo estas mirando de cerca o no se ve
  i = (i + rot.ids.length) % rot.ids.length;
  const j = estado.juegos.find(x => x.id === rot.ids[i]);
  // se carga la imagen antes de cambiar, para que el fundido sea parejo
  // se cargan fondo y logo antes de cambiar, para que el fundido sea parejo y el logo no aparezca tarde
  await Promise.all(['fondo', 'logo'].filter(t => j?.arte[t]).map(t => { const img = new Image(); img.src = urlArte(j, t); return img.decode().catch(() => {}); }));
  // lo de adelante (logo, numeros, botones) se va suave antes de poner lo nuevo, en vez de desaparecer de golpe
  if (!MENOS_MOVIMIENTO) { el.classList.add('cambiando'); await new Promise(r => setTimeout(r, 260)); el.classList.remove('cambiando'); }
  rot.i = i;
  pintarDestacado();
  programarRotacion();
}
// fondos de pantalla: el lugar ya esta; la ventana llega con el item 11 de PENDIENTES
new IntersectionObserver(([e]) => { rot.visible = e.isIntersecting; }).observe($('#destacado'));

/* ---------- dos filas por estante; el resto, detras de "Mostrar los N restantes" ---------- */
const abiertos = new Set();
function limitarFilas() {
  const buscando = !!estado.busqueda.trim();
  $$('.estante-fila').forEach(fila => {
    const sec = fila.closest('.estante');
    if (!sec || sec.id === 'estante-ocultos') return;
    let btn = sec.querySelector('.mas-filas');
    if (!btn) { btn = document.createElement('button'); btn.type = 'button'; btn.className = 'boton fantasma mas-antes mas-filas'; fila.after(btn);
      btn.addEventListener('click', () => { abiertos.has(fila.id) ? abiertos.delete(fila.id) : abiertos.add(fila.id); limitarFilas(); if (!abiertos.has(fila.id)) sec.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }); }
    const cols = getComputedStyle(fila).gridTemplateColumns.split(' ').length || 1;
    const max = cols * 2;
    const vis = $$('.tapa:not([hidden])', fila);
    const abierto = buscando || abiertos.has(fila.id);
    vis.forEach((li, k) => li.classList.toggle('sobra', !abierto && k >= max));
    btn.hidden = buscando || vis.length <= max;
    btn.textContent = abiertos.has(fila.id) ? 'Mostrar menos' : `Mostrar los ${vis.length - max} restantes`;
  });
}
let filasT; addEventListener('resize', () => { clearTimeout(filasT); filasT = setTimeout(limitarFilas, 150); });

function filtrar() {
  const q = sinAcentos(estado.busqueda.trim());
  document.body.classList.toggle('buscando', !!q);
  let visibles = 0;
  $$('.estante .tapa').forEach(li => { const ok = q ? coincide(li.dataset.nombre, q) : pasaFiltro(li); li.hidden = !ok; visibles += ok; });
  $('#sin-resultados').hidden = !q || visibles > 0;
  $('#sin-filtro').hidden = !!q || visibles > 0;
  requestAnimationFrame(limitarFilas);
  $$('.estante').forEach(s => {
    if (s.id === 'estante-ocultos') return;   // ese lo maneja su propio boton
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
  if (q.length < 3 || !navigator.onLine || res.online.q === q) return;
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
  }).join('') + (res.online.q !== q && q.length >= 3 && navigator.onLine ? '<li class="res-vacio res-buscando">Buscando en YouTube y Spotify…</li>' : '')
    : (q.length >= 3 && navigator.onLine && res.online.q !== q ? '<li class="res-vacio">Buscando también en YouTube y Spotify…</li>' : '<li class="res-vacio">Nada con ese nombre.</li>');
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
let numerosMeses = null;
function barrasNumeros(filas, max) {
  // barras finas de un solo color (un solo dato: horas), con el valor al lado y el detalle al pasar el mouse
  return `<ol class="num-barras">${filas.map(f => `<li title="${esc(f.titulo)}"><span class="num-etq">${f.etq}</span>
    <span class="num-pista"><i style="--w:${Math.max(2, Math.round(f.v / max * 100))}%"></i></span><span class="num-val">${esc(f.val)}</span></li>`).join('')}</ol>`;
}
function pintarNumeros() {
  const caja = $('#numeros'); if (!caja) return;
  const js = estado.juegos.filter(j => j.minutos > 0);
  if (!js.length) { caja.innerHTML = '<p class="vacio-mods">Todavía no hay horas anotadas.</p>'; return; }
  const total = js.reduce((s, j) => s + j.minutos, 0);
  const top = [...js].sort((a, b) => b.minutos - a.minutos);
  const anio = new Date().getFullYear(), inicioAnio = new Date(anio, 0, 1) / 1000;
  const esteAnio = js.filter(j => (j.ultima_vez || 0) >= inicioAnio);
  const delAnio = [...esteAnio].sort((a, b) => b.minutos - a.minutos)[0];
  const olvidados = estado.juegos.filter(j => j.instalado && j.ultima_vez && Date.now() / 1000 - j.ultima_vez > 90 * 86400)
    .sort((a, b) => a.ultima_vez - b.ultima_vez).slice(0, 5);
  const tile = (n, t, sub = '') => `<div class="num-tile"><b>${n}</b><span>${t}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const meses = numerosMeses || [];
  const nombre = id => estado.juegos.find(j => j.id === id)?.nombre || id;
  const mesLargo = m => new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  caja.innerHTML = `<div class="num-tiles">
      ${tile(nf0.format(total / 60), 'horas jugadas en total', `en ${js.length} juegos`)}
      ${tile(esc(top[0].nombre), 'el que más jugaste', horas(top[0].minutos))}
      ${delAnio ? tile(esc(delAnio.nombre), `tu juego de ${anio}`, `de los ${esteAnio.length} que tocaste este año, el de más horas`) : ''}
      ${tile(String(esteAnio.length), `juegos que tocaste en ${anio}`)}
    </div>
    <div class="num-grilla">
      <section><h3>Lo que más jugaste</h3>${barrasNumeros(top.slice(0, 8).map(j => ({ etq: esc(j.nombre), v: j.minutos, val: horas(j.minutos), titulo: `${j.nombre}: ${horas(j.minutos)}` })), top[0].minutos)}</section>
      <section><h3>Por mes</h3>${meses.length ? barrasNumeros(meses.slice(-6).reverse().map(m => {
        const mas = Object.entries(m.juegos).sort((a, b) => b[1] - a[1])[0];
        return { etq: mesLargo(m.mes), v: m.minutos, val: horas(m.minutos) || '0', titulo: mas ? `Lo que más jugaste: ${nombre(mas[0])} (${horas(mas[1])})` : 'Sin horas ese mes' };
      }), Math.max(...meses.map(m => m.minutos), 1)) : '<p class="nota">Las horas por mes se empiezan a anotar desde el 16 de diciembre de 2026: en unas semanas aparecen acá.</p>'}
      ${olvidados.length ? `<h3>Hace mucho que no tocás</h3><ul class="num-olvidados">${olvidados.map(j => `<li><button type="button" class="enlace" data-ficha="${esc(j.id)}">${esc(j.nombre)}</button><small>${haceCuanto(j.ultima_vez)}</small></li>`).join('')}</ul>` : ''}</section>
    </div>`;
}
async function cargarNumeros() {
  try { numerosMeses = (await api('/api/estadisticas')).meses; } catch { numerosMeses = []; }
  pintarNumeros();
}
