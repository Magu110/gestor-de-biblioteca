/* Save Room: el panel Espacio (lo que se puede mandar a la Papelera para liberar lugar) y el aviso de version nueva. */
'use strict';

/* ---------- Espacio: se abre con "Liberar espacio", debajo de la barra del disco ---------- */
const ESPACIO_TIPOS = { restos: 'Restos de instalaciones', shaders: 'Caché de shaders de Steam', temporales: 'Temporales de Steam', respaldos: 'Respaldos automáticos viejos', video: 'Videos pesados' };
async function abrirEspacio() {
  const dlg = $('#espacio'), lista = $('#espacio-lista');
  lista.innerHTML = `<p class="cargando">${icono('recargar').replace('<svg', '<svg class="girar"')} Midiendo sin apuro (la primera vez puede tardar un poco)…</p>`;
  $('#espacio-total').textContent = '';
  dlg.showModal();
  try { pintarEspacio(await api('/api/espacio')); }
  catch (e) { lista.innerHTML = `<p class="cargando">${esc(e.message)}</p>`; }
}
// juegos grandes que no abris hace meses: no van a la Papelera, se desinstalan desde su ficha (con su tienda)
function olvidadosHtml(l) {
  if (!l?.length) return '';
  return `<section class="espacio-olvidados"><h3>Juegos grandes que no abrís hace meses <small>${peso(l.reduce((s, j) => s + j.bytes, 0))}</small></h3>
    <p class="nota">Si no los vas a jugar pronto, desinstalarlos libera mucho. Tus partidas quedan en la PC y, si los reinstalás, las encuentran solas.</p>
    <ul>${l.map(j => `<li><span><b>${esc(j.nombre)}</b><small>${peso(j.bytes)} · ${esc(TIENDAS[j.tienda] || j.tienda || '')} · jugado ${esc(haceCuanto(j.ultima))}</small></span>
      <button type="button" class="boton fantasma chico" data-espacio-ficha="${esc(j.id)}">Ver para desinstalar</button></li>`).join('')}</ul></section>`;
}
function pintarEspacio(d) {
  $('#espacio-total').textContent = d.items.length ? `Se pueden liberar ${peso(d.total)}` : '';
  if (!d.items.length) { $('#espacio-lista').innerHTML = '<p class="cargando">No hay nada para mandar a la Papelera. Todo en orden.</p>' + olvidadosHtml(d.olvidados); return; }
  const grupos = {};
  for (const i of d.items) (grupos[i.tipo] ||= []).push(i);
  $('#espacio-lista').innerHTML = Object.entries(grupos).map(([tipo, items]) => `
    <section><h3>${ESPACIO_TIPOS[tipo] || tipo} <small>${peso(items.reduce((s, i) => s + i.bytes, 0))}</small></h3>
      <p class="nota">${esc(items[0].nota)}</p>
      <ul>${items.map(i => `<li><span><b>${esc(i.titulo)}</b><small>${peso(i.bytes)}${i.fecha ? ' · ' + fechaCorta(i.fecha) : ''}</small></span>
        ${i.abrir ? `<button type="button" class="icono-boton" data-espacio-abrir="${esc(i.ruta)}" title="Abrir la carpeta" aria-label="Abrir la carpeta">${icono('carpeta')}</button>` : ''}
        <button type="button" class="boton fantasma chico" data-espacio-liberar="${esc(i.ruta)}" data-tipo="${tipo}" data-titulo="${esc(i.titulo)}">A la Papelera</button></li>`).join('')}</ul>
    </section>`).join('') + '<p class="nota">Todo va a la Papelera de Windows: se puede recuperar, y el lugar se libera recién cuando la vaciás.</p>'
    + olvidadosHtml(d.olvidados);
}
document.addEventListener('click', async ev => {
  const t = ev.target.closest('[data-espacio], [data-espacio-liberar], [data-espacio-abrir], [data-espacio-ficha], #espacio [data-cerrar]');
  if (!t) { if (ev.target.id === 'espacio') $('#espacio').close(); return; }
  if ('cerrar' in t.dataset) return $('#espacio').close();
  if ('espacio' in t.dataset) return abrirEspacio();
  if (t.dataset.espacioFicha) { $('#espacio').close(); return abrirFicha(t.dataset.espacioFicha, 'config'); }
  if (t.dataset.espacioAbrir) return api('/api/carpeta', { ruta: t.dataset.espacioAbrir }).catch(fallo);
  const { tipo, titulo } = t.dataset;
  const texto = tipo === 'respaldos' ? 'Quedan los más nuevos; los que hiciste a mano no se tocan.' : tipo === 'video' ? 'Es una grabación tuya: si la querés, guardala en otro lado antes.' : 'Va a la Papelera de Windows: se puede recuperar.';
  if (!await confirmar(`¿${titulo} a la Papelera?`, texto, 'Mandar a la Papelera', true)) return;
  ocupado(t, async () => {
    await api('/api/espacio/liberar', { ruta: t.dataset.espacioLiberar });
    t.closest('li').remove();
    aviso('Listo: está en la Papelera.');
  });
});

/* ---------- version nueva: una vez por version, si hay internet ---------- */
async function revisarVersion() {
  if (!enLinea()) return;
  try {
    const v = await api('/api/version');
    if (!v.hay || localStorage.versionAvisada === v.ultima) return;
    localStorage.versionAvisada = v.ultima;
    aviso(`Hay una versión nueva de Save Room: la ${v.ultima} (tenés la ${v.actual}).`, { ms: 20000,
      accion: v.puede_instalar ? { texto: 'Actualizar ahora', fn: () => actualizarSaveRoom(v) } : { texto: 'Ver novedades', fn: () => api('/api/version/abrir', {}).catch(fallo) } });
  } catch { /* sin respuesta de GitHub: la proxima vez */ }
}
// baja el instalador de GitHub y lo abre: el instalador pregunta y cierra Save Room para reemplazarlo
async function actualizarSaveRoom(v) {
  if (!await confirmar(`¿Actualizar a la ${v.ultima}?`, 'Bajo el instalador nuevo y lo abro. Te pide cerrar Save Room y en un minuto queda actualizado. Tus datos no se tocan.', 'Actualizar')) return;
  try { await api('/api/version/instalar', {}); } catch (e) { return fallo(e); }
  const paso = async () => {
    const a = await api('/api/version/avance', {}).catch(() => null);
    const viejo = $('.aviso.bajando-version');
    if (a?.estado === 'bajando' && viejo) {   // el mismo cartel, con el numero al dia (sin parpadear)
      viejo.querySelector('span').textContent = `Bajando la versión nueva… ${a.total ? Math.round(a.hecho / a.total * 100) + ' %' : peso(a.hecho)}`;
      return setTimeout(paso, 1000);
    }
    viejo?.remove();
    if (!a || a.estado === 'error') return aviso('No se pudo bajar: ' + (a?.error || 'sin respuesta') + '. Probá desde GitHub.', { error: true, accion: { texto: 'Ver novedades', fn: () => api('/api/version/abrir', {}) } });
    if (a.estado === 'listo') return aviso('Listo: se abrió el instalador. Seguí sus pasos.', { ms: 9000 });
    aviso('Bajando la versión nueva…', { ms: 10 * 60000 });
    $$('.aviso').at(-1)?.classList.add('bajando-version');
    setTimeout(paso, 1000);
  };
  paso();
}
setTimeout(revisarVersion, 12000);   // despues de la intro y de cargar todo
addEventListener('conexion', ev => { if (ev.detail.en) revisarVersion(); });
