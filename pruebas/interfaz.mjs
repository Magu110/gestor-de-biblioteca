// Prueba de la interfaz (red de seguridad para la limpieza). Node 24, sin dependencias: habla con Edge por CDP (WebSocket nativo).
//
//   node pruebas/interfaz.mjs --linea-base      guarda capturas y huellas en pruebas/salida/linea-base/interfaz/
//                                               (siempre con el codigo ORIGINAL de 346ca12, ver pruebas/original.py)
//   node pruebas/interfaz.mjs                   compara el codigo de hoy contra la linea base (errores JS, huella del DOM y capturas pixel a pixel)
//   node pruebas/interfaz.mjs --original        compara, pero levantando el codigo original (para ver que la prueba es estable)
//   node pruebas/interfaz.mjs --linea-base --codigo-actual   linea base con el codigo de hoy (solo si un cambio es a proposito)
//   node pruebas/interfaz.mjs --puerto 47905    puerto del servidor de prueba (47904-47906); el de Edge es ese + 3
//   node pruebas/interfaz.mjs --umbral 0.1      porcentaje de pixeles distintos que se tolera por captura (por defecto 0.1)
//   node pruebas/interfaz.mjs --solo ficha      corre solo los pasos cuyo nombre contenga ese texto (para depurar; no compara el resto)
//
// Edge headless, sin sonido (--mute-audio), con un perfil temporal propio que se borra al final. Levanta su propio servidor.
// Para que dos corridas den lo mismo: hora fija (la de la linea base), Math.random con semilla, rotacion del destacado quieta,
// movimiento reducido (salvo en la intro, que se congela en momentos fijos), la musica en pausa al principio del tema,
// el espacio libre del disco fijo, y Spotify como "no conectado" (asi no se toca la cuenta).
// Ningun POST con efecto llega al servidor: se cortan todos salvo /api/latido y /api/adios (y se anotan).
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SALIDA = path.join(RAIZ, 'pruebas', 'salida', 'interfaz');
const BASE = path.join(RAIZ, 'pruebas', 'salida', 'linea-base', 'interfaz');
const args = process.argv.slice(2);
const opcion = (n, def) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : def; };
const LINEA_BASE = args.includes('--linea-base');
const ORIGINAL = (args.includes('--original') || LINEA_BASE) && !args.includes('--codigo-actual');
const UMBRAL = parseFloat(opcion('--umbral', '0.1'));   // % de pixeles distintos
const SOLO = opcion('--solo', null);
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(p => fs.existsSync(p));
const dormir = ms => new Promise(r => setTimeout(r, ms));

// clases que solo estan un instante (entradas y salidas): no cuentan en la huella
const CLASES_DE_PASO = new Set(['entrando', 'cambiando', 'reacomodar', 'entra', 'sale', 'saliendo', 'cambia', 'fuera', 'abriendo', 'cerrando']);

/* ---------- PNG: leer y escribir (zlib de Node) ---------- */
const TABLA_CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = b => { let c = 0xFFFFFFFF; for (const x of b) c = TABLA_CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function leerPNG(buf) {
  let p = 8, w = 0, h = 0, prof = 0, tipo = 0, entrelazado = 0; const idat = [];
  while (p < buf.length) {
    const largo = buf.readUInt32BE(p), nombre = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + largo);
    if (nombre === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); prof = d[8]; tipo = d[9]; entrelazado = d[12]; }
    else if (nombre === 'IDAT') idat.push(d);
    else if (nombre === 'IEND') break;
    p += 12 + largo;
  }
  if (prof !== 8 || entrelazado) throw new Error('PNG no soportado');
  const bpp = { 6: 4, 2: 3, 0: 1, 4: 2 }[tipo], fila = w * bpp, crudo = zlib.inflateSync(Buffer.concat(idat));
  const px = Buffer.alloc(fila * h);
  for (let y = 0; y < h; y++) {
    const f = crudo[y * (fila + 1)], ent = crudo.subarray(y * (fila + 1) + 1, (y + 1) * (fila + 1)), sal = px.subarray(y * fila, (y + 1) * fila), arr = y ? px.subarray((y - 1) * fila, y * fila) : null;
    for (let x = 0; x < fila; x++) {
      const a = x >= bpp ? sal[x - bpp] : 0, b = arr ? arr[x] : 0, c = arr && x >= bpp ? arr[x - bpp] : 0;
      let v = ent[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      sal[x] = v & 255;
    }
  }
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    if (bpp === 4) px.copy(rgba, i * 4, i * 4, i * 4 + 4);
    else if (bpp === 3) { rgba[i * 4] = px[i * 3]; rgba[i * 4 + 1] = px[i * 3 + 1]; rgba[i * 4 + 2] = px[i * 3 + 2]; rgba[i * 4 + 3] = 255; }
    else { const g = px[i * bpp]; rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = g; rgba[i * 4 + 3] = bpp === 2 ? px[i * 2 + 1] : 255; }
  }
  return { w, h, rgba };
}
function escribirPNG(w, h, rgba) {
  const crudo = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(crudo, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const trozo = (nombre, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const nd = Buffer.concat([Buffer.from(nombre, 'latin1'), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(nd)); return Buffer.concat([l, nd, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', ihdr), trozo('IDAT', zlib.deflateSync(crudo)), trozo('IEND', Buffer.alloc(0))]);
}
// pixeles que cambian mas de 24 (de 255) en algun canal; la imagen de diferencias es la base apagada con lo distinto en rojo
function compararPNG(a, b) {
  const A = leerPNG(a), B = leerPNG(b);
  if (A.w !== B.w || A.h !== B.h) return { porc: 100, nota: `tamaño ${A.w}x${A.h} -> ${B.w}x${B.h}` };
  const dif = Buffer.alloc(A.rgba.length); let n = 0;
  for (let i = 0; i < A.rgba.length; i += 4) {
    const d = Math.max(Math.abs(A.rgba[i] - B.rgba[i]), Math.abs(A.rgba[i + 1] - B.rgba[i + 1]), Math.abs(A.rgba[i + 2] - B.rgba[i + 2]));
    if (d > 24) { n++; dif[i] = 255; dif[i + 1] = 0; dif[i + 2] = 0; }
    else { const g = (A.rgba[i] + A.rgba[i + 1] + A.rgba[i + 2]) / 9; dif[i] = dif[i + 1] = dif[i + 2] = g; }
    dif[i + 3] = 255;
  }
  return { porc: n * 100 / (A.w * A.h), n, imagen: n ? escribirPNG(A.w, A.h, dif) : null };
}

/* ---------- puertos, servidor y Edge ---------- */
const libre = p => new Promise(r => { const s = net.createServer(); s.once('error', () => r(false)); s.listen(p, '127.0.0.1', () => s.close(() => r(true))); });
async function elegirPuerto() {
  const pedidos = opcion('--puerto', null) ? [+opcion('--puerto')] : [47904, 47905, 47906];
  for (const p of pedidos) if (await libre(p) && await libre(p + 3)) return p;
  throw new Error('No hay puertos libres (servidor 47904-47906 y Edge 47907-47909).');
}

let servidor = null, edge = null, perfil = null, ws = null;
const PREFIJO_PERFIL = 'gestor-pruebas-edge-';

// Si una corrida anterior murio de golpe (timeout, ventana cerrada, TerminateProcess), su Edge headless
// y su servidor quedaron vivos. Se barren aca: solo los Edge con NUESTRO prefijo de perfil cuyo proceso
// padre (el node que los lanzo) ya no existe, y despues sus perfiles temporales.
function barrerHuerfanos() {
  if (process.platform !== 'win32') return;
  try {
    execSync(`powershell -NoProfile -Command "$vivos = @{}; Get-Process | ForEach-Object { $vivos[$_.Id] = 1 }; Get-CimInstance Win32_Process -Filter \\"Name='msedge.exe'\\" | Where-Object { $_.CommandLine -like '*${PREFIJO_PERFIL}*' -and $_.CommandLine -notlike '*--type=*' -and -not $vivos[[int]$_.ParentProcessId] } | ForEach-Object { taskkill /PID $_.ProcessId /T /F | Out-Null }"`, { stdio: 'ignore' });
  } catch { }
  for (const n of fs.readdirSync(os.tmpdir()).filter(n => n.startsWith(PREFIJO_PERFIL))) {
    try { fs.rmSync(path.join(os.tmpdir(), n), { recursive: true, force: true }); } catch { }   // si esta en uso por otra corrida viva, falla y se deja
  }
}

// Vigia aparte: si este node muere sin pasar por limpiarTodo (en Windows matar al padre NO mata a los hijos),
// cierra el arbol de Edge y el servidor de prueba, y borra el perfil.
function vigiaDeHuerfanos() {
  if (process.platform !== 'win32' || !edge?.pid) return;
  // solo si el PID sigue siendo un msedge/python (por si Windows ya reuso el numero para otro programa)
  const pids = [[edge.pid, 'msedge'], [servidor?.pid, 'python']].filter(([p]) => p)
    .map(([p, n]) => `if ((Get-Process -Id ${p} -ErrorAction SilentlyContinue).ProcessName -like '${n}*') { taskkill /PID ${p} /T /F | Out-Null }`).join('; ');
  const cmd = `try { Wait-Process -Id ${process.pid} -ErrorAction Stop } catch { }; ${pids}; for ($i = 0; $i -lt 10 -and (Test-Path -LiteralPath '${perfil}'); $i++) { Start-Sleep -Milliseconds 700; Remove-Item -LiteralPath '${perfil}' -Recurse -Force -ErrorAction SilentlyContinue }`;
  const v = spawn('powershell', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', cmd], { detached: true, stdio: 'ignore', windowsHide: true });
  v.unref();
}

function limpiarTodo() {
  try { ws?.close(); } catch { }
  if (edge?.pid && process.platform === 'win32') {   // el arbol entero (browser, gpu, red, renderers...), no solo el padre
    try { execSync(`taskkill /PID ${edge.pid} /T /F`, { stdio: 'ignore' }); } catch { }
  }
  if (edge && perfil) {   // solo los Edge que usan MI perfil temporal
    const nombre = path.basename(perfil);
    try {
      execSync(`powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name='msedge.exe'\\" | Where-Object { $_.CommandLine -like '*${nombre}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"`, { stdio: 'ignore' });
    } catch { }
    for (let i = 0; i < 10; i++) { try { fs.rmSync(perfil, { recursive: true, force: true }); break; } catch { execSync('powershell -NoProfile -Command "Start-Sleep -Milliseconds 300"'); } }
  }
  if (servidor) { try { servidor.kill(); } catch { } servidor = null; }   // solo el proceso que lanzo esta prueba
}
process.on('exit', limpiarTodo);
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(s, () => { limpiarTodo(); process.exit(130); });
process.on('uncaughtException', e => { console.error('ERROR:', e.stack || e.message); limpiarTodo(); process.exit(2); });

/* ---------- CDP ---------- */
let id = 0; const pend = new Map(), oyentes = [];
const cdp = (method, params = {}) => new Promise((ok, mal) => { const i = ++id; pend.set(i, m => m.error ? mal(new Error(method + ': ' + m.error.message)) : ok(m.result)); ws.send(JSON.stringify({ id: i, method, params })); });
async function ev(js) {
  const r = await cdp('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('evaluate: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text).slice(0, 400));
  return r.result.value;
}
async function esperar(js, ms = 15000, que = js) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) { if (await ev(js).catch(() => false)) return true; await dormir(100); }
  throw new Error('no paso a tiempo: ' + que.slice(0, 120));
}

/* ---------- lo que se inyecta en cada pagina ---------- */
const inyectado = fijo => `
(() => {
  // hora fija: empieza en la de la linea base y corre normal desde ahi
  const R = Date, t0 = R.now(), FIJO = ${fijo};
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(FIJO + (R.now() - t0)); } static now() { return FIJO + (R.now() - t0); } }
  window.Date = D;
  // azar con semilla (mulberry32)
  let s = 20261216;
  Math.random = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  // la intro se saca sola a los 3,3 s de respaldo (contados desde que arranca a prenderse): en la prueba se congela, asi que ese respaldo se apaga (queda el de animationend)
  { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => ms === 3300 ? 0 : st(f, ms, ...a); }
  // sin cursor titilando en los campos de texto
  document.addEventListener('DOMContentLoaded', () => { const e = document.createElement('style'); e.textContent = '*{caret-color:transparent!important}'; document.head.append(e); });
  // los avisos (cartelitos de abajo) duran unos segundos: se anotan aca para la huella, y cada paso espera a que se vayan
  window.__avisos = [];
  document.addEventListener('DOMContentLoaded', () => { const c = document.getElementById('avisos'); if (c) new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && window.__avisos.push((n.classList.contains('error') ? 'error: ' : '') + n.textContent)))).observe(c, { childList: true }); });
})();`;

// huella del DOM: lo que se ve y como esta armado, sin datos personales (nombres de juegos, discos y fondos se tapan)
const HUELLA = `(() => {
  const vis = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const pers = new Set();
  try {
    [...(estado.juegos || []), ...(estado.ocultos || [])].forEach(j => { pers.add(j.nombre); pers.add(j.id); });
    (estado.musica || []).forEach(d => { pers.add(d.nombre); pers.add(d.corto); pers.add(d.juego?.nombre); Object.values(d.formatos || {}).flat().forEach(t => { pers.add(t.titulo); pers.add(t.artista); }); });
    (estado.paraBajar || []).forEach(d => { pers.add(d.nombre); pers.add(d.corto); });
    (fnd.lista || []).forEach(f => pers.add(f.titulo));
    if (estado.cuentaSteam) pers.add(estado.cuentaSteam);
  } catch { }
  const lista = [...pers].filter(x => x && String(x).length > 2).map(String).sort((a, b) => b.length - a.length);
  const limpiar = s => {
    s = (s || '').replace(/\\s+/g, ' ').trim();
    for (const p of lista) if (s.includes(p)) s = s.split(p).join('«dato»');
    return s.replace(/[A-Za-z]:\\\\[^ ]*/g, '«ruta»').replace(/\\d+([.,]\\d+)?/g, '#');
  };
  const todos = [...document.body.querySelectorAll('*')].filter(vis);
  const clases = new Set(), textos = new Set();
  for (const el of todos) {
    el.classList.forEach(c => { if (!${JSON.stringify([...CLASES_DE_PASO])}.includes(c)) clases.add(c); });
    for (const a of ['title', 'aria-label', 'placeholder']) if (el.hasAttribute(a)) textos.add(a + ': ' + limpiar(el.getAttribute(a)));
    if (el.matches('button, [role=tab], h1, h2, h3, label, .chip, summary, legend, th, .vacio, .cargando') && el.textContent.length < 90) textos.add(el.tagName.toLowerCase() + ': ' + limpiar(el.textContent));
  }
  const n = sel => document.querySelectorAll(sel).length;
  const abierto = sel => { const e = document.querySelector(sel); return !!e && (e.tagName === 'DIALOG' ? e.open : !e.hidden); };
  return {
    html: [...document.documentElement.classList].sort(),
    abiertos: { ficha: abierto('#ficha'), musica: abierto('#musica'), fondos: abierto('#fondos'), pendientes: abierto('#pendientes'),
      confirmar: abierto('#confirmar'), visor: abierto('#visor'), tiendas: abierto('#tiendas'), intro: !!document.querySelector('#intro'),
      reproductor: abierto('#reproductor'), disquito: abierto('#btn-disquito'), resultados: abierto('#resultados') },
    musicaVista: document.querySelector('#musica')?.dataset.vista || null,
    conteos: { instalados: n('#instalados > li'), desinstalados: n('#desinstalados > li'), antes: n('#antes > li'), ocultos: n('#ocultos > li'),
      resultados: n('#resultados > li'), puntos: n('#destacado .punto'), pestanas: n('#ficha [data-pestana]'), fondos: n('#fondos .fondos-grilla > li'),
      intro: n('#intro *'), svgUse: n('use'), imagenes: [...document.images].filter(vis).length },
    pestanaActiva: limpiar(document.querySelector('#ficha [data-pestana][aria-selected="true"]')?.dataset.pestana || ''),
    clases: [...clases].sort(),
    textos: [...textos].sort(),
    avisosVistos: (window.__avisos || []).splice(0).map(limpiar),
    nodosVisibles: todos.length,
  };
})()`;

/* ---------- la corrida ---------- */
const errores = [], bloqueados = [], resultados = [];
let enVuelo = new Map(), ultimoMovimiento = Date.now(), fijo = Date.now(), discoFijo = null, spotifyFalso = null, pasoActual = 'arranque';

async function esperarQuieto(maxMs = 15000) {
  // red quieta 500 ms, letras cargadas, imagenes visibles completas
  const fin = Date.now() + maxMs;
  while (Date.now() < fin) {
    // un pedido que lleva mas de 8 s sin terminar quedo de una pagina anterior (o es un audio): no se espera
    for (const [k, v] of enVuelo) if (Date.now() - v.t > 8000) enVuelo.delete(k);
    if (enVuelo.size === 0 && Date.now() - ultimoMovimiento > 500) break;
    await dormir(100);
  }
  if (enVuelo.size && args.includes('--detalle') && Date.now() >= fin) console.log('    (sigue en vuelo: ' + [...enVuelo.values()].map(v => v.url.replace(/[?].*/, '')).join(', ') + ')');
  await esperar(`!document.querySelector('#avisos > *')`, 16000, 'avisos').catch(() => { });
  await ev(`document.fonts.ready.then(() => true)`);
  await esperar(`[...document.images].filter(i => { const r = i.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; }).every(i => i.complete)`, 10000, 'imagenes').catch(() => { });
  await ev(`Promise.all([...document.images].filter(i => i.complete && i.naturalWidth).map(i => i.decode().catch(() => { }))).then(() => true)`).catch(() => { });
  await dormir(250);
}
// lleva todo a su estado final: las animaciones que terminan, terminadas; las que no terminan (giros, latidos), quietas en el cuadro 0
const CONGELAR = `(() => { let n = 0; for (const a of document.getAnimations()) { try { const t = a.effect?.getComputedTiming?.(); if (t && t.endTime !== Infinity && isFinite(t.endTime)) a.finish(); else { a.pause(); a.currentTime = 0; } n++; } catch { } } return n; })()`;

async function paso(nombre, { clip = null, sinCongelar = false } = {}) {
  if (SOLO && !nombre.includes(SOLO)) return;
  await esperarQuieto();
  if (!sinCongelar) { await ev(CONGELAR); await dormir(120); await ev(CONGELAR); }
  await ev(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
  const huella = await ev(HUELLA);
  const foto = await cdp('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
  const png = Buffer.from(foto.data, 'base64');
  fs.writeFileSync(path.join(SALIDA, nombre + '.png'), png);
  const errs = errores.filter(e => e.paso === nombre || e.paso === pasoActual).length;
  resultados.push({ nombre, huella, png, errores: errs });
  console.log(`  paso ${nombre}${errs ? `  (${errs} errores JS)` : ''}`);
  pasoActual = nombre + '+';
}

async function cargarPagina(base, { menosMovimiento, intro, claro }) {
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: menosMovimiento ? 'reduce' : 'no-preference' }] });
  // el estado guardado del navegador se arma de cero en cada carga (asi no depende de lo que paso antes en la corrida)
  // los consejos de instalar la app y de la flechita salen una vez a los 2,5 s y duran 12 s: se dan por vistos (si no, caen o no en la captura segun el momento)
  await ev(`(() => { localStorage.clear(); sessionStorage.clear(); localStorage.ofertaApp = 3; localStorage.ofertaFlecha = 2; localStorage.bienvenidaVista = '1'; ${claro ? "localStorage.modoClaro = '1';" : ''} ${intro ? '' : 'sessionStorage.introVista = 1;'} return true; })()`);
  enVuelo.clear();   // lo que quedo pendiente de la pagina anterior ya no va a terminar
  await cdp('Page.navigate', { url: base + '/' });
  await esperar(`document.readyState !== 'loading' && typeof estado === 'object'`, 20000, 'carga de la pagina');
}
// espera a que la app este lista: juegos, destacado, estantes y musica; la musica queda en pausa al principio del tema
async function esperarApp() {
  await esperar(`estado.juegos.length > 0 && !!document.querySelector('#destacado .acciones') && document.querySelectorAll('#instalados > li').length > 0`, 60000, 'juegos en pantalla');
  await esperar(`!estado.midiendo`, 60000, 'midiendo');
  await ev(`(() => { clearTimeout(rot.t); window.programarRotacion = () => { }; return true; })()`);
  const m = await ev(`(async () => {
    const z = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 80 && !estado.musica; i++) await z(100);
    for (let i = 0; i < 40 && !rep.disco; i++) await z(100);
    if (!rep.disco) return 'sin musica sonando';
    for (let i = 0; i < 60 && audio.readyState < 1; i++) await z(100);
    audio.pause(); await z(600); audio.currentTime = 0; await z(200);
    esconderAnuncio(); await z(700);
    return audio.paused ? 'en pausa' : 'sigue sonando';
  })()`);
  return m;
}
const clic = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('no esta: ${sel.replace(/'/g, '')}'); e.click(); return true; })()`);
async function escribir(sel, texto) {
  await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.focus(); e.value = ''; e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  if (texto) await cdp('Input.insertText', { text: texto });
}
const tecla = async (key, code = key, kc = 27) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: kc }); };

async function recorrido(base) {
  // ---- la intro, con movimiento: se congela en momentos fijos ----
  // 23/12: la intro tiene dos tiempos (rx-va el logo, rx-abre lo demas, que arranca a los 1,35 s si no hay espera):
  // las de la apertura se corren 1350 ms, asi cada momento congelado es el mismo cuadro de siempre
  const congelarIntro = async t => {
    await ev(`(() => { const abre = new Set(['rx-barra', 'rx-prende', 'rx-apaga', 'rx-scan', 'rx-apaga-suave']); for (const a of document.getAnimations()) { const el = a.effect?.target; if ((a.animationName || '').startsWith('rx-') || (el && el.closest && el.closest('#intro'))) { a.pause(); a.currentTime = abre.has(a.animationName) ? ${t} - 1350 : ${t}; } } return true; })()`);
    await ev(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
  };
  const pararIntro = `(() => { for (const a of document.getAnimations()) { const el = a.effect?.target; if ((a.animationName || '').startsWith('rx-') || (el && el.closest && el.closest('#intro'))) a.pause(); } return true; })()`;
  const fuera = `(() => { for (const a of document.getAnimations()) { const el = a.effect?.target; if (!(a.animationName || '').startsWith('rx-') && !(el && el.closest && el.closest('#intro'))) { try { const t = a.effect.getComputedTiming(); if (isFinite(t.endTime)) a.finish(); else { a.pause(); a.currentTime = 0; } } catch { } } } return true; })()`;
  for (const claro of [false, true]) {
    if (SOLO && !'intro'.includes(SOLO) && !SOLO.includes('intro')) break;
    pasoActual = claro ? 'intro-claro' : 'intro';
    await cargarPagina(base, { menosMovimiento: false, intro: true, claro });
    await esperar(`document.documentElement.classList.contains('rx-abre')`, 30000, 'intro');   // 23/12: despues de la espera (si hubo), con todo cargado
    await ev(pararIntro);
    console.log('  musica:', await esperarApp());
    await esperarQuieto();
    for (const t of claro ? [2150] : [700, 1250, 2150]) {
      await ev(pararIntro); await ev(fuera); await congelarIntro(t);
      await paso(`intro${claro ? '-claro' : ''}-${t}`, { sinCongelar: true });
    }
    // sigue sola y se tiene que sacar cuando termina el fundido del fondo
    await ev(`(() => { for (const a of document.getAnimations()) { const el = a.effect?.target; if ((a.animationName || '').startsWith('rx-') || (el && el.closest && el.closest('#intro'))) a.play(); } return true; })()`);
    const seFue = await esperar(`!document.querySelector('#intro')`, 6000).then(() => true, () => false);
    resultados.push({ nombre: `intro${claro ? '-claro' : ''}-se-saca-sola`, huella: { seSaca: seFue }, png: null, errores: 0 });
    if (!claro) await paso('inicio-despues-de-la-intro');
  }
  // con movimiento reducido la intro se va enseguida
  if (!SOLO || 'intro'.includes(SOLO) || SOLO.includes('intro')) {
    pasoActual = 'intro-menos-movimiento';
    await cargarPagina(base, { menosMovimiento: true, intro: true, claro: false });
    const seFue = await esperar(`!document.querySelector('#intro')`, 3000).then(() => true, () => false);
    resultados.push({ nombre: 'intro-menos-movimiento-se-saca', huella: { seSaca: seFue }, png: null, errores: 0 });
  }

  // ---- el resto, sin intro y con movimiento reducido ----
  pasoActual = 'inicio';
  await cargarPagina(base, { menosMovimiento: true, intro: false, claro: false });
  console.log('  musica:', await esperarApp());
  await paso('inicio');
  await paso('encabezado', { clip: { x: 0, y: 0, width: 1500, height: 110 } });

  // destacado: el segundo y vuelta al primero
  if (await ev(`document.querySelectorAll('#destacado .punto').length > 1`)) {
    await clic('#destacado .punto[data-rotar="1"]'); await dormir(400);
    await paso('destacado-2');
    await clic('#destacado .punto[data-rotar="0"]'); await dormir(400);
  }
  // modo historico (toca la marca)
  await clic('#btn-historico'); await dormir(600);
  await paso('historico');
  await clic('#btn-historico'); await dormir(600);

  // estantes: se baja hasta cada uno
  for (const [n, sel] of [['estante-instalados', '#estante-instalados'], ['estante-desinstalados', '#t-desinstalados'], ['estante-antes', '#estante-antes']]) {
    if (!await ev(`!!document.querySelector('${sel}') && document.querySelector('${sel}').getClientRects().length > 0`)) continue;
    await ev(`(() => { const r = document.querySelector('${sel}').getBoundingClientRect(); scrollTo(0, Math.round(scrollY + r.top - 100)); return true; })()`);
    await dormir(300);
    await paso(n);
  }
  await ev(`(scrollTo(0, 0), true)`);
  // filtros y orden
  await clic('#filtros-abrir'); await dormir(300);   // 20/12: la fila de filtros se abre desde "Todos"
  for (const f of ['instalados', 'mods', 'todos']) {
    await clic(`[data-filtro-estante="${f}"]`); await dormir(300);
    await ev(`(() => { const r = document.querySelector('.estante-controles').getBoundingClientRect(); scrollTo(0, Math.round(scrollY + r.top - 100)); return true; })()`);
    await paso('filtro-' + f);
  }
  for (const o of ['nombre', 'horas', 'peso', 'ultima']) {
    await ev(`(() => { const s = document.querySelector('#orden-estante'); s.value = '${o}'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await dormir(300);
    if (o !== 'ultima') await paso('orden-' + o);
  }
  await ev(`(scrollTo(0, 0), true)`);

  // busqueda: una letra comun, algo que no existe, y se limpia
  await escribir('#buscar', 'a'); await dormir(500);
  await paso('busqueda-a');
  await escribir('#buscar', 'zzqxw'); await dormir(500);
  await paso('busqueda-sin-resultados');
  await tecla('Escape');
  await escribir('#buscar', ''); await ev(`(document.activeElement.blur(), true)`); await dormir(300);

  // ficha del juego del destacado y todas sus pestañas
  const fichas = [['ficha', '#destacado .acciones [data-ficha]']];
  if (await ev(`estado.juegos.some(j => j.id === 'minecraft')`)) fichas.push(['ficha-minecraft', 'minecraft']);
  const conVortex = await ev(`estado.juegos.find(j => j.vortex)?.id || ''`);   // 23/12: un juego que administra Vortex (si hay)
  if (conVortex) fichas.push(['ficha-vortex', conVortex]);
  for (const [nombre, como] of fichas) {
    if (como.startsWith('#')) await clic(como); else await ev(`(abrirFicha(${JSON.stringify(como)}), true)`);
    await esperar(`!document.querySelector('#ficha').hidden && !!document.querySelector('#ficha .pestanas [data-pestana]')`, 15000, 'ficha');
    const pestanas = await ev(`[...document.querySelectorAll('#ficha [data-pestana]')].map(b => b.dataset.pestana)`);
    for (const p of pestanas) {
      await clic(`#ficha [data-pestana="${p}"]`); await dormir(400);
      if (p === 'mods' && como === 'minecraft') await esperar(`!document.querySelector('#ficha .panel .cargando')`, 20000).catch(() => { });
      await paso(`${nombre}-${p}`);
    }
    await clic('#ficha [data-cerrar]'); await dormir(700);   // la app devuelve el foco a la portada a los 500 ms
    // al cerrar, el foco vuelve a la portada (o no, segun el tiempo): sin foco la proxima foto no depende de eso
    await ev(`(document.activeElement?.blur(), true)`);
  }

  // musica: inicio, Musica local, Lista de fondo, YouTube, Spotify y un disco
  await ev(`(abrirMusica(), true)`); await dormir(500);
  await paso('musica-inicio');
  for (const v of ['local', 'fondo', 'youtube', 'spotify']) {
    await ev(`(irMusica('${v}'), true)`); await dormir(500);
    await paso('musica-' + v);
  }
  // el interruptor de Reproductores stream: YouTube Music (sin cuenta en la prueba: los pasos para conectar) y de vuelta a Spotify
  await clic('#musica [data-stream-cambiar]');
  await esperar(`!!document.querySelector('#musica .fuente-titulo[data-fuente="ytmusic"]') && !document.querySelector('#spotify-cuenta .girar')`, 15000, 'youtube music');
  await paso('musica-ytmusic');
  await clic('#musica [data-stream-cambiar]'); await dormir(400);
  if (await ev(`(estado.musica || []).length > 0`)) {
    await ev(`(irMusica('disco', [...estado.musica].sort((a, b) => String(a.id).localeCompare(String(b.id)))[0].id), true)`); await dormir(500);
    await paso('musica-disco');
  }
  await clic('#musica [data-cerrar-musica]'); await dormir(400);

  // fondos: Wallpaper Engine (todos y video) y Tuyos
  await clic('#btn-fondos');
  await esperar(`!!document.querySelector('#fondos[open]') && !document.querySelector('#fondos .fondos-grilla').textContent.includes('Cargando')`, 30000, 'fondos');
  await paso('fondos-wallpaper-engine');
  await clic('#fondos [data-fondo-tipo="Video"]'); await dormir(300);
  await paso('fondos-video');
  await clic('#fondos [data-fondo-tipo=""]');
  await clic('#fondos [data-fondo-origen="propio"]');
  // las capturas por juego llegan aparte y cargan de a poco: se espera a que esten todas
  await esperar(`!document.querySelector('#fondos .fondos-grilla').textContent.includes('Buscando') && [...document.querySelectorAll('#fondos .fondos-grilla img')].every(i => (i.loading = 'eager', i.complete))`, 30000, 'capturas en Tuyos');
  // "complete" no quiere decir pintada: se espera a que esten decodificadas
  await ev(`Promise.all([...document.querySelectorAll('#fondos .fondos-grilla img')].map(i => i.decode().catch(() => { }))).then(() => true)`);
  await dormir(300);
  await paso('fondos-tuyos');
  await clic('#fondos [data-fondo-origen="workshop"]');
  await clic('#fondos [data-cerrar]'); await dormir(300);

  // pendientes (la ventanita escondida al final)
  await clic('#btn-pendientes');
  await esperar(`document.querySelector('#pendientes').open`, 10000, 'pendientes');
  await paso('pendientes');
  await clic('#pendientes [data-cerrar]'); await dormir(300);

  // lo del 18/12: bienvenida (la corta y la completa), Ctrl + K, ¿A que juego?, galeria, modo TV y los filtros nuevos.
  // No se toca nada que escriba (estados, exportar): solo se mira.
  await ev(`(abrirBienvenida(), true)`); await esperar(`document.querySelector('#bienvenida').open && !!document.querySelector('.bv-tiendas, #bienvenida .nota')`, 10000, 'bienvenida');
  await paso('bienvenida');
  await clic('#bienvenida [data-omitir]'); await dormir(300);
  await clic('#btn-ayuda'); await esperar(`document.querySelector('#bienvenida').open && !!document.querySelector('.bv-mas[open]')`, 10000, 'ayuda');
  await paso('ayuda');
  await clic('#bienvenida [data-empezar]'); await dormir(300);
  await ev(`(abrirPaleta(), true)`); await dormir(300);
  await paso('paleta');
  await escribir('#paleta-q', 'liberar'); await dormir(300);
  await paso('paleta-liberar');
  await tecla('Escape'); await dormir(200);
  // el sorteo es al azar: con Math.random fijo sale siempre el mismo
  await ev(`(() => { const r = Math.random; Math.random = () => 0.42; sorteo.ultimo = null; abrirSorteo(); Math.random = r; return true; })()`); await dormir(500);
  await paso('sorteo');
  await clic('#sorteo [data-cerrar]'); await dormir(300);
  // Actualizaciones: con una version nueva inventada (sin preguntarle a GitHub), el puntito y el panel con sus notas
  await ev(`(() => { vers.v = { actual: '3.0.0', ultima: '3.1.0', hay: true, puede_instalar: true, instalada: true, bytes: 92274688, en_linea: true,
    buscada: new Date().toISOString(), url: '', notas: '',
    novedades: [{ version: '3.1.0', fecha: '2026-12-20', notas: '## Funciones nuevas\\n\\n- Botón para repetir el tema.\\n\\n## Arreglos\\n\\n- La ventana del video ya no tapa el buscador.\\n\\n## Instalar\\n\\nBajá el instalador.' },
                 { version: '3.0.0', fecha: '2026-12-19', notas: '## Funciones nuevas\\n\\n- Actualizaciones desde la app.' }] };
    pintarVersiones(); return true; })()`);
  await clic('#btn-versiones'); await esperar(`!!document.querySelector('#versiones[open] [data-vers-instalar]')`, 10000, 'versiones');
  await dormir(400);
  await paso('versiones');
  await clic('#versiones [data-cerrar]'); await dormir(300);
  await ev(`(vers.v = null, pintarVersiones(), true)`);
  // "Jugaste en <tienda>": el menu de tiendas y Epic elegida (despues vuelve a la que estaba)
  await ev(`(window._tiendaAntes = localStorage.antesTienda, document.querySelector('#estante-antes').scrollIntoView({ block: 'start' }), true)`); await dormir(300);
  await clic('#antes-tienda'); await dormir(400);
  await paso('jugaste-en-menu');
  await ev(`(document.querySelector('[data-antes-elegir="epic"]') || document.querySelector('[data-antes-elegir]')).click(), true`); await dormir(600);
  await paso('jugaste-en-epic');
  await ev(`(window._tiendaAntes ? localStorage.antesTienda = window._tiendaAntes : localStorage.removeItem('antesTienda'), pintar(false), scrollTo(0, 0), true)`); await dormir(300);
  // Agregar un juego: la ventanita (sin agregar nada)
  await ev(`(abrirAgregarJuego(), true)`); await dormir(400);
  await paso('agregar-juego');
  await clic('[data-agregar-cancelar]'); await dormir(300);
  await clic('#btn-fondos'); await dormir(600); await clic('#fondos [data-imagenes="capturas"]');   // 20/12: Imágenes → Capturas
  await esperar(`!!document.querySelector('#galeria[open]') && !document.querySelector('#galeria .cargando .girar')`, 30000, 'galeria');
  await ev(`Promise.all([...document.querySelectorAll('#galeria img')].slice(0, 24).map(i => (i.loading = 'eager', i.decode().catch(() => { })))).then(() => true)`);
  await paso('galeria');
  await clic('#galeria [data-cerrar]'); await dormir(300);
  await ev(`(document.body.classList.add('modo-tv'), scrollTo(0, 0), true)`); await dormir(300);
  await paso('modo-tv');
  await ev(`(document.body.classList.remove('modo-tv'), true)`);
  await ev(`(() => { const s = document.querySelector('#tienda-estante'); s.value = 'steam'; s.dispatchEvent(new Event('change', { bubbles: true })); const r = document.querySelector('.estante-controles').getBoundingClientRect(); scrollTo(0, Math.round(scrollY + r.top - 100)); return true; })()`); await dormir(400);
  await paso('filtro-tienda-steam');
  await ev(`(() => { const s = document.querySelector('#tienda-estante'); s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })); scrollTo(0, 0); return true; })()`); await dormir(300);

  // Configuracion (la tuerca, 22/12) y desde ahi el modo claro: inicio, ficha y musica
  await clic('#btn-config');
  await esperar(`!!document.querySelector('#config [data-aspecto]')`, 15000, 'configuracion');
  await dormir(500);
  await paso('configuracion');
  await clic('#config [data-aspecto="claro"]'); await dormir(900);
  await clic('#config [data-cerrar]'); await dormir(400);
  await paso('claro-inicio');
  await clic('#destacado .acciones [data-ficha]');
  await esperar(`!document.querySelector('#ficha').hidden`, 15000, 'ficha claro');
  await paso('claro-ficha');
  await clic('#ficha [data-cerrar]'); await dormir(400);
  await ev(`(abrirMusica(), true)`); await dormir(500);
  await paso('claro-musica');
  await clic('#musica [data-cerrar-musica]'); await dormir(300);
  await clic('#btn-fondos');
  await esperar(`!!document.querySelector('#fondos[open]') && !document.querySelector('#fondos .fondos-grilla').textContent.includes('Cargando')`, 30000, 'fondos claro');
  await paso('claro-fondos');
  await clic('#fondos [data-cerrar]'); await dormir(300);
  await ev(`(ponerClaro(false), true)`); await dormir(900);
  await paso('oscuro-de-nuevo');
}

/* ---------- comparar ---------- */
function difHuella(a, b, ruta = '') {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (Array.isArray(a) && Array.isArray(b)) {
    const fa = new Set(a.map(x => JSON.stringify(x))), fb = new Set(b.map(x => JSON.stringify(x)));
    const fuera = [...fa].filter(x => !fb.has(x)), nuevos = [...fb].filter(x => !fa.has(x));
    return [...fuera.map(x => `${ruta}: ya no esta ${x}`), ...nuevos.map(x => `${ruta}: aparece ${x}`), ...(fuera.length + nuevos.length ? [] : [`${ruta}: cambio el orden`])];
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(k => difHuella(a[k], b[k], ruta ? ruta + '.' + k : k));
  return [`${ruta}: era ${JSON.stringify(a)}, ahora ${JSON.stringify(b)}`];
}

async function main() {
  if (!EDGE) throw new Error('No encontre Edge.');
  fs.rmSync(SALIDA, { recursive: true, force: true });
  fs.mkdirSync(SALIDA, { recursive: true });
  const meta = path.join(BASE, 'meta.json');
  if (!LINEA_BASE) {
    if (!fs.existsSync(meta)) throw new Error('No hay linea base: corre primero con --linea-base, sobre el codigo que anda.');
    const m = JSON.parse(fs.readFileSync(meta, 'utf8')); fijo = m.fijo; discoFijo = m.disco;
  }
  const puerto = await elegirPuerto(), base = `http://127.0.0.1:${puerto}`;
  console.log(`servidor de prueba en ${puerto} con el codigo ${ORIGINAL ? 'ORIGINAL (346ca12)' : 'de hoy'}, Edge en ${puerto + 3}`);
  servidor = spawn('python', [path.join(RAIZ, ...(ORIGINAL ? ['pruebas', 'original.py'] : ['app', 'servidor.py'])), '--sin-ventana', '--siempre', '--puerto', String(puerto)], { cwd: RAIZ, stdio: 'ignore', windowsHide: true });
  let html = null;
  for (let i = 0; i < 120 && !html; i++) { try { html = await (await fetch(base + '/')).text(); } catch { await dormir(250); } }
  if (!html) throw new Error('El servidor de prueba no arranco.');
  const token = html.match(/<meta name="token" content="([^"]+)"/)[1];
  // que termine de medir antes de empezar (si no, los numeros cambian en el medio)
  let juegos;
  for (let i = 0; i < 240; i++) {
    juegos = await (await fetch(base + '/api/juegos', { headers: { 'X-Token': token } })).json();
    if (!juegos.midiendo && !juegos.supercarpeta?.trabajando) break;
    await dormir(500);
  }
  if (LINEA_BASE) discoFijo = juegos.disco;
  const spo = await (await fetch(base + '/api/spotify', { headers: { 'X-Token': token } })).json();
  spotifyFalso = JSON.stringify({ ...spo, conectado: false, usuario: null, reproducir: false });

  barrerHuerfanos();
  perfil = fs.mkdtempSync(path.join(os.tmpdir(), PREFIJO_PERFIL));
  edge = spawn(EDGE, ['--headless=new', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-gpu',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-sync', '--disable-features=msEdgeSidebarV2,EdgeCollections',
    `--remote-debugging-port=${puerto + 3}`, `--user-data-dir=${perfil}`, '--window-size=1500,1000', 'about:blank'], { stdio: 'ignore' });
  vigiaDeHuerfanos();
  let lista;
  for (let i = 0; i < 80; i++) {
    try { lista = await (await fetch(`http://127.0.0.1:${puerto + 3}/json`)).json(); if (lista.find(t => t.type === 'page')) break; } catch { }
    await dormir(250);
  }
  const pagina = lista?.find(t => t.type === 'page');
  if (!pagina) throw new Error('Edge no abrio.');
  ws = new WebSocket(pagina.webSocketDebuggerUrl);
  await new Promise((ok, mal) => { ws.addEventListener('open', ok); ws.addEventListener('error', mal); });
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
    oyentes.forEach(f => f(m));
  });
  const deEsteServidor = u => u.startsWith(base + '/');
  oyentes.push(async m => {
    const p = m.params;
    if (m.method === 'Runtime.exceptionThrown') errores.push({ paso: pasoActual, texto: (p.exceptionDetails.exception?.description || p.exceptionDetails.text || '').slice(0, 500) });
    else if (m.method === 'Runtime.consoleAPICalled' && (p.type === 'error' || p.type === 'assert')) errores.push({ paso: pasoActual, texto: 'console: ' + p.args.map(a => a.value ?? a.description).join(' ').slice(0, 500) });
    else if (m.method === 'Network.requestWillBeSent') {   // el audio y los avisos al servidor quedan abiertos: no cuentan para "red quieta"
      if (!p.request.url.startsWith('data:') && !['Media', 'Ping', 'EventSource', 'WebSocket'].includes(p.type)) { enVuelo.set(p.requestId, { url: p.request.url, t: Date.now() }); ultimoMovimiento = Date.now(); }
    }
    else if (m.method === 'Network.loadingFinished' || m.method === 'Network.loadingFailed') { enVuelo.delete(p.requestId); ultimoMovimiento = Date.now(); }
    else if (m.method === 'Fetch.requestPaused') {
      const url = p.request.url, ruta = deEsteServidor(url) ? url.slice(base.length).split('?')[0] : null;
      try {
        if (p.responseStatusCode !== undefined) {   // etapa de respuesta: /api/juegos con el disco fijo
          const r = await cdp('Fetch.getResponseBody', { requestId: p.requestId });
          const d = JSON.parse(r.base64Encoded ? Buffer.from(r.body, 'base64').toString('utf8') : r.body);
          if (d.disco && discoFijo) d.disco = discoFijo;
          return await cdp('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: p.responseStatusCode, responseHeaders: p.responseHeaders, body: Buffer.from(JSON.stringify(d)).toString('base64') });
        }
        if (!ruta) { bloqueados.push({ paso: pasoActual, que: 'externo ' + new URL(url).host }); return await cdp('Fetch.failRequest', { requestId: p.requestId, errorReason: 'BlockedByClient' }); }
        if (p.request.method === 'POST' && !['/api/latido', '/api/adios'].includes(ruta)) { bloqueados.push({ paso: pasoActual, que: 'POST ' + ruta }); return await cdp('Fetch.failRequest', { requestId: p.requestId, errorReason: 'BlockedByClient' }); }
        if (ruta === '/api/spotify') return await cdp('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json; charset=utf-8' }], body: Buffer.from(spotifyFalso).toString('base64') });
        if (ruta.startsWith('/api/spotify/') || ruta.startsWith('/api/youtube') || ruta.startsWith('/api/modrinth') || ruta.startsWith('/spotify/')) { bloqueados.push({ paso: pasoActual, que: 'GET ' + ruta }); return await cdp('Fetch.failRequest', { requestId: p.requestId, errorReason: 'BlockedByClient' }); }
        return await cdp('Fetch.continueRequest', { requestId: p.requestId });
      } catch (e) { cdp('Fetch.continueRequest', { requestId: p.requestId }).catch(() => { }); }   // un pedido que la pagina cancelo a mitad de camino: no corta la prueba
    }
  });
  await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.enable');
  await cdp('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }, { urlPattern: '*/api/juegos*', requestStage: 'Response' }] });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1000, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: inyectado(fijo) });
  await cdp('Page.navigate', { url: base + '/web/icono-32.png' });   // mismo origen, para poder limpiar el almacenamiento antes de cargar
  await dormir(300);

  await recorrido(base);

  // ---- guardar o comparar ----
  const informe = { fecha: new Date().toISOString(), modo: LINEA_BASE ? 'linea-base' : 'comparar', umbral: UMBRAL, pasos: [], bloqueados, errores };
  const huellas = Object.fromEntries(resultados.map(r => [r.nombre, r.huella]));
  fs.writeFileSync(path.join(SALIDA, 'huellas.json'), JSON.stringify(huellas, null, 1));
  let fallas = 0, avisos = 0;
  const totalErrores = errores.length;
  if (LINEA_BASE) {
    fs.rmSync(BASE, { recursive: true, force: true }); fs.mkdirSync(BASE, { recursive: true });
    for (const r of resultados) if (r.png) fs.writeFileSync(path.join(BASE, r.nombre + '.png'), r.png);
    fs.writeFileSync(path.join(BASE, 'huellas.json'), JSON.stringify(huellas, null, 1));
    fs.writeFileSync(meta, JSON.stringify({ fijo, disco: discoFijo, creada: new Date().toISOString(), pasos: resultados.map(r => r.nombre) }, null, 1));
    console.log(`\nlinea base guardada en ${BASE} (${resultados.length} pasos)`);
    if (totalErrores) { console.log(`OJO: hubo ${totalErrores} errores JS en la linea base:`); errores.forEach(e => console.log(`  [${e.paso}] ${e.texto}`)); fallas++; }
  } else {
    const baseH = JSON.parse(fs.readFileSync(path.join(BASE, 'huellas.json'), 'utf8'));
    const pasosBase = JSON.parse(fs.readFileSync(meta, 'utf8')).pasos;
    for (const nombre of pasosBase) if (!SOLO && !huellas[nombre]) { fallas++; informe.pasos.push({ nombre, estado: 'FALLA', motivos: ['el paso no se pudo hacer'] }); console.log(`FALLA ${nombre}: el paso no se pudo hacer`); }
    for (const r of resultados) {
      const motivos = [], notas = [];
      if (!baseH[r.nombre]) notas.push('paso nuevo (no esta en la linea base)');
      else {
        const d = difHuella(baseH[r.nombre], r.huella);
        for (const x of d) (x.startsWith('nodosVisibles') ? notas : motivos).push('huella: ' + x);
      }
      if (r.png && fs.existsSync(path.join(BASE, r.nombre + '.png'))) {
        const c = compararPNG(fs.readFileSync(path.join(BASE, r.nombre + '.png')), r.png);
        if (c.imagen) fs.writeFileSync(path.join(SALIDA, 'dif-' + r.nombre + '.png'), c.imagen);
        if (c.porc > UMBRAL) motivos.push(`captura: ${c.porc.toFixed(3)} % de pixeles distintos${c.nota ? ' (' + c.nota + ')' : ''} -> salida/interfaz/dif-${r.nombre}.png`);
        else if (c.n && args.includes('--detalle')) notas.push(`captura: ${c.n} pixeles distintos (${c.porc.toFixed(4)} %, dentro del umbral)`);
      }
      const estadoPaso = motivos.length ? 'FALLA' : notas.length ? 'AVISO' : 'OK';
      if (motivos.length) fallas++; else if (notas.length) avisos++;
      informe.pasos.push({ nombre: r.nombre, estado: estadoPaso, motivos, notas });
      if (estadoPaso !== 'OK') { console.log(`${estadoPaso} ${r.nombre}`); [...motivos, ...notas].slice(0, 25).forEach(x => console.log('    ' + x)); }
    }
    if (totalErrores) { fallas++; console.log(`FALLA errores JS: ${totalErrores}`); errores.forEach(e => console.log(`  [${e.paso}] ${e.texto}`)); }
  }
  const postBloqueados = bloqueados.filter(b => b.que.startsWith('POST'));
  if (postBloqueados.length) { console.log(`OJO: la pagina intento ${postBloqueados.length} POST con efecto (se cortaron):`); postBloqueados.forEach(b => console.log(`  [${b.paso}] ${b.que}`)); fallas++; }
  fs.writeFileSync(path.join(SALIDA, 'informe.json'), JSON.stringify(informe, null, 1));
  console.log(`\nINTERFAZ: ${fallas ? 'FALLA' : 'OK'}  (${resultados.length} pasos, ${fallas} con falla, ${avisos} con aviso, ${totalErrores} errores JS, ${bloqueados.length} pedidos cortados)`);
  return fallas ? 1 : 0;
}

let codigo = 1;
try { codigo = await main(); }
catch (e) { console.error('ERROR:', e.stack || e.message); codigo = 2; }
finally { limpiarTodo(); }
process.exit(codigo);
