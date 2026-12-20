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

/* ---------- Actualizaciones (19/12): el rulito del encabezado abre el apartado; con version nueva lleva un puntito ----------
   Busca en GitHub (sola una vez por hora, al abrir el panel o con "Buscar ahora"), muestra lo que trae cada version que te falta
   y "Actualizar ahora" la baja e instala sola: sin preguntas, cierra Save Room y lo vuelve a abrir (tus datos no se tocan). */
const vers = { v: null, buscando: false, bajando: null };

async function revisarVersion(forzar = false) {
  if (!enLinea() && !forzar) return pintarVersiones();
  vers.buscando = true; pintarVersiones();
  try { vers.v = await api('/api/version' + (forzar ? '?forzar=1' : '')); } catch { /* sin respuesta: queda lo de antes */ }
  vers.buscando = false;
  pintarVersiones();
  const v = vers.v;
  if (!v?.hay || $('#versiones').open || (localStorage.versionAvisada === v.ultima && !v.simulada) || (forzar && vers.avisado)) return;
  localStorage.versionAvisada = v.ultima; vers.avisado = true;   // en la simulacion, el cartel sale cada vez que se abre Save Room   // el cartel, una vez por version; el puntito queda hasta actualizar
  aviso(`Hay una versión nueva de Save Room: la ${v.ultima}.`, { ms: 15000, accion: { texto: 'Ver qué trae', fn: abrirVersiones } });
}

function abrirVersiones() {
  const dlg = $('#versiones');
  pintarVersiones();
  if (!dlg.open) dlg.showModal();
  // al abrirlo busca siempre, salvo que haya buscado hace menos de un minuto (20/12: antes esperaba 10 minutos, y una
  // version publicada en ese rato no aparecia hasta tocar "Buscar ahora")
  if (!vers.buscando && !vers.bajando && enLinea() && (!vers.v?.buscada || Date.now() - new Date(vers.v.buscada) > 60000)) revisarVersion(true);
}

// las notas de cada version (las escribe .github/version.py): "## Titulo" y "- item"
function notasHtml(t) {
  const lineas = String(t || '').split(/\r?\n/), out = [];
  let lista = false;
  for (const l of lineas) {
    if (/^##\s*Instalar/i.test(l)) break;   // como instalar ya lo hace el boton
    const h = l.match(/^#{1,3}\s+(.+)/), it = l.match(/^\s*[-*]\s+(.+)/);
    if (!it && lista) { out.push('</ul>'); lista = false; }
    if (h) out.push(`<h4>${esc(h[1])}</h4>`);
    else if (it) { if (!lista) { out.push('<ul>'); lista = true; } out.push(`<li>${esc(it[1])}</li>`); }
    else if (l.trim()) out.push(`<p>${esc(l.trim())}</p>`);
  }
  if (lista) out.push('</ul>');
  return out.join('') || '<p class="nota">Sin notas.</p>';
}

const fechaVersion = f => f ? new Date(f + 'T12:00:00').toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

function pintarVersiones() {
  const v = vers.v, punto = $('#btn-versiones .punto-version');
  if (punto) punto.hidden = !v?.hay;
  $('#btn-versiones')?.classList.toggle('hay-version', !!v?.hay && !vers.bajando);   // brilla en celeste, lento, hasta actualizar
  $('#btn-versiones')?.classList.toggle('buscando', vers.buscando || !!vers.listaBuscando);
  const dlg = $('#versiones');
  if (!dlg) return;
  $('#versiones-actual').textContent = v?.actual ? 'Tenés la ' + v.actual + (v.simulada ? ' (simulación)' : '') : '';
  const cuerpo = $('#versiones-cuerpo');
  let arriba;
  if (vers.bajando) {
    const a = vers.bajando, pc = a.total ? Math.round(a.hecho / a.total * 100) : 0;
    arriba = a.estado === 'instalando'
      ? `<div class="vers-estado listo"><b>Instalando la ${esc(v?.ultima || '')}…</b><span>Save Room se cierra y en un ratito se vuelve a abrir solo, ya actualizado.</span></div>`
      : `<div class="vers-estado"><b>Bajando la ${esc(v?.ultima || '')}… ${a.total ? pc + ' %' : peso(a.hecho)}</b>
           <div class="vers-barra"><i style="width:${pc}%"></i></div><span>Cuando termine se instala sola. Podés seguir usando Save Room.</span></div>`;
  } else if (v?.hay) {
    arriba = `<div class="vers-estado nueva"><b>Hay una versión nueva: la ${esc(v.ultima)}</b>
      <span>${v.puede_instalar ? `Se baja${v.bytes ? ' (' + peso(v.bytes) + ')' : ''}, se instala sola y Save Room se vuelve a abrir. Tus datos, juegos y partidas no se tocan.`
        : v.instalada ? 'No encontré el instalador de esta versión: bajalo desde GitHub.'
        : 'Esta copia es la del código (no la instalada): se pone al día con git.'}</span>
      <div class="vers-botones">${v.puede_instalar ? '<button type="button" class="boton primario" data-vers-instalar>Actualizar ahora</button>' : ''}
        <button type="button" class="boton fantasma" data-vers-github>Ver en GitHub</button></div></div>`;
  } else {
    const cuando = v?.buscada ? new Date(v.buscada).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : '';
    arriba = `<div class="vers-estado"><b>${vers.buscando ? 'Buscando…' : !enLinea() ? 'Sin internet' : v?.actual ? 'Estás al día' : 'Todavía no busqué'}</b>
      <span>${!enLinea() ? 'Busco versiones nuevas cuando vuelva la conexión.' : cuando ? 'Busqué a las ' + cuando + '.' : 'Busco solo cada tanto, con internet.'}</span>
      ${v && v.instalada === false ? '<span class="vers-codigo">Esta es la copia del código (la de la carpeta del proyecto): siempre tiene lo último y se pone al día con git. Actualizar desde acá es para la versión instalada con el setup.</span>' : ''}</div>`;
  }
  const buscar = `<button type="button" class="boton fantasma vers-buscar${vers.buscando ? ' girando' : ''}" data-vers-buscar ${vers.buscando || vers.bajando || !enLinea() ? 'disabled' : ''}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5a8 8 0 0 0-14.3-4.9"/><path d="M5.2 3.6v3.3h3.3"/><path d="M4 12.5a8 8 0 0 0 14.3 4.9"/><path d="M18.8 20.4v-3.3h-3.3"/></svg>Buscar ahora</button>`;
  const lista = (v?.novedades || []).map(n => `<section class="vers-item${n.version === v.actual ? ' tuya' : ''}">
      <h3>${esc(n.version)} <small>${n.version === v.actual ? 'la que tenés' : ''}${n.fecha ? (n.version === v.actual ? ' · ' : '') + fechaVersion(n.fecha) : ''}</small></h3>
      ${notasHtml(n.notas)}</section>`).join('');
  cuerpo.innerHTML = arriba + buscar + (lista ? `<h3 class="vers-sub">${v.hay ? 'Lo que trae' : 'Lo último'}</h3>${lista}` : '');
}

async function actualizarSaveRoom() {
  const v = vers.v;
  if (!v?.puede_instalar || vers.bajando) return;
  if (v.simulada) return simularActualizacion(v);
  try { await api('/api/version/instalar', {}); } catch (e) { return fallo(e); }
  vers.bajando = { estado: 'bajando', hecho: 0, total: v.bytes || 0 };
  pintarVersiones();
  const paso = async () => {
    const a = await api('/api/version/avance', {}).catch(() => null);
    if (!a && vers.bajando?.estado === 'instalando') return;   // el servidor ya se apago para dejar instalar: es lo esperado
    if (!a || a.estado === 'error') {
      vers.bajando = null; pintarVersiones();
      return aviso('No se pudo bajar: ' + (a?.error || 'sin respuesta') + '. Probá de nuevo o bajala desde GitHub.', { error: true });
    }
    vers.bajando = a; pintarVersiones();
    if (a.estado === 'listo') {   // sin instalacion sola (la copia del codigo, o Linux): se abrio el instalador
      vers.bajando = null; pintarVersiones();
      return aviso('Listo: se abrió el instalador. Seguí sus pasos.', { ms: 9000 });
    }
    if (a.estado === 'instalando' && !$('#versiones').open) $('#versiones').showModal();
    setTimeout(paso, a.estado === 'instalando' ? 1500 : 700);
  };
  paso();
}

// 20/12: el boton tambien vuelve a buscar juegos, partidas, mods y capturas (como el tiron corto desde arriba)
async function actualizarDesdeBoton() {
  if (vers.listaBuscando) return;
  vers.listaBuscando = true; pintarVersiones();
  try { await actualizarLista(); } catch (e) { fallo(e); }
  vers.listaBuscando = false; pintarVersiones();
}

// la simulacion (datos/simular-version.txt en la copia del codigo): el mismo recorrido, sin bajar ni instalar nada
async function simularActualizacion(v) {
  const total = v.bytes || 12e6;
  for (let pc = 0; pc <= 100; pc += 4) {
    vers.bajando = { estado: 'bajando', hecho: total * pc / 100, total };
    pintarVersiones();
    await new Promise(r => setTimeout(r, 160));
  }
  vers.bajando = { estado: 'instalando' }; pintarVersiones();
  await new Promise(r => setTimeout(r, 4000));
  vers.bajando = null; pintarVersiones();
  aviso('Simulación: en la versión instalada, acá Save Room se cierra, se instala la nueva y se vuelve a abrir solo.', { ms: 9000 });
}

document.addEventListener('click', ev => {
  const t = ev.target;
  if (t.closest('#btn-versiones')) { abrirVersiones(); return actualizarDesdeBoton(); }
  if (t.closest('#versiones [data-cerrar]')) return $('#versiones').close();
  if (t.closest('[data-vers-buscar]')) return revisarVersion(true);
  if (t.closest('[data-vers-instalar]')) return actualizarSaveRoom();
  if (t.closest('[data-vers-github]')) return api('/api/version/abrir', {}).catch(fallo);
});
setTimeout(() => revisarVersion(true), 12000);   // al abrir Save Room, despues de la intro: busca en el momento
addEventListener('conexion', ev => { if (ev.detail.en) revisarVersion(); else pintarVersiones(); });
