/* Save Room: la bienvenida. Corta a proposito: la primera vez (localStorage.bienvenidaVista) muestra solo que
   encontro y tres frases, con "Omitir" bien a la vista; lo demas (carpetas, atajos, tus datos) va plegado en "Ver mas".
   Con el boton "?" de arriba (o la tecla ?) se abre con todo desplegado. */
'use strict';

const ATAJOS = [
  ['Ctrl + K', 'Buscar juegos y acciones'], ['/', 'Buscar un juego'], ['U', 'Abrir lo último que jugaste'],
  ['Esc', 'Cerrar la ficha o el panel'], ['Espacio', 'Pausar o seguir la música'], ['Shift + ← →', 'Tema anterior o siguiente'],
  ['Ctrl + Enter', 'Guardar la opinión que estás escribiendo'], ['?', 'Esta ayuda'],
  ['Joystick', 'A elige, B vuelve, Y juega, Start busca, LB/RB cambian de pestaña, Select prende el modo TV'],
];

async function abrirBienvenida(completa = false) {
  const dlg = $('#bienvenida'), cuerpo = $('#bienvenida-cuerpo');
  let d = {};
  try { d = await api('/api/bienvenida'); } catch { }
  const porTienda = {};
  for (const j of estado.juegos) {
    const x = porTienda[j.tienda] ||= { total: 0, instalados: 0 };
    x.total++; if (j.instalado) x.instalados++;
  }
  const tiendas = Object.entries(porTienda).sort((a, b) => b[1].total - a[1].total).map(([t, x]) =>
    `<li><b>${esc(t === 'otra' ? 'Otros (sueltos o anotados a mano)' : TIENDAS[t] || t)}</b><span>${x.total} ${x.total === 1 ? 'juego' : 'juegos'}${x.instalados !== x.total ? ` · ${x.instalados} ${x.instalados === 1 ? 'instalado' : 'instalados'}` : ''}</span></li>`).join('');
  const carpeta = (titulo, c, nota) => c ? `<li><span><b>${titulo}</b><small>${esc(c.ruta)}</small>${nota ? `<small>${nota}</small>` : ''}</span>
      ${c.existe ? `<button type="button" class="icono-boton" data-bienvenida-abrir="${esc(c.ruta)}" title="Abrir la carpeta" aria-label="Abrir la carpeta">${icono('carpeta')}</button>` : '<small class="tenue">se crea al primer respaldo</small>'}</li>` : '';
  // varias cuentas de Steam en la PC (una familia): de cual salen las horas y los juegos sin instalar (19/12)
  const cs = d.cuentas_steam, varias = cs?.lista?.length > 1;
  const cuentaSteam = varias ? `<label class="bv-cuenta"><span>Cuenta de Steam<small>Tus horas y tus juegos sin instalar salen solo de esta, sin mezclar los de la familia.</small></span>
      <select data-bv-cuenta>
        <option value="0"${!cs.elegida ? ' selected' : ''}>La de la sesión abierta${!cs.elegida && cs.actual ? ' (' + esc(cs.lista.find(c => c.id === String(cs.actual))?.nombre || cs.actual) + ')' : ''}</option>
        ${cs.lista.map(c => `<option value="${esc(c.id)}"${String(cs.elegida) === c.id ? ' selected' : ''}>${esc(c.nombre)}</option>`).join('')}
      </select></label>` : '';
  $('#bienvenida-titulo').textContent = completa ? 'Cómo funciona Save Room' : 'Bienvenido a Save Room';
  dlg.classList.toggle('primera', !completa);
  cuerpo.innerHTML = `
    <p class="bv-intro">Encontré esto en tu compu${d.discos?.length > 1 ? ` (en ${d.discos.length} discos)` : ''}:</p>
    ${tiendas ? `<ul class="bv-tiendas">${tiendas}</ul>` : '<p class="nota">Todavía no encontré juegos. Busco en Steam, Microsoft Store/Xbox, Epic, GOG y EA: si instalás alguno, aparece solo.</p>'}
    ${cuentaSteam}
    <ul class="bv-solo">
      <li>Al tocar <b>Jugar</b> respalda tus partidas y pausa la música; al cerrar el juego te dice cuánto jugaste.</li>
      <li>Cuenta tus horas en cualquier tienda, mientras Save Room esté abierto (también junto al reloj).</li>
      <li>Nunca borra nada sin preguntarte: todo va a la Papelera.</li>
    </ul>
    <details class="bv-mas"${completa ? ' open' : ''}><summary>Ver más</summary>
      <h3>Dónde guarda las cosas</h3>
      <ul class="bv-carpetas">
        ${carpeta('Respaldos de partidas', d.respaldos, 'Un .zip por respaldo. Restaurar siempre guarda antes lo que había.')}
        ${carpeta('Tu música', d.musica, 'Cada carpeta con audios es un disco.')}
        ${carpeta('Tus datos', d.datos, 'Estrellas, opiniones, horas y ajustes.')}
      </ul>
      <h3>Copia en Google Drive</h3>
      ${d.drive?.carpeta ? `<label class="bv-drive"><input type="checkbox" data-drive ${d.drive.activo ? 'checked' : ''}>
          <span><b>Copiar cada respaldo de partidas a Google Drive</b><small>Van a ${esc(d.drive.carpeta)} y Drive los sube solo. Si se te rompe la compu, tus partidas siguen en la nube.</small></span></label>`
        : `<p class="nota">Si instalás Google Drive para computadoras, Save Room puede copiar ahí cada respaldo de partidas, y Drive los sube solo.
          <button type="button" class="enlace" data-drive-bajar>Bajar Google Drive</button></p>`}
      <h3>También</h3>
      <ul class="bv-solo">
        ${d.fondos ? '<li>Mientras jugás pausa también el fondo animado de Wallpaper Engine.</li>' : ''}
        ${d.nvidia ? '<li>Lee de la app de NVIDIA la última vez que jugaste y tus capturas.</li>' : ''}
        <li>Mide cuánto ocupa cada juego de a poco, sin calentar la compu. <em>Liberar espacio</em>, debajo de la barra del disco, encuentra lo que sobra.</li>
        <li>Sin internet, lo que lo necesita queda en gris y te explica cómo jugar sin conexión.</li>
      </ul>
      <h3>Atajos</h3>
      <dl class="bv-atajos">${ATAJOS.map(([k, t]) => `<div><dt>${k.split(' + ').map(x => `<kbd>${esc(x)}</kbd>`).join(' + ')}</dt><dd>${esc(t)}</dd></div>`).join('')}</dl>
      <h3>Tus datos en otra PC</h3>
      <p class="nota">Un solo .zip con tus estrellas, opiniones, estados, horas y ajustes. Importar guarda antes lo que tenías.</p>
      <div class="bv-botones">
        <button type="button" class="boton fantasma chico" data-datos-exportar>${icono('bajar')} Exportar mis datos</button>
        <button type="button" class="boton fantasma chico" data-datos-importar>${icono('restaurar')} Importar datos</button>
      </div>
    </details>`;
  // la primera vez el boton principal es el recorrido; desde "?" la guia queda como segunda opcion
  const g = $('#bienvenida [data-guia]'), e = $('#bienvenida [data-empezar]');
  g.textContent = completa ? 'Ver la guía de nuevo' : 'Mostrame cómo se usa (1 min)';
  g.className = completa ? 'boton fantasma' : 'boton';
  e.textContent = completa ? 'Listo' : 'Ya sé, empezar';
  e.className = completa ? 'boton' : 'boton fantasma';
  dlg.showModal();
}
function cerrarBienvenida() { $('#bienvenida').close(); localStorage.bienvenidaVista = '1'; }

document.addEventListener('click', ev => {
  if (ev.target.closest('#btn-ayuda')) return abrirBienvenida(true);
  if (ev.target.id === 'bienvenida' || ev.target.closest('#bienvenida [data-cerrar], #bienvenida [data-empezar], #bienvenida [data-omitir]')) return cerrarBienvenida();
  const a = ev.target.closest('[data-bienvenida-abrir]');
  if (a) api('/api/carpeta', { ruta: a.dataset.bienvenidaAbrir }).catch(fallo);
});
document.addEventListener('change', async ev => {
  const s = ev.target.closest('[data-bv-cuenta]');
  if (!s) return;
  s.disabled = true;
  try {
    await api('/api/steam/cuenta', { id: Number(s.value) });
    await cargar(true);
    aviso('Listo: tus horas y juegos de Steam salen de ' + (s.value === '0' ? 'la cuenta con la sesión abierta.' : s.selectedOptions[0].textContent + '.'));
  } catch (e) { fallo(e); }
  s.disabled = false;
});
$('#bienvenida').addEventListener('close', () => { localStorage.bienvenidaVista = '1'; });
addEventListener('keydown', ev => {
  if (ev.key === '?' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName) && !$('#bienvenida').open) { ev.preventDefault(); abrirBienvenida(true); }
});

// la copia en Google Drive (respaldos.py): prenderla copia tambien los respaldos que ya habia
document.addEventListener('change', async ev => {
  const c = ev.target.closest?.('#bienvenida [data-drive]'); if (!c) return;
  c.disabled = true;
  try {
    const r = await api('/api/drive', { activar: c.checked });
    aviso(r.activo ? (r.copiando ? `Copia en Drive prendida. Copiando ${r.copiando} respaldos que ya tenías…` : 'Copia en Drive prendida.') : 'Copia en Drive apagada. Lo que ya estaba en Drive queda ahí.');
  } catch (e) { c.checked = !c.checked; fallo(e); }
  c.disabled = false;
});
document.addEventListener('click', ev => {
  if (!ev.target.closest('#bienvenida [data-drive-bajar]')) return;
  api('/api/fusiones/abrir', { url: 'https://www.google.com/drive/download/' }).then(() => aviso('Lo abrí en el navegador.')).catch(fallo);
});
