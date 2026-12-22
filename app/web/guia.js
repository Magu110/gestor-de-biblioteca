/* Save Room: la guia (22/12). Un recorrido corto por la interfaz de verdad: se oscurece todo menos una cosa por vez y
   un globito dice que es y que probar. Arranca desde la bienvenida la primera vez y se repite desde "?".
   Ademas, la primera vez que abris la ficha de un juego, la musica o las imagenes aparece una sola pista de ese panel
   (localStorage.pistas). Fusion y NetGaming son beta: van juntos en un solo paso. */
'use strict';

const guiaEnApp = () => !!window.__TAURI__;
const PASOS = [
  { sel: ['#destacado'], t: 'Tus juegos de ahora',
    x: () => 'Arriba va lo que venís jugando. <b>Jugar</b> respalda tus partidas antes de abrir el juego y, al cerrarlo, te dice cuánto jugaste.' },
  { sel: ['.buscador'], t: 'Buscá cualquier cosa',
    x: () => '<kbd>Ctrl</kbd> + <kbd>K</kbd> busca juegos y también acciones: «respaldar», «música», «liberar espacio»…' },
  { sel: ['#instalados > li:first-child', '#estante-instalados'], uno: true, t: 'Cada tapa es una ficha',
    x: () => 'Tocá una tapa y se abre su ficha: horas, respaldos de partidas, mods, la banda sonora y tu opinión con estrellas.' },
  { sel: ['#filtros'], t: 'Filtros y orden',
    x: () => 'Mostrá solo una tienda o un estado (jugando, terminado, para jugar…) y ordená por horas, nota o última vez.' },
  { sel: ['#btn-disquito'], t: 'La música de tus juegos',
    x: () => 'Tus bandas sonoras, YouTube y Spotify. Un toque abre la música; deslizá sobre el disco para cambiar de tema.'
      + (guiaEnApp() ? ' Mientras jugás, <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>M</kbd> la muestra encima del juego; en pantalla completa, el widget «Música» de la Game Bar (<kbd>Win</kbd> + <kbd>G</kbd>).' : '') },
  { sel: ['#btn-fondos'], t: 'Imágenes',
    x: () => 'Fondos de pantalla con el arte de tus juegos y tus capturas, todo en un lugar.' },
  { sel: ['#btn-fusiones', '#btn-nube'], todos: true, t: 'Para curiosear (beta)',
    x: () => '<b>Fusión</b>: proyectos que meten un juego adentro de otro. <b>NetGaming</b>: juegos que corren en el navegador. Los dos están en prueba.' },
  { sel: ['#btn-ayuda'], t: 'Si te perdés',
    x: () => 'Acá están los atajos, dónde guarda las cosas y esta guía otra vez. También con la tecla <kbd>?</kbd>.' },
];

const guiaVisible = el => !!el && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
function elementosDe(p) {
  const els = p.sel.map(s => $(s)).filter(guiaVisible);
  return p.uno ? els.slice(0, 1) : p.todos ? els : els.slice(0, 1);
}
function rectDe(els) {
  const rs = els.map(e => e.getBoundingClientRect());
  const l = Math.min(...rs.map(r => r.left)), t = Math.min(...rs.map(r => r.top));
  const r = Math.max(...rs.map(r => r.right)), b = Math.max(...rs.map(r => r.bottom));
  return { left: l, top: t, width: r - l, height: b - t, right: r, bottom: b };
}

const guia = { pasos: [], i: 0, caja: null };

function abrirGuia() {
  guia.pasos = PASOS.filter(p => elementosDe(p).length);
  if (!guia.pasos.length) return;
  cerrarPistas();
  $$('dialog[open]').forEach(d => d.close());
  if (!$('#ficha').hidden && typeof cerrarFicha === 'function') cerrarFicha();
  scrollTo({ top: 0, behavior: MENOS_MOVIMIENTO ? 'auto' : 'smooth' });
  guia.i = 0;
  const c = guia.caja = document.createElement('div');
  c.id = 'guia';
  c.setAttribute('role', 'dialog'); c.setAttribute('aria-modal', 'true'); c.setAttribute('aria-labelledby', 'guia-titulo');
  c.innerHTML = `<div class="guia-foco" aria-hidden="true"></div>
    <div class="guia-globo" tabindex="-1">
      <p class="guia-cuenta"></p>
      <h3 id="guia-titulo"></h3>
      <p class="guia-texto"></p>
      <div class="guia-pie">
        <span class="guia-puntos" aria-hidden="true">${guia.pasos.map(() => '<i></i>').join('')}</span>
        <button type="button" class="boton fantasma chico" data-guia-saltar>Saltar</button>
        <button type="button" class="boton fantasma chico" data-guia-atras>Atrás</button>
        <button type="button" class="boton chico" data-guia-sig>Siguiente</button>
      </div>
    </div>`;
  document.body.append(c);
  document.body.classList.add('con-guia');
  addEventListener('resize', ubicarGuia);
  addEventListener('keydown', teclaGuia, true);
  irPaso(0);
}

function cerrarGuia() {
  if (!guia.caja) return;
  removeEventListener('resize', ubicarGuia);
  removeEventListener('keydown', teclaGuia, true);
  const c = guia.caja; guia.caja = null;
  c.classList.add('saliendo');
  setTimeout(() => c.remove(), MENOS_MOVIMIENTO ? 0 : 260);
  document.body.classList.remove('con-guia');
  localStorage.guiaVista = '1';
}

function irPaso(i) {
  if (i < 0) return;
  if (i >= guia.pasos.length) return cerrarGuia();
  guia.i = i;
  const p = guia.pasos[i], els = elementosDe(p), c = guia.caja;
  if (!els.length) return irPaso(i + 1);
  const r = rectDe(els);
  if (r.top < 70 || r.bottom > innerHeight - 40) els[0].scrollIntoView({ block: 'center', behavior: MENOS_MOVIMIENTO ? 'auto' : 'smooth' });
  $('.guia-cuenta', c).textContent = `${i + 1} de ${guia.pasos.length}`;
  $('#guia-titulo', c).textContent = p.t;
  $('.guia-texto', c).innerHTML = p.x();
  $$('.guia-puntos i', c).forEach((e, k) => e.classList.toggle('si', k === i));
  $('[data-guia-atras]', c).disabled = i === 0;
  $('[data-guia-sig]', c).textContent = i === guia.pasos.length - 1 ? 'Listo' : 'Siguiente';
  const g = $('.guia-globo', c);
  g.classList.remove('entra'); void g.offsetWidth; g.classList.add('entra');
  // despues del desplazamiento se mide de nuevo
  ubicarGuia(); setTimeout(ubicarGuia, MENOS_MOVIMIENTO ? 30 : 380);
  $('[data-guia-sig]', c).focus({ preventScroll: true });
}

function ubicarGuia() {
  const c = guia.caja; if (!c) return;
  const els = elementosDe(guia.pasos[guia.i]); if (!els.length) return;
  const r = rectDe(els), m = 8;
  const f = $('.guia-foco', c);
  Object.assign(f.style, { left: r.left - m + 'px', top: r.top - m + 'px', width: r.width + 2 * m + 'px', height: r.height + 2 * m + 'px',
    borderRadius: Math.min(22, (r.height + 2 * m) / 2) + 'px' });
  const g = $('.guia-globo', c), gw = g.offsetWidth, gh = g.offsetHeight;
  const abajo = r.bottom + m + 16 + gh < innerHeight || r.top - m - 16 - gh < 0;
  let top = abajo ? r.bottom + m + 16 : r.top - m - 16 - gh;
  top = Math.max(12, Math.min(innerHeight - gh - 12, top));
  const cx = r.left + r.width / 2;
  const left = Math.max(12, Math.min(innerWidth - gw - 12, cx - gw / 2));
  Object.assign(g.style, { left: left + 'px', top: top + 'px' });
  g.dataset.lado = abajo ? 'abajo' : 'arriba';
  g.style.setProperty('--flecha', Math.max(18, Math.min(gw - 18, cx - left)) + 'px');
}

function teclaGuia(ev) {
  if (!guia.caja) return;
  if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); return cerrarGuia(); }
  if (ev.key === 'ArrowRight') { ev.preventDefault(); ev.stopPropagation(); return irPaso(guia.i + 1); }
  if (ev.key === 'ArrowLeft') { ev.preventDefault(); ev.stopPropagation(); return irPaso(guia.i - 1); }
  if (!ev.target.closest?.('#guia')) { ev.stopPropagation(); }   // mientras dura, el resto de los atajos no corre
}

document.addEventListener('click', ev => {
  if (ev.target.closest('[data-guia]')) { $('#bienvenida').close(); return abrirGuia(); }
  if (!guia.caja || !ev.target.closest('#guia')) return;
  if (ev.target.closest('[data-guia-sig]')) return irPaso(guia.i + 1);
  if (ev.target.closest('[data-guia-atras]')) return irPaso(guia.i - 1);
  if (ev.target.closest('[data-guia-saltar]')) return cerrarGuia();
});

/* ---------- pistas: una sola vez por panel ---------- */
const PISTAS = {
  ficha: { panel: '#ficha', ancla: '#ficha [role=tablist], #ficha h2', t: 'La ficha de un juego',
    x: 'Las pestañas separan lo que hay: partidas y respaldos, mods, música… Tus estrellas y tu opinión se guardan solas.' },
  musica: { panel: '#musica', ancla: '#musica .musica-h, #musica h2', t: 'La música',
    x: 'Arriba, lo que suena. En «¿De dónde escuchás?» elegís entre tu música, YouTube y Spotify. El amanecer al lado de un tema lo suma a la música que arranca al abrir Save Room.' },
  imagenes: { panel: '#galeria', ancla: '#galeria header', t: 'Imágenes',
    x: 'Tocá una imagen para verla grande o ponerla de fondo de pantalla. Tus capturas de NVIDIA o de Xbox aparecen solas.' },
};
const pistasVistas = () => { try { return JSON.parse(localStorage.pistas || '[]'); } catch { return []; } };
function cerrarPistas() { $$('.guia-pista').forEach(p => p.remove()); }

function mostrarPista(clave) {
  const p = PISTAS[clave], vistas = pistasVistas();
  if (vistas.includes(clave) || guia.caja || !localStorage.bienvenidaVista || $('#bienvenida').open) return;
  const ancla = $(p.ancla); if (!guiaVisible(ancla)) return;
  localStorage.pistas = JSON.stringify([...vistas, clave]);
  const el = document.createElement('div');
  el.className = 'guia-pista'; el.setAttribute('role', 'status');
  el.innerHTML = `<b>${esc(p.t)}</b><span>${esc(p.x)}</span><button type="button" class="boton chico">Entendido</button>`;
  el.querySelector('button').onclick = () => el.remove();
  document.body.append(el);
  const r = ancla.getBoundingClientRect();
  el.style.top = Math.min(innerHeight - el.offsetHeight - 16, r.bottom + 12) + 'px';
  el.style.left = Math.max(12, Math.min(innerWidth - el.offsetWidth - 12, r.left)) + 'px';
  setTimeout(() => el.isConnected && el.classList.add('saliendo'), 14000);
  setTimeout(() => el.remove(), 14400);
}

// mira cuando se abre cada panel (los de la ficha usan hidden; los demas son dialog con open)
const vigiaPistas = new MutationObserver(ms => {
  for (const m of ms) {
    const el = m.target, abierto = el.tagName === 'DIALOG' ? el.open : !el.hidden;
    const clave = Object.keys(PISTAS).find(k => PISTAS[k].panel === '#' + el.id);
    if (!clave) continue;
    if (abierto) setTimeout(() => mostrarPista(clave), 700);
    else cerrarPistas();
  }
});
Object.values(PISTAS).forEach(p => { const el = $(p.panel); if (el) vigiaPistas.observe(el, { attributes: true, attributeFilter: ['hidden', 'open'] }); });
