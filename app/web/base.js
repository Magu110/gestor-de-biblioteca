/* Gestor de biblioteca: la base de la pagina (estado, pedidos al servidor, formato y avisos). Habla con servidor.py (solo en esta PC).
   Los demas archivos se cargan despues, en el orden de index.html. */
'use strict';

const TOKEN = document.querySelector('meta[name=token]').content;
const MENOS_MOVIMIENTO = matchMedia('(prefers-reduced-motion: reduce)').matches;
// modo liviano (23/12): para PCs con poca memoria o pocos nucleos. El panel grande cambia de juego cada 15 s (no 9) y
// con un fundido simple (sin escalas, rebotes, sombras con filtro, desenfoques ni neblina); el logo sin el brillo
// periodico y, en el historico, el neon cada 7,8 s. Se prende solo con 4 GB o
// menos o 4 hilos o menos; la llave de Configuracion (localStorage.modoLiviano '1' o '0') manda sobre eso
const LIVIANO_SOLO = (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4;
let LIVIANO = localStorage.modoLiviano ? localStorage.modoLiviano === '1' : LIVIANO_SOLO;
document.documentElement.classList.toggle('liviano', LIVIANO);
// Fusión y NetGaming (beta) se pueden esconder de la barra desde Configuración
document.documentElement.classList.toggle('sin-beta', localStorage.ocultarBeta === '1');
function ponerSinBeta(si) {
  localStorage.ocultarBeta = si ? '1' : '0';
  document.documentElement.classList.toggle('sin-beta', si);
}
function ponerLiviano(si) {
  LIVIANO = si; localStorage.modoLiviano = si ? '1' : '0';
  document.documentElement.classList.toggle('liviano', si);
}
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const estado = { juegos: [], disco: null, sugerencias: [], midiendo: false, busqueda: '', ficha: null, pestana: 'resumen', mcVersion: null, mcFiltro: 'todos',
  opiniones: {}, ajustes: { opinionCorta: 140, estrellas: 7 }, editando: false, borrador: null,
  historico: false,   // siempre arranca apagado
  verAntes: false, ocultos: [], verOcultos: false, cuentaSteam: null };

/* ---------- servidor ---------- */
async function api(ruta, datos) {
  const op = { headers: { 'X-Token': TOKEN } };
  if (datos !== undefined) {
    op.method = 'POST';
    if (datos instanceof Blob) { op.body = datos; }
    else { op.body = JSON.stringify(datos); op.headers['Content-Type'] = 'application/json'; }
  }
  let r;
  try { r = await fetch(ruta, op); }
  catch { throw new Error('Save Room se cerró. Volvé a abrirlo desde el acceso directo.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Algo salió mal.');
  return j;
}

/* ---------- conexion ----------
   navigator.onLine solo dice si la placa de red esta prendida: el servidor prueba internet de verdad (/api/conexion).
   Se vuelve a preguntar cada minuto (cada 15 s sin conexion) y cuando Windows avisa un cambio. Lo que necesita internet
   lleva data-necesita-red: sin conexion queda gris y un toque solo muestra el aviso. Los demas escuchan el evento "conexion". */
const conexion = { en: navigator.onLine, sabido: false, reloj: 0 };
const enLinea = () => conexion.en;
async function revisarConexion(forzar = false) {
  clearTimeout(conexion.reloj);
  let en = navigator.onLine;
  if (en) {
    try { en = (await api('/api/conexion' + (forzar ? '?forzar=1' : ''))).en_linea; }
    catch { return; }   // el servidor se cerro: no hay nada que marcar
  }
  const cambio = conexion.sabido && en !== conexion.en, primera = !conexion.sabido;
  Object.assign(conexion, { en, sabido: true });
  document.body.classList.toggle('sin-conexion', !en);
  conexion.reloj = setTimeout(revisarConexion, en ? 60000 : 15000);
  if (cambio || (primera && !en)) dispatchEvent(new CustomEvent('conexion', { detail: { en, primera } }));
}
addEventListener('online', () => revisarConexion(true));
addEventListener('offline', () => revisarConexion(true));
document.addEventListener('visibilitychange', () => { if (!document.hidden) revisarConexion(); });
document.addEventListener('click', ev => {
  if (conexion.en) return;
  const b = ev.target.closest('[data-necesita-red]');
  if (b) { ev.stopPropagation(); ev.preventDefault(); aviso(b.dataset.necesitaRed || 'Sin conexión: esto necesita internet. Vuelve solo cuando haya.'); }
}, true);
document.body.classList.toggle('sin-conexion', !navigator.onLine);
revisarConexion();

/* ---------- formato ---------- */
const nf1 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
function peso(b) {
  if (!b) return '0 MB';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return (b >= 100 || i < 2 ? nf0 : nf1).format(b) + ' ' + u[i];
}
const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
function haceCuanto(seg) {
  if (!seg) return 'nunca';
  const d = (seg * 1000 - Date.now()) / 1000;
  const a = Math.abs(d);
  if (a < 3600) return rtf.format(Math.round(d / 60), 'minute');
  if (a < 86400) return rtf.format(Math.round(d / 3600), 'hour');
  if (a < 86400 * 30) return rtf.format(Math.round(d / 86400), 'day');
  if (a < 86400 * 365) return rtf.format(Math.round(d / (86400 * 30.4)), 'month');
  return rtf.format(Math.round(d / (86400 * 365)), 'year');
}
const fechaLarga = s => new Date(s * 1000).toLocaleString('es-AR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fechaCorta = s => new Date(s * 1000).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });
function horas(min) {
  if (!min) return null;
  if (min < 60) return `${min} min`;
  return nf0.format(min / 60) + (min < 120 ? ' hora' : ' horas');
}
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sinAcentos = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const icono = n => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const TIENDAS = { steam: 'Steam', xbox: 'Xbox', gog: 'GOG', epic: 'Epic Games', ea: 'EA', otra: 'Otra' };
const urlArte = (j, parte) => `/arte/${j.id}/${parte}?v=${j.arte[parte]}`;
const juegoPorId = id => estado.juegos.find(x => x.id === id) || estado.ocultos?.find(x => x.id === id)
  || (estado.ficha?.juego.id === id ? estado.ficha.juego : null);
const FUENTE_FECHA = { steam: 'según Steam', launcher: 'según el launcher', partidas: 'según tus partidas' };

function tono(nombre) {
  let h = 0;
  for (const c of nombre) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return 140 + (h % 160);   // verdes, azules y violetas
}
function imagenTapa(j, extra = '', diferida = true) {
  if (j.arte.portada) return `<div class="tapa-img" ${extra}><img src="${urlArte(j, 'portada')}" alt="" decoding="async" ${diferida ? 'loading="lazy"' : ''}></div>`;
  const ini = j.nombre.replace(/^(the|a)\s+/i, '')[0] || '?';
  return `<div class="tapa-img" ${extra}><div class="tapa-letras" style="--h:${tono(j.nombre)}" data-inicial="${esc(ini)}"><b>${esc(j.nombre)}</b></div></div>`;
}

/* ---------- opinion y estrellas ---------- */
const opinionDe = id => estado.opiniones[id] || null;
const esCorta = t => !!t && t.length <= estado.ajustes.opinionCorta;   // el limite se cambia en ajustes.json
const textoOpinion = t => esc(t).replace(/\n/g, '<br>');
function estrellas(n, { clase = '', todas = true, editable = false } = {}) {
  const max = estado.ajustes.estrellas;
  const lista = [];
  for (let i = 1; i <= max; i++) {
    if (!todas && i > n) break;
    const llena = i <= n ? ' llena' : '';
    lista.push(editable
      ? `<button type="button" class="estrella${llena}" data-estrella="${i}" style="--k:${i}" aria-label="${i} de ${max}" aria-pressed="${i <= n}">${icono('estrella')}</button>`
      : `<i class="estrella${llena}" style="--k:${i}">${icono('estrella')}</i>`);
  }
  const etiqueta = `${n} de ${max} estrellas`;
  return `<span class="estrellas ${clase}" ${editable ? `role="group" aria-label="Calificación: ${etiqueta}"` : `role="img" aria-label="${etiqueta}"`}>${lista.join('')}</span>`;
}

/* ---------- avisos y confirmaciones ---------- */
function aviso(texto, { error = false, accion = null, ms = 0 } = {}) {
  // 22/12: duran menos. Sin ms, segun el largo (unos 2,5 s uno corto, 5 s como mucho); los largos fijos, un tercio menos.
  // Los de 20 s o mas son "esto esta pasando" y se cierran solos al terminar: esos no se tocan.
  const lectura = Math.min(5000, Math.max(2200, 1500 + texto.length * 45));
  ms = !ms ? lectura : ms >= 20000 ? ms : Math.max(lectura, Math.round(ms * .65));
  if (error) ms = Math.max(ms, Math.min(7000, 3500 + texto.length * 40));
  const el = document.createElement('div');
  // el icono dice de que se trata: error, algo que esta pasando (termina en "…") o listo
  const tipo = error ? 'error' : /…$/.test(texto) ? 'curso' : 'ok';
  const ico = tipo === 'error' ? icono('aviso') : tipo === 'curso' ? icono('recargar').replace('<svg', '<svg class="girar"') : icono('ok');
  el.className = 'aviso ' + tipo;
  el.setAttribute('role', error ? 'alert' : 'status');
  el.style.setProperty('--dura', ms + 'ms');
  el.innerHTML = `<i class="aviso-ico" aria-hidden="true">${ico}</i><span>${esc(texto)}</span>`;
  if (accion) {
    const b = document.createElement('button');
    b.textContent = accion.texto;
    b.onclick = () => { quitar(); accion.fn(); };
    el.append(b);
  }
  $('#avisos').append(el);
  const quitar = () => { el.classList.add('saliendo'); setTimeout(() => el.remove(), 250); };
  setTimeout(quitar, ms);
}
const fallo = e => aviso(e.message, { error: true });

function confirmar(titulo, texto, boton, peligro = false) {
  const d = $('#confirmar');
  $('#confirmar-titulo').textContent = titulo;
  $('#confirmar-texto').textContent = texto;
  const si = $('#confirmar-si');
  si.textContent = boton;
  si.className = 'boton' + (peligro ? ' peligro' : '');
  d.returnValue = '';
  d.showModal();
  return new Promise(res => d.addEventListener('close', () => res(d.returnValue === 'si'), { once: true }));
}

async function ocupado(boton, fn) {
  if (boton) boton.disabled = true;
  try { return await fn(); }
  catch (e) { fallo(e); }
  finally { if (boton) boton.disabled = false; }
}

/* Tocar afuera de un panel lo cierra (Actualizaciones, Liberar espacio, la paleta, la galeria...). Cuenta solo si el clic
   empieza y termina afuera del recuadro, para que seleccionar texto y soltar afuera no lo cierre. Los avisos de confirmar
   y el formulario de Agregar un juego no se cierran asi: ahi un clic suelto podria perder lo elegido o lo escrito. */
(() => {
  const afuera = (d, ev) => { const r = d.getBoundingClientRect(); return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom; };
  const sePuede = d => d instanceof HTMLDialogElement && d.open && (!d.classList.contains('confirmar') || d.id === 'tiendas');
  let empezo = null;
  document.addEventListener('pointerdown', ev => { const d = ev.target; empezo = sePuede(d) && afuera(d, ev) ? d : null; }, true);
  document.addEventListener('click', ev => {
    const d = ev.target;
    if (d === empezo && sePuede(d) && afuera(d, ev) && ev.detail) d.close();
    empezo = null;
  }, true);
})();

/* Una portada que no carga (por ejemplo, se pidio mientras Save Room todavia la estaba bajando) se reintenta una vez a los
   2 s; si vuelve a fallar, queda la portada de letras con el nombre, en vez del cuadrado roto. */
document.addEventListener('error', ev => {
  const img = ev.target;
  if (!(img instanceof HTMLImageElement) || !img.closest('.tapa-img')) return;
  if (!img.dataset.reintento) {
    img.dataset.reintento = '1';
    setTimeout(() => { img.src = img.src.replace(/([?&])r=\d+&?/, '$1') + (img.src.includes('?') ? '&' : '?') + 'r=' + Date.now(); }, 2000);
    return;
  }
  const caja = img.closest('.tapa-img'), li = img.closest('[data-id]');
  const nombre = li ? (juegoPorId(li.dataset.id)?.nombre || '') : '';
  if (!nombre) return;
  const ini = nombre.replace(/^(the|a)\s+/i, '')[0] || '?';
  img.replaceWith(Object.assign(document.createElement('div'), { className: 'tapa-letras', innerHTML: `<b>${esc(nombre)}</b>` }));
  const l = caja.querySelector('.tapa-letras'); l.style.setProperty('--h', tono(nombre)); l.dataset.inicial = ini;
}, true);
