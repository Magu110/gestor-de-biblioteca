/* Save Room: usarlo con un joystick (Xbox, PlayStation o cualquiera que Windows reconozca), para elegir y abrir
   juegos desde el sillon. Solo escucha mientras hay un joystick conectado y la ventana esta al frente: con un juego
   abierto, Save Room queda atras y no se entera de lo que tocas.
     cruz o palanca izquierda  moverse a lo mas cercano en esa direccion
     A (cruz en PlayStation)   tocar lo que esta marcado
     B (circulo)               volver (como Esc: cierra la ficha o el panel)
     Y (triangulo)             Jugar, con una ficha abierta
     Start / Menu              buscar
     LB / RB                   pestaña anterior / siguiente de la ficha
     Select / View             prende o apaga el modo TV (todo mas grande, a pantalla completa)
     palanca derecha           desplazarse */
'use strict';

const mando = { activo: false, antes: [], repetir: 0, ultimo: 0 };
const ENFOCABLES = 'button:not([disabled]), a[href], input, select, [tabindex]:not([tabindex="-1"])';

function visible(el) {
  if (el.closest('[hidden], [inert]')) return false;
  const r = el.getBoundingClientRect();
  return r.width > 2 && r.height > 2 && r.bottom > -200 && r.top < innerHeight + 200;
}
// lo que se puede elegir: adentro del dialogo o la ficha abiertos, o en toda la pagina
function dondeElegir() {
  const dlg = [...document.querySelectorAll('dialog[open]')].pop();
  if (dlg) return dlg;
  return $('#ficha:not([hidden])') || (musicaAbierta() ? $('#musica') : null) || document;
}
function mover(dx, dy) {
  const raiz = dondeElegir();
  const todos = [...raiz.querySelectorAll(ENFOCABLES)].filter(visible);
  if (!todos.length) return;
  const actual = raiz.contains(document.activeElement) && document.activeElement !== document.body ? document.activeElement : null;
  if (!actual) { marcar(todos.find(e => e.closest('.tapa')) || todos[0]); return; }
  const a = actual.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let mejor = null, mejorD = Infinity;
  for (const el of todos) {
    if (el === actual) continue;
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const px = x - ax, py = y - ay;
    const avance = px * dx + py * dy;   // cuanto avanza en la direccion pedida
    if (avance <= 4) continue;
    const costado = Math.abs(px * dy) + Math.abs(py * dx);   // cuanto se corre hacia el costado
    const d = avance + costado * 2.5;
    if (d < mejorD) { mejorD = d; mejor = el; }
  }
  if (mejor) marcar(mejor);
}
function marcar(el) {
  document.body.classList.add('con-mando');
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: MENOS_MOVIMIENTO ? 'auto' : 'smooth' });
}
// B: cierra el panel abierto (los <dialog> no se cierran con un Esc de mentira) o hace de Esc para lo demas
function volver() {
  const dlg = [...document.querySelectorAll('dialog[open]')].pop();
  if (dlg) { dlg.id === 'confirmar' ? $('#confirmar [value="no"], #confirmar .fantasma')?.click() || dlg.close() : dlg.close(); return; }
  (document.activeElement || document).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

function leerMando() {
  if (!mando.activo) return;
  requestAnimationFrame(leerMando);
  if (document.hidden || !document.hasFocus()) return;
  const g = [...navigator.getGamepads()].find(Boolean);
  if (!g) return;
  const b = i => !!g.buttons[i]?.pressed, ahora = performance.now();
  const recien = i => b(i) && !mando.antes[i];
  // direccion: cruz o palanca izquierda, con repeticion si se mantiene
  const lx = g.axes[0] || 0, ly = g.axes[1] || 0;
  const dx = b(15) || lx > .55 ? 1 : b(14) || lx < -.55 ? -1 : 0;
  const dy = b(13) || ly > .55 ? 1 : b(12) || ly < -.55 ? -1 : 0;
  if (dx || dy) {
    const primera = !mando.repetir;
    if (primera || ahora - mando.ultimo > (mando.repetir > 1 ? 110 : 380)) { mover(dx, dy); mando.ultimo = ahora; mando.repetir++; }
  } else mando.repetir = 0;
  // palanca derecha: desplazarse
  const ry = g.axes[3] || 0;
  if (Math.abs(ry) > .2) (dondeElegir() === document ? document.scrollingElement : dondeElegir()).scrollBy(0, ry * 22);
  if (recien(0)) document.activeElement?.click();
  if (recien(1)) volver();
  if (recien(3)) $('#ficha:not([hidden]) [data-jugar]')?.click();
  if (recien(9)) { $('#buscar')?.focus(); document.body.classList.add('con-mando'); }
  if (recien(8)) modoTV();
  if (recien(4) || recien(5)) {
    const tabs = [...document.querySelectorAll('#ficha:not([hidden]) [role="tab"]')].filter(visible);
    const i = tabs.findIndex(t => t.getAttribute('aria-selected') === 'true');
    const sig = tabs[(i + (recien(5) ? 1 : -1) + tabs.length) % tabs.length];
    if (sig) { sig.click(); marcar(sig); }
  }
  mando.antes = g.buttons.map(x => x.pressed);
}
addEventListener('gamepadconnected', ev => {
  aviso(`Joystick conectado: ${ev.gamepad.id.replace(/\s*\(.*$/, '')}. Movete con la cruz, A elige y B vuelve.`,
    document.body.classList.contains('modo-tv') ? {} : { ms: 9000, accion: { texto: 'Modo TV', fn: () => modoTV(true) } });
  if (!mando.activo) { mando.activo = true; requestAnimationFrame(leerMando); }
});
addEventListener('gamepaddisconnected', () => {
  if (![...navigator.getGamepads()].some(Boolean)) { mando.activo = false; document.body.classList.remove('con-mando'); }
});
// con el mouse o el teclado, el marco grande del joystick se va
addEventListener('pointermove', () => document.body.classList.remove('con-mando'), { passive: true });
