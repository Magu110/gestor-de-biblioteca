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
function pintarEspacio(d) {
  $('#espacio-total').textContent = d.items.length ? `Se pueden liberar ${peso(d.total)}` : '';
  if (!d.items.length) { $('#espacio-lista').innerHTML = '<p class="cargando">No hay nada para liberar. Todo en orden.</p>'; return; }
  const grupos = {};
  for (const i of d.items) (grupos[i.tipo] ||= []).push(i);
  $('#espacio-lista').innerHTML = Object.entries(grupos).map(([tipo, items]) => `
    <section><h3>${ESPACIO_TIPOS[tipo] || tipo} <small>${peso(items.reduce((s, i) => s + i.bytes, 0))}</small></h3>
      <p class="nota">${esc(items[0].nota)}</p>
      <ul>${items.map(i => `<li><span><b>${esc(i.titulo)}</b><small>${peso(i.bytes)}${i.fecha ? ' · ' + fechaCorta(i.fecha) : ''}</small></span>
        ${i.abrir ? `<button type="button" class="icono-boton" data-espacio-abrir="${esc(i.ruta)}" title="Abrir la carpeta" aria-label="Abrir la carpeta">${icono('carpeta')}</button>` : ''}
        <button type="button" class="boton fantasma chico" data-espacio-liberar="${esc(i.ruta)}" data-tipo="${tipo}" data-titulo="${esc(i.titulo)}">A la Papelera</button></li>`).join('')}</ul>
    </section>`).join('') + '<p class="nota">Todo va a la Papelera de Windows: se puede recuperar, y el lugar se libera recién cuando la vaciás.</p>';
}
document.addEventListener('click', async ev => {
  const t = ev.target.closest('[data-espacio], [data-espacio-liberar], [data-espacio-abrir], #espacio [data-cerrar]');
  if (!t) { if (ev.target.id === 'espacio') $('#espacio').close(); return; }
  if ('cerrar' in t.dataset) return $('#espacio').close();
  if ('espacio' in t.dataset) return abrirEspacio();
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
    aviso(`Hay una versión nueva de Save Room: la ${v.ultima} (tenés la ${v.actual}).`, { ms: 15000,
      accion: { texto: 'Ver novedades', fn: () => api('/api/version/abrir', {}).catch(fallo) } });
  } catch { /* sin respuesta de GitHub: la proxima vez */ }
}
setTimeout(revisarVersion, 12000);   // despues de la intro y de cargar todo
addEventListener('conexion', ev => { if (ev.detail.en) revisarVersion(); });
