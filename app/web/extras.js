/* Save Room: el buscador rapido (Ctrl + K), "¿A que juego?", el modo TV, la galeria de capturas y llevar tus datos
   a otra PC. */
'use strict';

/* ---------- ¿A que juego? Sortea entre todos (instalados o no), con mas chances para los que marcaste, los instalados
   y los que no tocas hace rato. Sin conexion, solo los instalados (instalar necesita internet). ---------- */
const sorteo = { ultimo: null };
function sortearJuego() {
  const ahora = Date.now() / 1000, abiertos = new Set((estado.jugando || []).map(x => x.id));
  const cands = estado.juegos.filter(j => (j.instalado || enLinea()) && !abiertos.has(j.id) && !['terminado', 'abandonado'].includes(estadoDe(j.id))
    && !(j.solo_en_linea && !enLinea()) && j.id !== sorteo.ultimo);
  if (!cands.length) return null;
  const peso = j => {
    const dias = j.ultima_vez ? Math.min(180, (ahora - j.ultima_vez) / 86400) : 60;
    return (1 + dias / 30) * ({ pendiente: 3, 'en-curso': 2 }[estadoDe(j.id)] || 1) * (dias < 2 ? .3 : 1) * (j.instalado ? 1.5 : 1);
  };
  let r = Math.random() * cands.reduce((s, j) => s + peso(j), 0);
  for (const j of cands) { r -= peso(j); if (r <= 0) return j; }
  return cands[cands.length - 1];
}
function porQue(j) {
  const e = estadoDe(j.id);
  if (!j.instalado && e !== 'pendiente') {
    if (!j.ultima_vez && !j.minutos) return 'Está en tu biblioteca y todavía no lo jugaste.';
    return `No lo tenés instalado${j.ultima_vez ? `: lo jugaste ${haceCuanto(j.ultima_vez)}` : ''}.`;
  }
  if (e === 'pendiente') return 'Lo marcaste para jugar.';
  if (e === 'en-curso') return 'Lo tenés en curso' + (j.ultima_vez ? `: lo dejaste ${haceCuanto(j.ultima_vez)}.` : '.');
  if (!j.ultima_vez) return 'Todavía no lo abriste desde Save Room.';
  const dias = (Date.now() / 1000 - j.ultima_vez) / 86400;
  return dias > 30 ? `Hace rato que no lo tocás: lo jugaste ${haceCuanto(j.ultima_vez)}.` : `Lo jugaste ${haceCuanto(j.ultima_vez)}.`;
}
function abrirSorteo() {
  const j = sortearJuego(), dlg = $('#sorteo');
  if (!j) return aviso(enLinea() ? 'No hay juegos para sortear.' : 'Sin conexión solo sorteo los instalados, y no hay ninguno.');
  sorteo.ultimo = j.id;
  $('#sorteo-cuerpo').innerHTML = `
    <div class="sorteo-tapa">${imagenTapa(j, '', false)}</div>
    <div class="sorteo-texto">
      <p class="sorteo-pre">¿Y si jugás a…</p>
      <h2>${esc(j.nombre)}</h2>
      <p class="tenue">${esc(porQue(j))}${j.minutos ? ` Llevás ${horas(j.minutos)}.` : ''}</p>
      <div class="sorteo-botones">
        ${botonJugar(j)}
        <button type="button" class="boton fantasma" data-sorteo-ficha="${j.id}">Ver ficha</button>
        <button type="button" class="boton fantasma" data-sorteo-otro>${icono('mezclar')} Otro</button>
      </div>
    </div>`;
  if (!dlg.open) dlg.showModal();
  else if (!MENOS_MOVIMIENTO) $('#sorteo-cuerpo').animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
}

/* ---------- modo TV: todo mas grande y a pantalla completa, para el joystick desde el sillon ---------- */
function modoTV(si = !document.body.classList.contains('modo-tv')) {
  document.body.classList.toggle('modo-tv', si);
  if (si) document.documentElement.requestFullscreen?.().catch(() => { });
  else if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
  aviso(si ? 'Modo TV: todo más grande. Se sale con el botón de arriba, con Select del joystick o desde Ctrl + K.' : 'Modo TV apagado.');
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('modo-tv')) document.body.classList.remove('modo-tv'); });

/* ---------- galeria: las capturas de todos los juegos juntas, por mes ---------- */
async function abrirGaleria() {
  const dlg = $('#galeria'), cuerpo = $('#galeria-cuerpo');
  cuerpo.innerHTML = `<p class="cargando">${icono('recargar').replace('<svg', '<svg class="girar"')} Juntando tus capturas…</p>`;
  $('#galeria-total').textContent = '';
  if (!dlg.open) dlg.showModal();
  let d;
  try { d = await api('/api/capturas/todas'); } catch (e) { cuerpo.innerHTML = `<p class="cargando">${esc(e.message)}</p>`; return; }
  const lista = d.capturas.map(x => ({ ...x, src: urlCaptura(x.id, x.n) }));
  galeria.lista = lista;
  $('#galeria-total').textContent = d.total ? `${d.total} capturas${d.total > lista.length ? ` (las ${lista.length} más nuevas)` : ''}` : '';
  if (!lista.length) { cuerpo.innerHTML = '<p class="cargando">Todavía no hay capturas. Las de Steam, Xbox Game Bar y NVIDIA aparecen solas.</p>'; return; }
  const mes = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric' });
  let html = '', actual = '';
  lista.forEach((x, i) => {
    const m = mes.format(new Date(x.fecha * 1000));
    if (m !== actual) { html += `${actual ? '</div>' : ''}<h3>${m[0].toUpperCase() + m.slice(1)}</h3><div class="galeria-grilla">`; actual = m; }
    html += `<button type="button" class="galeria-foto" data-galeria="${i}" title="${esc(x.nombre)} · ${esc(fechaCorta(x.fecha))}">
      <img src="${urlMiniatura(x.id, x.n)}" alt="${esc(x.nombre)}" loading="lazy" decoding="async"><span>${esc(x.nombre)}</span></button>`;
  });
  cuerpo.innerHTML = html + '</div>';
}
const galeria = { lista: [] };

/* ---------- tus datos: exportar a un .zip, importar uno ---------- */
async function exportarDatos(b) {
  await ocupado(b, async () => {
    const r = await api('/api/datos/exportar', {});
    aviso(`Listo: ${r.archivos} archivos en un .zip, en tu carpeta de respaldos. Ahí lo podés copiar a otra PC.`, { ms: 8000 });
  });
}
function importarDatos() {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.zip' });
  input.onchange = async () => {
    const f = input.files[0]; if (!f) return;
    if (!await confirmar('¿Importar estos datos?', `Se reemplazan tus estrellas, opiniones, estados, horas y ajustes por los de «${f.name}». Antes guardo un .zip con los que tenés ahora.`, 'Importar', true)) return;
    try {
      const r = await api('/api/datos/importar', f);
      aviso(`Importados ${r.archivos} archivos. Lo que había quedó guardado en «antes de importar».`, { ms: 8000 });
      cargar(false);
    } catch (e) { fallo(e); }
  };
  input.click();
}

/* ---------- buscador rapido: Ctrl + K. Juegos y acciones con el teclado ---------- */
const paleta = { items: [], sel: 0 };
function accionesPaleta() {
  const claro = document.documentElement.classList.contains('claro');
  return [
    { t: '¿A qué juego? Sortear uno', k: 'sortear azar random que jugar sugerir', f: abrirSorteo, i: 'mezclar' },
    { t: 'Liberar espacio', k: 'disco lugar papelera borrar', f: abrirEspacio, i: 'papelera' },
    { t: 'Galería de capturas', k: 'fotos capturas screenshots imagenes', f: abrirGaleria, i: 'fondos' },
    { t: 'Agregar un juego (port, emulador o suelto)', k: 'agregar sumar nuevo juego port emulador exe suelto', f: abrirAgregarJuego, i: 'mas' },
    { t: 'Música', k: 'musica canciones spotify youtube', f: () => abrirMusicaArriba(), i: 'nota' },
    typeof abrirFondos === 'function' && { t: 'Fondos de pantalla', k: 'wallpaper fondos', f: abrirFondos, i: 'fondos' },
    { t: document.body.classList.contains('modo-tv') ? 'Salir del modo TV' : 'Modo TV (pantalla grande)', k: 'tv sillon joystick grande pantalla completa', f: () => modoTV(), i: 'flotante' },
    { t: claro ? 'Modo oscuro' : 'Modo claro', k: 'tema claro oscuro colores', f: () => ponerClaro(!claro), i: 'alba' },
    { t: 'Actualizar la lista de juegos', k: 'recargar refrescar buscar juegos nuevos', f: () => cargar(true), i: 'recargar' },
    { t: 'Exportar mis datos', k: 'exportar backup otra pc llevar', f: () => exportarDatos(null), i: 'bajar' },
    { t: 'Importar datos', k: 'importar restaurar otra pc', f: importarDatos, i: 'restaurar' },
    { t: 'Cómo funciona · atajos', k: 'ayuda atajos teclado bienvenida tutorial', f: () => abrirBienvenida(true), i: 'aviso' },
  ].filter(Boolean);
}
function abrirPaleta() {
  const dlg = $('#paleta');
  if (dlg.open) return;
  $('#paleta-q').value = '';
  pintarPaleta();
  dlg.showModal();
  $('#paleta-q').focus();
}
function pintarPaleta() {
  const q = sinAcentos($('#paleta-q').value.trim());
  const acciones = accionesPaleta().map(a => ({ ...a, tipo: 'Acción' }));
  let items;
  if (!q) {
    const ultimos = [...estado.juegos].filter(j => j.instalado).sort(ORDENES.ultima).slice(0, 5)
      .map(j => ({ t: j.nombre, tipo: 'Jugaste hace poco', f: () => abrirFicha(j.id), j }));
    items = [...ultimos, ...acciones];
  } else {
    const palabras = q.split(/\s+/);
    const pasa = texto => palabras.every(p => texto.includes(p));
    const juegos = estado.juegos.filter(j => pasa(sinAcentos(j.nombre))).slice(0, 8);
    items = [
      ...juegos.flatMap(j => [{ t: j.nombre, tipo: 'Ficha', f: () => abrirFicha(j.id), j },
        ...(j.instalado ? [{ t: `Jugar a ${j.nombre}`, tipo: 'Jugar', f: () => jugarDesdePaleta(j), i: 'jugar' }] : [])]),
      ...acciones.filter(a => pasa(sinAcentos(a.t + ' ' + a.k))),
    ];
    if (/^jug|^jue/.test(q) && !juegos.length) items = acciones.filter(a => a.f === abrirSorteo).concat(items);
  }
  paleta.items = items.slice(0, 14); paleta.sel = 0;
  $('#paleta-lista').innerHTML = paleta.items.length ? paleta.items.map((x, n) => `
    <li role="option" id="paleta-${n}" aria-selected="${n === 0}" data-paleta="${n}">
      ${x.j ? `<span class="paleta-mini">${imagenTapa(x.j, '', true)}</span>` : `<span class="paleta-icono">${icono(x.i || 'flecha')}</span>`}
      <span class="paleta-t">${esc(x.t)}</span><small>${esc(x.tipo)}</small></li>`).join('') : '<li class="paleta-nada">Nada con eso.</li>';
  $('#paleta-q').setAttribute('aria-activedescendant', paleta.items.length ? 'paleta-0' : '');
}
function marcarPaleta(n) {
  if (!paleta.items.length) return;
  paleta.sel = (n + paleta.items.length) % paleta.items.length;
  $$('#paleta-lista [data-paleta]').forEach(li => li.setAttribute('aria-selected', +li.dataset.paleta === paleta.sel));
  $(`#paleta-${paleta.sel}`)?.scrollIntoView({ block: 'nearest' });
  $('#paleta-q').setAttribute('aria-activedescendant', `paleta-${paleta.sel}`);
}
function elegirPaleta(n = paleta.sel) {
  const x = paleta.items[n]; if (!x) return;
  $('#paleta').close();
  x.f();
}
function jugarDesdePaleta(j) {
  const b = document.createElement('button'); b.dataset.jugar = j.id; b.hidden = true;
  if (j.solo_en_linea) b.dataset.necesitaRed = `Sin conexión: ${j.nombre} solo se juega en línea.`;
  document.body.append(b); b.click(); setTimeout(() => b.remove(), 3000);
}

$('#paleta-q').addEventListener('input', pintarPaleta);
$('#paleta-q').addEventListener('keydown', ev => {
  if (ev.key === 'ArrowDown') { ev.preventDefault(); marcarPaleta(paleta.sel + 1); }
  else if (ev.key === 'ArrowUp') { ev.preventDefault(); marcarPaleta(paleta.sel - 1); }
  else if (ev.key === 'Enter') { ev.preventDefault(); elegirPaleta(); }
  else if (ev.key === 'Escape') { ev.preventDefault(); $('#paleta').close(); }   // de una: en un campo de busqueda, el primer Esc solo borraria el texto
});
addEventListener('keydown', ev => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') { ev.preventDefault(); abrirPaleta(); }
}, true);

document.addEventListener('click', ev => {
  const t = ev.target;
  const p = t.closest('[data-paleta]'); if (p) return elegirPaleta(+p.dataset.paleta);
  if (t.id === 'paleta') return $('#paleta').close();
  if (t.closest('[data-sorteo]')) return abrirSorteo();
  if (t.closest('[data-sorteo-otro]')) return abrirSorteo();
  const sf = t.closest('[data-sorteo-ficha]'); if (sf) { $('#sorteo').close(); return abrirFicha(sf.dataset.sorteoFicha); }
  if (t.id === 'sorteo' || t.closest('#sorteo [data-cerrar]')) return $('#sorteo').close();
  if (t.closest('#sorteo [data-jugar], #sorteo [data-instalar]')) setTimeout(() => $('#sorteo').open && $('#sorteo').close(), 400);
  if (t.closest('[data-galeria-abrir]')) return abrirGaleria();
  const g = t.closest('[data-galeria]');
  if (g) return abrirVisorDe(null, galeria.lista, +g.dataset.galeria);
  if (t.id === 'galeria' || t.closest('#galeria [data-cerrar]')) return $('#galeria').close();
  if (t.closest('[data-salir-tv]')) return modoTV(false);
  const ex = t.closest('[data-datos-exportar]'); if (ex) return exportarDatos(ex);
  if (t.closest('[data-datos-importar]')) return importarDatos();
});

/* ---------- Agregar un juego (20/12): un port, un emulador o uno suelto, que ninguna tienda conoce ----------
   Se elige el .exe (la ventana de Windows o pegando la ruta), se propone el nombre de su carpeta y, si se quiere, una
   portada. Lo demas (partidas, fondo) se completa despues en su ficha. */
function abrirAgregarJuego() {
  const dlg = $('#agregar-juego'), f = $('#agregar-form');
  f.reset(); f.dataset.nombreTocado = '';
  dlg.showModal();
  f.exe.focus();
}
async function elegirParaAgregar(cual) {
  const f = $('#agregar-form'), b = f.querySelector(`[data-agregar-elegir="${cual}"]`);
  b.disabled = true;
  try {
    const r = await api(cual === 'exe' ? '/api/elegir-exe' : '/api/elegir-imagen', {});
    if (r.ruta) {
      f[cual].value = r.ruta;
      if (cual === 'exe' && r.nombre && !f.dataset.nombreTocado) f.nombre.value = r.nombre;
    }
  } catch (e) { fallo(e); }
  b.disabled = false;
}
document.addEventListener('click', ev => {
  const t = ev.target;
  if (t.closest('[data-agregar-juego]')) return abrirAgregarJuego();
  const el = t.closest('[data-agregar-elegir]');
  if (el) return elegirParaAgregar(el.dataset.agregarElegir);
  if (t.closest('[data-agregar-cancelar]') || t.id === 'agregar-juego') return $('#agregar-juego').close();
});
$('#agregar-form').addEventListener('input', ev => { if (ev.target.name === 'nombre') ev.currentTarget.dataset.nombreTocado = '1'; });
$('#agregar-form').addEventListener('submit', async ev => {
  ev.preventDefault();
  const f = ev.currentTarget, boton = f.querySelector('[value="agregar"]');
  boton.disabled = true;
  try {
    const r = await api('/api/juego/agregar', { exe: f.exe.value, nombre: f.nombre.value, portada: f.portada.value || null });
    $('#agregar-juego').close();
    await cargar(true);
    aviso(`Listo: ${f.nombre.value} está en tu biblioteca.`, { accion: { texto: 'Ver ficha', fn: () => abrirFicha(r.id) } });
  } catch (e) { fallo(e); }
  boton.disabled = false;
});

