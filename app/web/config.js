/* Save Room: Configuración (22/12). La tuerca del encabezado, en lugar del sol: el tema, lo que antes estaba solo en
   el menú del icono junto al reloj (abrir con Windows, repetir la intro), los respaldos y la copia en Google Drive,
   tus datos y desinstalar. Lo de la app de escritorio viaja por eventos de Tauri (config-pedir / config-estado). */
'use strict';

const cfg = { datos: null, app: null };   // app: { arranque, intro } que contesta Tauri
const tauriEv = () => window.__TAURI__?.event;

function llave(attr, si, deshabilitada = false) {
  return `<button type="button" class="cf-llave" role="switch" aria-checked="${!!si}" ${attr}${deshabilitada ? ' disabled' : ''}></button>`;
}

// 22/12: cuando se respaldan solas las partidas (ajustes.respaldoModo)
// el numero es el valor guardado: 4 uno solo, 1 moderado, 2 cada vez; 3 es apagado (la llave)
const MODOS_RESPALDO = [
  [4, 'Uno solo', 'Cada vez que cerrás un juego se pisa el mismo respaldo: siempre tenés el último y ocupa lo mínimo.'],
  [1, 'Moderado', 'Al cerrar un juego, como mucho uno por día; se guardan los últimos de cada juego.'],
  [2, 'Cada vez', 'Uno nuevo cada vez que cerrás un juego; se guardan los últimos de cada juego. Ocupa más lugar.'],
];
const AYUDA_RESPALDO = ' No se respalda si la partida no cambió, ni si pesa más de 500 MB.';

function pintarConfig() {
  const c = $('#config-cuerpo'); if (!c) return;
  const d = cfg.datos, claro = document.documentElement.classList.contains('claro');
  if (!d) { c.innerHTML = `<p class="cargando">${icono('recargar').replace('<svg', '<svg class="girar"')}</p>`; return; }
  const a = d.ajustes || {}, ev = tauriEv(), app = cfg.app;
  const modo = [1, 2, 3, 4].includes(a.respaldoModo) ? a.respaldoModo : 1, prendidos = modo !== 3;
  const numero = (clave, texto, ayuda, unidad) => `<label class="cf-fila"><span><b>${texto}</b><small>${ayuda}</small></span>
    <input type="number" min="1" max="9999" step="1" value="${esc(a[clave] ?? '')}" data-ajuste="${clave}" aria-label="${esc(texto)} (${unidad})"> <small>${unidad}</small></label>`;
  c.innerHTML = `
    <section class="cf-seccion"><h3>Apariencia</h3>
      <div class="cf-fila"><span><b>Tema</b><small>Oscuro de noche, claro de día.</small></span>
        <div class="cf-tema" role="group" aria-label="Tema"><button type="button" data-aspecto="oscuro" aria-pressed="${!claro}">Oscuro</button><button type="button" data-aspecto="claro" aria-pressed="${claro}">Claro</button></div></div>
      <div class="cf-fila"><span><b>Modo liviano</b><small>Para PCs con pocos recursos: el panel grande cambia de juego cada 15 s y con un fundido simple, y el logo brilla menos.${LIVIANO_SOLO ? ' Esta PC lo prende sola.' : ''}</small></span>${llave('data-liviano', LIVIANO)}</div>
      <div class="cf-fila"><span><b>Sonidos de la intro</b><small>Muy bajitos, al prenderse y al apagarse Save Room.</small></span>${llave('data-sonidos', localStorage.sonidosIntro !== '0')}</div>
      <div class="cf-fila"><span><b>Ocultar las funciones beta</b><small>Saca Fusión y NetGaming de la barra de arriba. Siguen ahí para cuando quieras volver a verlas.</small></span>${llave('data-sin-beta', localStorage.ocultarBeta === '1')}</div>
      ${ev ? `<div class="cf-fila"><span><b>Repetir la intro al volver</b><small>La intro entera cada vez que traés la ventana. Apagado, vuelve tal como la dejaste.</small></span>${llave('data-app="intro"', app?.intro, !app)}</div>` : ''}
    </section>
    ${ev ? `<section class="cf-seccion"><h3>Mientras jugás</h3>
      <div class="cf-fila"><span><b>Overlay de la música</b><small>La ventanita encima del juego con lo que suena, que se abre con Ctrl + Alt + M.</small></span>${llave('data-app="overlay"', app?.overlay ?? true, !app)}</div>
      <div class="cf-fila"><span><b>Mostrarlo solo al cambiar de tema</b><small>Si jugás y empieza otro tema, aparece unos segundos y se va.</small></span>${llave('data-overlay-auto', localStorage.overlayAuto !== '0', !app || app.overlay === false)}</div>
      <div class="cf-fila"><span><b>Pausar la música al jugar</b><small>Al tocar Jugar, la música se pausa sola. Apagado, sigue sonando mientras jugás (y la manejás desde el overlay).</small></span>${llave('data-pausa-jugar', localStorage.pausaAlJugar !== '0')}</div>
    </section>` : ''}
    <section class="cf-seccion"><h3>Al prender la compu</h3>
      ${ev ? `<div class="cf-fila"><span><b>Abrir Save Room con Windows</b><small>Arranca minimizado junto al reloj, así cuenta tus horas desde el principio.</small></span>${llave('data-app="arranque"', app?.arranque, !app)}</div>`
        : '<p class="nota">Abrir con Windows se elige en la app de escritorio.</p>'}
    </section>
    <section class="cf-seccion"><h3>Respaldos de partidas</h3>
      <div class="cf-fila"><span><b>Respaldos automáticos</b><small>${prendidos ? 'Save Room guarda por su cuenta una copia de tus partidas cuando jugás.' : 'Apagados: los hacés vos desde la ficha de cada juego (pestaña Partidas y carpetas).'}</small></span>${llave('data-respaldos-auto', prendidos)}</div>
      <div class="cf-auto"${prendidos ? '' : ' hidden'}>
      <div class="cf-fila"><span><b>Modo</b><small>${(MODOS_RESPALDO.find(m => m[0] === modo) || MODOS_RESPALDO[1])[2] + AYUDA_RESPALDO}</small></span>
        <div class="cf-tema cf-modos" role="group" aria-label="Modo de los respaldos automáticos">${MODOS_RESPALDO.map(([v, t]) => `<button type="button" data-modo-respaldo="${v}" aria-pressed="${modo === v}">${t}</button>`).join('')}</div></div>
      ${numero('respaldoAntesDeJugarDias', 'Antes de jugar', 'Si el último respaldo tiene más de estos días, se hace uno al tocar Jugar.', 'días')}
      ${numero('respaldoAlCerrarMinutos', 'Al cerrar el juego', 'Se respalda si jugaste al menos estos minutos.', 'min')}
      ${modo === 4 ? '' : numero('respaldosAutomaticos', 'Cuántos se guardan', 'Respaldos automáticos por juego; los más viejos van a la Papelera. Los tuyos no se borran nunca.', 'por juego')}
      </div>
      ${d.drive?.carpeta
        ? `<div class="cf-fila"><span><b>Copiar a Google Drive</b><small>Cada respaldo de partidas va también a ${esc(d.drive.carpeta)} y Drive lo sube solo.</small></span>${llave('data-drive', d.drive.activo)}</div>`
        : `<div class="cf-fila"><span><b>Copiar a Google Drive</b><small>Con Google Drive para computadoras instalado, cada respaldo se copia a la nube.</small></span><button type="button" class="boton fantasma chico" data-drive-bajar>Bajar Google Drive</button></div>`}
      <div class="cf-botones"><button type="button" class="boton fantasma chico" data-carpeta="${esc(d.respaldos?.ruta || '')}">${icono('carpeta')} Abrir la carpeta de respaldos</button></div>
    </section>
    <section class="cf-seccion"><h3>Tus datos</h3>
      <p class="nota">Estrellas, opiniones, estados, horas y ajustes, en un solo .zip para llevarlos a otra PC.</p>
      <div class="cf-botones">
        <button type="button" class="boton fantasma chico" data-datos-exportar>${icono('bajar')} Exportar mis datos</button>
        <button type="button" class="boton fantasma chico" data-datos-importar>${icono('restaurar')} Importar datos</button>
        <button type="button" class="boton fantasma chico" data-carpeta="${esc(d.datos?.ruta || '')}">${icono('carpeta')} Abrir la carpeta</button>
      </div>
    </section>
    <section class="cf-seccion"><h3>Desinstalar</h3>
      ${d.instalada ? `<div class="cf-peligro"><p>Abre el desinstalador de Windows. Tus juegos, partidas y respaldos no se tocan.</p>
        <label><input type="checkbox" id="cf-borrar-datos"> Borrar también mis datos de Save Room (estrellas, opiniones, horas). Van a la Papelera, de donde se recuperan.</label>
        <button type="button" class="boton peligro" data-desinstalar>Desinstalar Save Room</button></div>`
        : '<p class="nota">Esta es la copia del proyecto, no la instalada: no hay nada que desinstalar desde acá.</p>'}
    </section>`;
}

async function abrirConfig() {
  const d = $('#config'); if (!d.open) d.showModal();
  pintarConfig();
  const ev = tauriEv();
  if (ev && !cfg.escucha) {
    cfg.escucha = true;
    ev.listen('config-estado', e => { cfg.app = e.payload; if ($('#config').open) pintarConfig(); });
  }
  ev?.emit('config-pedir');
  try { cfg.datos = await api('/api/bienvenida'); } catch (e) { fallo(e); cfg.datos = {}; }
  pintarConfig();
}

$('#btn-config').addEventListener('click', abrirConfig);
$('#config').addEventListener('click', async e => {
  if (e.target === e.currentTarget || e.target.closest('[data-cerrar]')) return $('#config').close();
  const tema = e.target.closest('[data-aspecto]');
  if (tema) return ponerClaro(tema.dataset.aspecto === 'claro', tema);
  const mr = e.target.closest('[data-modo-respaldo], [data-respaldos-auto]');
  if (mr) {
    // la llave apaga (3) o vuelve al modo que tenias antes de apagarlos (moderado si no habia)
    const actual = cfg.datos.ajustes?.respaldoModo;
    const valor = mr.dataset.modoRespaldo ? +mr.dataset.modoRespaldo : actual === 3 ? (+localStorage.respaldoModoAntes || 1) : 3;
    if (valor === 3 && actual !== 3) localStorage.respaldoModoAntes = actual || 1;
    try {
      const r = await api('/api/ajustes', { clave: 'respaldoModo', valor }); cfg.datos.ajustes = r.ajustes; Object.assign(estado.ajustes || {}, r.ajustes); pintarConfig();
      if (valor === 4) aviso('Uno solo: al próximo respaldo de cada juego, los automáticos anteriores se borran y queda solo el último. Los tuyos no se tocan.', { ms: 9000 });
    } catch (x) { fallo(x); }
    return;
  }
  const li = e.target.closest('[data-liviano]');
  if (li) { const si = li.getAttribute('aria-checked') !== 'true'; li.setAttribute('aria-checked', si); ponerLiviano(si); programarRotacion(); return; }
  const sb = e.target.closest('[data-sin-beta]');
  if (sb) { const si = sb.getAttribute('aria-checked') !== 'true'; sb.setAttribute('aria-checked', si); ponerSinBeta(si); return; }
  const so = e.target.closest('[data-sonidos]');
  if (so) {
    const si = so.getAttribute('aria-checked') !== 'true'; so.setAttribute('aria-checked', si);
    localStorage.sonidosIntro = si ? '1' : '0';
    if (si) { prepararSonido(); setTimeout(() => { const c = sndListo(); if (c) brillo(c, c.currentTime + .02, 784, .8, 1.2); }, 60); }   // una muestra
    else callarSonido();
    return;
  }
  const oa = e.target.closest('[data-overlay-auto]');
  if (oa) { const si = oa.getAttribute('aria-checked') !== 'true'; oa.setAttribute('aria-checked', si); localStorage.overlayAuto = si ? '1' : '0'; return; }
  const ap = e.target.closest('[data-app]');
  const pj = e.target.closest('[data-pausa-jugar]');
  if (pj) { const si = pj.getAttribute('aria-checked') !== 'true'; pj.setAttribute('aria-checked', si); localStorage.pausaAlJugar = si ? '1' : '0'; return; }
  if (ap) {
    const si = ap.getAttribute('aria-checked') !== 'true'; ap.setAttribute('aria-checked', si); tauriEv()?.emit('config-' + ap.dataset.app, si);
    if (ap.dataset.app === 'overlay') { const oa2 = $('[data-overlay-auto]'); if (oa2) oa2.disabled = !si; }   // sin overlay, "solo al cambiar de tema" no tiene sentido
    return;
  }
  const dr = e.target.closest('[data-drive]');
  if (dr) {
    const si = dr.getAttribute('aria-checked') !== 'true';
    dr.disabled = true;
    try {
      const r = await api('/api/drive', { activar: si });
      cfg.datos.drive = { carpeta: r.carpeta, activo: r.activo }; dr.setAttribute('aria-checked', r.activo);
      aviso(r.activo ? (r.copiando ? `Copia en Drive prendida. Copiando ${r.copiando} respaldos que ya tenías…` : 'Copia en Drive prendida.') : 'Copia en Drive apagada. Lo que ya estaba en Drive queda ahí.');
    } catch (x) { fallo(x); }
    dr.disabled = false; return;
  }
  if (e.target.closest('[data-desinstalar]')) {
    const datos = $('#cf-borrar-datos')?.checked;
    if (!await confirmar('¿Desinstalar Save Room?', `Se abre el desinstalador de Windows.${datos ? ' Al cerrarse Save Room, tus datos (estrellas, opiniones, horas) van a la Papelera.' : ''} Tus juegos, partidas y respaldos quedan donde están.`, 'Desinstalar', true)) return;
    try { await api('/api/app/desinstalar', { datos }); aviso('Se abrió el desinstalador. Seguí sus pasos.'); } catch (x) { fallo(x); }
  }
});
$('#config').addEventListener('change', async e => {
  const n = e.target.closest('[data-ajuste]'); if (!n) return;
  const valor = Math.round(+n.value);
  if (!(valor >= 1 && valor <= 9999)) { n.value = cfg.datos.ajustes[n.dataset.ajuste]; return aviso('Tiene que ser un número entre 1 y 9999.', { error: true }); }
  try { const r = await api('/api/ajustes', { clave: n.dataset.ajuste, valor }); cfg.datos.ajustes = r.ajustes; Object.assign(estado.ajustes, r.ajustes); aviso('Guardado.'); }
  catch (x) { fallo(x); }
});
// bajar Google Drive (desde Configuracion)
document.addEventListener('click', ev => {
  if (!ev.target.closest('[data-drive-bajar]')) return;
  api('/api/fusiones/abrir', { url: 'https://www.google.com/drive/download/' }).then(() => aviso('Lo abrí en el navegador.')).catch(fallo);
});
