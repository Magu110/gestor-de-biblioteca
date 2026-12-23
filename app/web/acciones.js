/* Gestor de biblioteca: los toques y teclas de toda la pagina, y el latido que mantiene vivo el servidor.
   Va despues de juegos y ficha, y antes de la musica: su click (que atiende cualquier boton) tiene que ir primero. */
'use strict';

/* ---------- acciones ---------- */
async function alternarMod(input) {
  const { juego } = estado.ficha;
  const activar = input.checked, nombre = input.dataset.mod, ubic = input.dataset.ubic;
  const fila = input.closest('.mod');
  fila.classList.add('moviendo');
  try {
    await api('/api/mod', { id: juego.id, ubicacion: ubic, nombre, activar });
    aviso(`${activar ? 'Activado' : 'Desactivado'}: ${nombre}. Se guardó una copia antes.`, {
      accion: { texto: 'Deshacer', fn: () => api('/api/mod', { id: juego.id, ubicacion: ubic, nombre, activar: !activar }).then(refrescarMods).catch(fallo) },
    });
    await refrescarMods();
  } catch (e) {
    input.checked = !activar; fila.classList.remove('moviendo'); fallo(e);
  }
}
async function refrescarMods() {
  await recargarFicha();
}

async function copiar(boton) {
  try {
    await navigator.clipboard.writeText(boton.dataset.copiar);
    boton.classList.add('hecho'); boton.innerHTML = icono('ok');
    setTimeout(() => { boton.classList.remove('hecho'); boton.innerHTML = icono('copiar'); }, 1400);
    aviso('Ruta copiada.', { ms: 1800 });
  } catch { aviso('No se pudo copiar. Seleccioná la ruta con el mouse y apretá Ctrl+C.', { error: true }); }
}

async function subirArchivos(zona, archivos) {
  const { juego } = estado.ficha;
  for (const f of archivos) {
    zona.textContent = `Instalando ${f.name}…`;
    try {
      await api(`/api/subir?id=${encodeURIComponent(juego.id)}&ubicacion=${encodeURIComponent(zona.dataset.soltar)}&nombre=${encodeURIComponent(f.name)}`, f);
      aviso(`Instalado: ${f.name}`);
    } catch (e) { fallo(e); }
  }
  await recargarFicha();
}

document.addEventListener('click', async ev => {
  const t = ev.target.closest('[data-descartar], [data-arranque], button, [data-ficha]');
  if (t && 'arranque' in t.dataset) {
    ev.stopPropagation();
    const si = marcarArranque(t.dataset.discoId, t.dataset.arranque);
    refrescarListaSonando();   // si esta sonando una lista del amanecer, la toma ya
    t.classList.toggle('si', si); t.setAttribute('aria-pressed', si);
    t.classList.remove('pop'); void t.offsetWidth; t.classList.add('pop');
    return refrescarArranqueDisco(t.dataset.discoId);
  }
  if (t && 'descartar' in t.dataset) { ev.stopPropagation(); return controlReproductor('cerrar'); }
  if (!t) { if (ev.target.id === 'ficha-fondo') cerrarFicha(); return; }
  const j = estado.ficha?.juego;
  if (t.dataset.ficha && musicaAbierta()) cerrarMusica();
  if (t.dataset.ficha) return abrirFicha(t.dataset.ficha, t.dataset.fichaPestana || null);
  if (t.dataset.disco) return musicaAbierta() ? irMusica('disco', t.dataset.disco, t.classList.contains('otro-disco')) : abrirDisco(t.dataset.disco);
  if (t.dataset.musicaIr) return irMusica(t.dataset.musicaIr);
  if ('musicaVolver' in t.dataset) return volverMusica();
  if ('retomar' in t.dataset) return retomar();
  if ('flotante' in t.dataset) return ponerFlotante(rep.vista === 'oculto');
  if (t.dataset.buscarEn) return buscarMusica(t.dataset.buscarEn, t.dataset.q);
  if (t.dataset.yt) return ytDesdeBusqueda(+t.dataset.yt);
  if (t.dataset.albaTodo) {
    albaTodo(t.dataset.albaTodo);
    refrescarListaSonando();
    const y = $('#musica').scrollTop; pintarDiscoMusica(t.dataset.albaTodo); $('#musica').scrollTop = y;
    return;
  }
  if (t.dataset.playDisco) return playDisco(t.dataset.playDisco);
  if ('playFondo' in t.dataset) return playFondo();
  if (t.dataset.temaFondo) return playFondo(+t.dataset.temaFondo);
  if (t.dataset.fuenteFondo) { alternarFuenteFondo(t.dataset.fuenteFondo); return irMusica('fondo'); }
  if ('modoAlba' in t.dataset) { rep.alba = !rep.alba; localStorage.albaMusica = rep.alba ? '1' : '0'; return refrescarPlay(); }
  if (t.dataset.bajarMusica) {
    try { await api('/api/bajar-musica', { id: t.dataset.bajarMusica }); aviso('Steam va a bajar la banda sonora. Cuando termine, tocá Actualizar.'); }
    catch (e) { fallo(e); }
    return;
  }
  if (t.dataset.mini) {
    const que = t.dataset.mini; esconderMenuMini(true);
    if (que === 'sacar') return ponerVista('oculto');
    if (que === 'descartar') return controlReproductor('cerrar');
    if (que === 'esquina') return ponerVista('mini');
    if (que === 'barra') return ponerVista('barra');
    return abrirMusica();
  }
  if (t.dataset.formato) { localStorage.formatoMusica = t.dataset.formato; return pintarDiscoMusica(t.dataset.discoId); }
  if ('cerrarMusica' in t.dataset) return cerrarMusica();
  if ('mostrarRep' in t.dataset) { ponerVista('barra'); return t.setAttribute('hidden', ''); }
  if (t.dataset.tema) {
    let k = +t.dataset.tema;
    rep.lista = null;
    if ('todo' in t.dataset) {
      rep.disco = null;   // un disco nuevo: arranca el azar de cero
      if (rep.azar) k = Math.floor(Math.random() * discoPorId(t.dataset.discoId).formatos[t.dataset.temaFormato].length);
    }
    return tocar(t.dataset.discoId, t.dataset.temaFormato, k);
  }
  if (t.dataset.rep) return controlReproductor(t.dataset.rep);
  if (t.id === 'btn-disquito') return tironArriba ? (tironArriba = false) : rep.disco ? toqueMini('arriba') : (musicaAbierta() ? cerrarMusica() : abrirMusica());
  if (t.id === 'rep-mini') { if (arrastre.recien) return (arrastre.recien = false); return toqueMini(); }
  if (t.id === 'btn-historico') return cambiarModo();
  if (t.id === 'btn-mas-antes') { estado.verAntes = !estado.verAntes; return pintar(false); }
  if (t.id === 'btn-ver-ocultos') { estado.verOcultos = !estado.verOcultos; return pintar(false); }
  if ('steamDescargas' in t.dataset) return api('/api/steam/descargas', {}).then(() => aviso('Abrí las Descargas de Steam: ahí sigue o empieza la actualización.')).catch(fallo);
  if (t.dataset.instalar) return ocupado(t, () => instalarJuego(t.dataset.instalar, t.dataset.donde));
  if (t.dataset.config) return ocupado(t, () => configurar(t.dataset.config, t.dataset.valor || ''));
  if (t.dataset.video) return abrirVisor(+t.dataset.video, true);
  if (t.dataset.ocultar) return ocupado(t, () => ocultarJuego(t.dataset.ocultar === '1'));
  if (t.dataset.desinstalar) return ocupado(t, async () => {
    const conMods = estado.ficha.mods.some(u => !u.soloVer && u.id !== 'workshop' && u.items.length
      && j.instalacion && u.ruta.toLowerCase().startsWith(j.instalacion.toLowerCase()));
    const ok = await confirmar(`¿Desinstalar ${j.nombre}?`, (conMods
      ? 'Primero copio tus mods a MaguFiles\\Juegos\\Respaldos\\Mods, así se conservan. Si son pesados puede tardar un rato.\n\n' : '')
      + (j.tienda === 'steam'
        ? 'Después se abre la ventana de Steam para desinstalarlo. Steam te vuelve a preguntar antes de borrar nada.'
        : 'Después se abre la lista de aplicaciones de Windows. Ahí buscás el juego y lo desinstalás vos.'), 'Seguir', true);
    if (!ok) return;
    if (conMods) aviso('Copiando tus mods…', { ms: 60000 });
    const r = await api('/api/desinstalar', { id: t.dataset.desinstalar });
    $$('.aviso').forEach(a => a.remove());
    const copia = r.copia ? `Copié ${r.copia.cantidad} mods (${peso(r.copia.bytes)}) a Respaldos. ` : '';
    aviso(copia + (r.modo === 'steam' ? 'Steam te va a preguntar si lo desinstala. Después tocá Actualizar.' : 'Buscá el juego en la lista de Windows. Después tocá Actualizar.'), {
      ms: 9000, accion: r.copia ? { texto: 'Ver copia', fn: () => api('/api/carpeta', { ruta: r.copia.destino }).catch(fallo) } : null,
    });
  });
  if (t.dataset.rotar) return rotar(+t.dataset.rotar, true);
  if (t.dataset.conjuntoUsar) return ocupado(t, async () => {
    const n = t.dataset.conjuntoUsar;
    if (!await confirmar(`¿Usar «${n}»?`, 'Quedan activos solo los mods de ese conjunto; los demás pasan a desactivados. Antes se guarda una copia de toda la carpeta.', 'Usar este conjunto')) return;
    const r = await api('/api/mc/conjunto', { accion: 'usar', nombre: n });
    aviso(`«${n}»: ${r.prendidos} activados, ${r.apagados} desactivados.${r.faltan.length ? ` Faltan ${r.faltan.length} que ya no están: ${r.faltan.slice(0, 3).join(', ')}${r.faltan.length > 3 ? '…' : ''}.` : ''}`, { ms: 9000 });
    await refrescarMods();
  });
  if (t.dataset.conjuntoBorrar) return ocupado(t, async () => {
    await api('/api/mc/conjunto', { accion: 'borrar', nombre: t.dataset.conjuntoBorrar }); await cargarMinecraft();
  });
  if (t.dataset.modPapelera) return ocupado(t, async () => {
    if (!await confirmar('¿Mandarlo a la Papelera?', `«${t.dataset.modPapelera}» va a la Papelera de Windows (se puede recuperar) y antes se guarda una copia en Respaldos.`, 'Mandar a la Papelera', true)) return;
    await api('/api/mod/papelera', { id: j.id, ubicacion: t.dataset.ubic, nombre: t.dataset.modPapelera, activo: t.dataset.activo === '1' });
    aviso(`A la Papelera: ${t.dataset.modPapelera}.`); await refrescarMods();
  });
  if (t.dataset.modrinth) return ocupado(t, async () => {
    const r = await api('/api/modrinth/instalar', { proyecto: t.dataset.modrinth, tipo: mcSeccion().tipo, version: estado.mc.version });
    aviso(`Instalado: ${t.dataset.titulo} ${r.version}.`); await refrescarMods();
  });
  if (t.dataset.estadoJuego) return marcarEstado(t).catch(fallo);
  if (t.dataset.hltb) return api('/api/hltb', { id: t.dataset.hltb }).catch(fallo);
  if (t.dataset.jugar && estaJugando(t.dataset.jugar)) {   // ya esta abierto: no se abre otra vez
    const x = estado.jugando.find(y => y.id === t.dataset.jugar);
    return aviso(`${x.nombre} ya está abierto desde hace ${duracion(minutosDesde(x))}. Buscalo con Alt + Tab.`);
  }
  if (t.dataset.jugar) { abriendo.id = t.dataset.jugar; abriendo.t = Date.now(); marcarJugando(); mirarJuego(); }
  if (t.dataset.jugar) return ocupado(t, async () => { const como = await comoAbrir(t.dataset.jugar, ev.shiftKey); if (como === null) return; if (localStorage.pausaAlJugar !== '0') { if (!audio.paused && rep.disco) pausaJuego = Date.now(); audio.pause(); } const r = await api('/api/abrir', { id: t.dataset.jugar, ...como }).catch(e => { abriendo.id = null; marcarJugando(); throw e; }); const bat = textoBateria(r?.bateria); aviso((r?.respaldo ? 'Guardé un respaldo de tus partidas y abro el juego…' : 'Abriendo el juego…') + (enLinea() ? '' : ' ' + ayudaSinConexion(estado.juegos.find(j => j.id === t.dataset.jugar))) + bat, { ms: enLinea() && !bat ? 4500 : 9000 }); });
  if ('cerrar' in t.dataset) return cerrarFicha();
  if (t.dataset.pestana) {
    const cambiar = () => { estado.pestana = t.dataset.pestana; pintarFicha(false); };
    return document.startViewTransition && !MENOS_MOVIMIENTO ? document.startViewTransition(cambiar) : cambiar();
  }
  if (t.dataset.copiar) return copiar(t);
  if (t.dataset.captura) return abrirVisor(+t.dataset.captura);
  if ('mezclarCapturas' in t.dataset) { elegirCapturas(); return pintarFicha(false); }
  if (t.dataset.visorPaso) return mostrarCaptura(visor.i + +t.dataset.visorPaso);
  if ('visorCerrar' in t.dataset) return $('#visor').close();
  if ('visorFondo' in t.dataset) return ocupado(t, async () => {
    const x = visor.lista[visor.i];
    if (!await confirmar('¿Usarla como fondo de pantalla?', 'Se suma a tus fondos de Wallpaper Engine y se pone ahora. Después la podés cambiar o borrar desde la ventana de fondos.', 'Usar como fondo')) return;
    aviso('Armando el fondo…', { ms: 20000 });
    await api('/api/fondos/desde-captura', { id: x.id || estado.ficha.juego.id, n: x.n, video: !!x.video, poner: true });
    $$('.aviso').forEach(a => a.remove()); aviso('Listo: es tu fondo de pantalla.');
    fnd.lista = null; fotoFondoPuesto();   // la ventana de fondos y el boton de arriba la muestran ya
  });
  if ('visorCarpeta' in t.dataset) { const x = visor.lista[visor.i]; return (x.fondo ? api('/api/fondos/carpeta', { id: x.fondo }) : api('/api/carpeta', { ruta: x.ruta, seleccionar: true })).catch(fallo); }
  if ('editarOpinion' in t.dataset) return editarOpinion();
  if ('cancelarOpinion' in t.dataset) return cancelarOpinion();
  if ('guardarOpinion' in t.dataset) return guardarOpinion(t);
  if (t.dataset.estrella) return elegirEstrella(+t.dataset.estrella);
  if (t.dataset.carpeta) return api('/api/carpeta', { ruta: t.dataset.carpeta, seleccionar: 'seleccionar' in t.dataset }).catch(fallo);
  if ('respaldar' in t.dataset) return ocupado(t, async () => {
    t.lastChild.textContent = ' Guardando…';
    const r = await api('/api/respaldar', { id: j.id });
    aviso('Respaldo guardado: ' + r.respaldo.split('\\').pop());
    avisoWindows('Respaldo listo', `${j.nombre}: ${r.respaldo.split('\\').pop()}`);
    await recargarFicha();
  });
  if (t.dataset.restaurar) {
    const ok = await confirmar('¿Restaurar este respaldo?', `Las partidas de ${j.nombre} vuelven a como estaban en ese momento. Antes se guarda un respaldo de cómo están ahora.\n\nCerrá el juego antes de seguir.`, 'Restaurar');
    if (ok) return ocupado(t, async () => { await api('/api/restaurar', { id: j.id, archivo: t.dataset.restaurar }); aviso('Partidas restauradas.'); await recargarFicha(); });
    return;
  }
  if (t.dataset.papelera) {
    const ok = await confirmar('¿Mandar a la Papelera?', `El respaldo «${t.dataset.papelera}» va a la Papelera de reciclaje. Lo podés recuperar desde ahí mientras no la vacíes.`, 'Mandar a la Papelera', true);
    if (ok) return ocupado(t, async () => { await api('/api/respaldo/papelera', { id: j.id, archivo: t.dataset.papelera }); aviso('Respaldo en la Papelera.'); await recargarFicha(); });
    return;
  }
  if (t.dataset.crear) {
    const u = estado.ficha.mods.find(m => m.id === t.dataset.crear);
    const ok = await confirmar('¿Crear la carpeta de mods?', `Se crea esta carpeta vacía:\n${u.ruta}\n\n${u.nota || ''}`, 'Crear carpeta');
    if (ok) return ocupado(t, async () => { await api('/api/mod/crear-carpeta', { id: j.id, ubicacion: u.id }); aviso('Carpeta creada.'); await recargarFicha(); });
    return;
  }
  if (t.dataset.respaldarCarpeta) return ocupado(t, async () => {
    const r = await api('/api/mod/respaldar-carpeta', { id: j.id, ubicacion: t.dataset.respaldarCarpeta });
    aviso('Copia guardada: ' + r.respaldo.split('\\').pop());
    await recargarFicha();
  });
  if (t.dataset.mcfiltro) { estado.mcFiltro = t.dataset.mcfiltro; delete (estado.verMods ||= {})[$('#mc-bloque')?.dataset.ubicacion]; return pintarMinecraft(); }
  // Minecraft: mods, shaders o paquetes de recursos (Modrinth arranca de cero para lo nuevo)
  // Tus numeros: abrir la historia, elegir el año
  if ('numAbrir' in t.dataset) { estado.numAbierto = !estado.numAbierto; pintarNumeros(true); if (estado.numAbierto) cargarAnios(); return; }
  if ('numAnios' in t.dataset) { estado.numAnios = !estado.numAnios; return pintarNumeros(); }
  if (t.dataset.numAnio) { estado.numAnio = t.dataset.numAnio; estado.numAnios = false; return pintarNumeros(true); }
  if (t.dataset.mcSeccion) { estado.mcSeccion = t.dataset.mcSeccion; estado.mrQ = ''; estado.mrCat = ''; return pintarFicha(false); }
  if ('mrAbrir' in t.dataset) { estado.mrAbierto = !estado.mrAbierto; return pintarModrinth(); }
  if ('mrMas' in t.dataset) { mr.ver += DE_A; return buscarModrinth(false); }
  if ('mrTienda' in t.dataset) return abrirModrinthWeb();
  if ('mrCurseforge' in t.dataset) return api('/api/modrinth/abrir', { url: `https://www.curseforge.com/minecraft/search?gameVersion=${encodeURIComponent(estado.mc?.version || '')}` }).catch(fallo);
  if (t.dataset.verMasMods) {
    const clave = t.dataset.verMasMods, ver = estado.verMods ||= {};
    ver[clave] = (ver[clave] || DE_A) + DE_A;
    const u = estado.ficha?.mods.find(x => x.id === clave);
    if (u?.minecraft) return pintarMinecraft();
    const sec = $(`section[data-ubicacion="${CSS.escape(clave)}"]`);
    if (u && sec) sec.outerHTML = bloqueMods(u);
    return;
  }
  if ('mcNoSirven' in t.dataset) { estado.mcVerNoSirven = !estado.mcVerNoSirven; return pintarMinecraft(); }
  if (t.dataset.sugTodas) return ocupado(t, async () => { await api('/api/sugerencia', { accion: t.dataset.sugTodas }); await cargar(true); });
  if ('sugLuego' in t.dataset) { localStorage.sugPospuesto = Date.now(); pintarSugerencias(); return; }
  if (t.dataset.sug) {
    const s = estado.sugerencias[+t.dataset.i];
    return ocupado(t, async () => { await api('/api/sugerencia', { accion: t.dataset.sug, nombre: s.nombre, ruta: s.ruta }); await cargar(true); });
  }
});

// volver a buscar juegos, partidas, mods y capturas (tirando desde arriba de todo: ver encabezado.js)
async function actualizarLista() {
  const antes = new Set([...estado.juegos, ...(estado.ocultos || [])].map(j => j.id));
  await cargar(true);
  const nuevos = estado.juegos.filter(j => !antes.has(j.id)), n = nuevos.length;
  aviso(n ? `Lista actualizada: ${n} ${n === 1 ? 'juego nuevo' : 'juegos nuevos'}.` : 'Lista actualizada.');
  if (n) avisoWindows('Juegos nuevos', nuevos.map(j => j.nombre).slice(0, 4).join(', '));
  return n;
}

document.addEventListener('change', ev => {
  if (ev.target.matches('[data-mod]')) alternarMod(ev.target);
  if (ev.target.id === 'mc-version') { estado.mcVersion = ev.target.value; cargarMinecraft(); }
  if (ev.target.id === 'modrinth-orden') { estado.mrOrden = ev.target.value; buscarModrinth(); }
  if (ev.target.id === 'modrinth-cat') { estado.mrCat = ev.target.value; buscarModrinth(); }
});

document.addEventListener('dragover', ev => {
  const z = ev.target.closest('[data-soltar]');
  if (z) { ev.preventDefault(); z.classList.add('encima'); }
});
document.addEventListener('dragleave', ev => { ev.target.closest?.('[data-soltar]')?.classList.remove('encima'); });
document.addEventListener('drop', ev => {
  const z = ev.target.closest('[data-soltar]');
  ev.preventDefault();
  if (!z) return;
  z.classList.remove('encima');
  if (ev.dataTransfer.files.length) subirArchivos(z, [...ev.dataTransfer.files]);
});

$('#buscar').addEventListener('input', ev => { estado.busqueda = ev.target.value; filtrar(); pintarResultados(); });
// Enter abre el primer juego que quedo a la vista; Esc borra y suelta el buscador
$('#buscar').addEventListener('keydown', ev => {
  const lis = $$('#resultados li[data-k]');
  if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && lis.length) {
    ev.preventDefault(); res.sel = (res.sel + (ev.key === 'ArrowDown' ? 1 : -1) + lis.length) % lis.length; marcarResultado();
  } else if (ev.key === 'Enter') {
    const li = lis[res.sel];
    if (li) { ev.preventDefault(); elegirResultado(+li.dataset.k); }
    else { const b = $('.estante .tapa:not([hidden]) [data-ficha]'); if (b && estado.busqueda.trim()) { ev.preventDefault(); b.click(); } }
  }
  else if (ev.key === 'Escape') { ev.target.value = ''; estado.busqueda = ''; filtrar(); pintarResultados(); ev.target.blur(); }
});
document.addEventListener('keydown', ev => {
  if (ev.target.id === 'opinion-texto') {
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); return guardarOpinion($('[data-guardar-opinion]')); }
    if (ev.key === 'Escape') { ev.preventDefault(); return cancelarOpinion(); }
    return;
  }
  if ($('#visor').open) {
    if (ev.key === 'ArrowRight') mostrarCaptura(visor.i + 1);
    if (ev.key === 'ArrowLeft') mostrarCaptura(visor.i - 1);
    if (ev.key === '+' || ev.key === '=') zoomVisor(visor.z * 1.25);
    if (ev.key === '-') zoomVisor(visor.z * 0.8);
    return;
  }
  if (ev.key === 'Escape' && !$('#confirmar').open) cerrarFicha();
  if (ev.key === '/' && document.activeElement.tagName !== 'INPUT') { ev.preventDefault(); $('#buscar').focus(); }
  // atajos: solo si no estas escribiendo ni hay una ventana abierta
  const tag = document.activeElement.tagName;
  if (ev.ctrlKey || ev.altKey || ev.metaKey || ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || $('dialog[open]')) return;
  const hayMusica = !!audio.src;
  if (ev.key === ' ' && hayMusica && tag !== 'BUTTON') { ev.preventDefault(); controlReproductor('play'); }
  else if (ev.key === 'ArrowRight' && ev.shiftKey && hayMusica) { ev.preventDefault(); controlReproductor('sig'); }
  else if (ev.key === 'ArrowLeft' && ev.shiftKey && hayMusica) { ev.preventDefault(); controlReproductor('ant'); }
  else if (ev.key.toLowerCase() === 'u' && $('#ficha').hidden) {
    const ult = [...estado.juegos].sort(ORDENES.ultima)[0];
    if (ult) { ev.preventDefault(); abrirFicha(ult.id); }
  }
});
$$('[data-filtro-estante]').forEach(b => b.addEventListener('click', () => { estado.filtro = localStorage.filtroEstante = b.dataset.filtroEstante; cerrarFiltros(false); pintarControlesEstante(); filtrar(); reacomodar(); }));
$('#tienda-estante').addEventListener('change', ev => { estado.tienda = ev.target.value; filtrar(); reacomodar(); });
$('#estado-estante').addEventListener('change', ev => { estado.estadoJ = ev.target.value; filtrar(); reacomodar(); });
// la barra de Filtros: Todos abre la fila; Tienda y Estado abren su lista; tocar afuera cierra todo
function cerrarFiltros(todo = true) {
  $$('#filtros .filtro-menu').forEach(m => { m.hidden = true; }); $$('[data-filtro-sub]').forEach(b => b.setAttribute('aria-expanded', 'false'));
  if (todo) { $('#filtros-lista').hidden = true; $('#filtros-abrir').setAttribute('aria-expanded', 'false'); }
}
$('#filtros-abrir').addEventListener('click', () => { const abrir = $('#filtros-lista').hidden; cerrarFiltros(); $('#filtros-lista').hidden = !abrir; $('#filtros-abrir').setAttribute('aria-expanded', abrir); });
$$('[data-filtro-sub]').forEach(b => b.addEventListener('click', () => {
  const m = b.nextElementSibling, abrir = m.hidden; cerrarFiltros(false); m.hidden = !abrir; b.setAttribute('aria-expanded', abrir);
}));
$('#filtros').addEventListener('click', ev => {
  const o = ev.target.closest('[data-filtro-opcion]'); if (!o) return;
  const sel = $(o.dataset.filtroOpcion); sel.value = o.value; sel.dispatchEvent(new Event('change'));
  cerrarFiltros(false); pintarControlesEstante();
});
document.addEventListener('click', ev => { if (!ev.target.closest('#filtros')) cerrarFiltros(); });
$('#orden-estante').addEventListener('change', ev => { estado.orden = localStorage.ordenEstante = ev.target.value; pintar(false); filtrar(); reacomodar(); });
pintarControlesEstante();

/* ---------- mantener vivo el servidor mientras la pagina esta abierta ---------- */
// el latido tambien dice que juego esta abierto (lo ve el servidor cada 30 s): su tapa muestra "Jugando".
// Al cerrarse un juego llega su resumen, y si Jugar habia pausado la musica, vuelve a sonar.
let ultimaTerminada = null;
const duracion = min => min < 60 ? `${min} min` : `${Math.floor(min / 60)} h` + (min % 60 ? ` ${min % 60} min` : '');
function resumenSesion(x) {
  if (!x.minutos) return;
  const texto = `Jugaste ${duracion(x.minutos)} a ${x.nombre}` + (x.respaldo ? ' · partida respaldada' : '')
    + (x.grande ? ' · sus partidas pesan más de 500 MB: no se respaldan solas, hacelo a mano desde la ficha' : '')
    + (x.total > x.minutos ? ` · ${horas(x.total)} en total` : '');
  aviso(texto, { ms: x.grande ? 20000 : 8000 });
  avisoWindows(x.nombre, texto.replace(` a ${x.nombre}`, ''));
}
const latido = (mirar = false) => api('/api/latido', { desde: ultimaTerminada || 0, mirar }).then(r => {
  const antes = estado.jugando?.length || 0, antesIds = (estado.jugando || []).map(x => x.id).join();
  estado.jugando = r.jugando || [];
  if (estado.jugando.some(x => x.id === abriendo.id)) abriendo.id = null;
  marcarJugando();
  // abriste o cerraste un juego: la portada grande pasa a ese (o vuelve a rotar)
  if (antesIds !== estado.jugando.map(x => x.id).join() && estado.juegos?.length) ponerDestacados(estado.juegos.filter(j => j.instalado));
  if (ultimaTerminada !== null) (r.terminadas || []).forEach(resumenSesion);
  if (r.descargaMod) modBajado(r.descargaMod);
  ultimaTerminada = r.ultima || 0;
  if (antes && !estado.jugando.length) retomarMusica();
  return estado.jugando;
}).catch(() => null);

/* ---------- jugando ahora (22/12) ----------
   El boton Jugar dice "Abriendo…" hasta que Save Room ve el juego abierto, y despues "Jugando" con unas barritas.
   Arriba, en la barra, una pastilla con el juego abierto y hace cuanto (lleva a su ficha). La portada grande se queda en el. */
const abriendo = { id: null, t: 0 };
const ABRIENDO_MS = 3 * 60000;   // si en 3 minutos no aparecio el juego, vuelve a decir Jugar
function estaJugando(id) { return !!id && (estado.jugando || []).some(x => x.id === id); }
function estaAbriendo(id) { return !!id && abriendo.id === id && Date.now() - abriendo.t < ABRIENDO_MS; }
function textoJugar(j) {
  if (estaJugando(j.id)) return '<span class="bj-barras" aria-hidden="true"><i></i><i></i><i></i></span> Jugando';
  if (estaAbriendo(j.id)) return '<span class="bj-girando" aria-hidden="true"></span> Abriendo…';
  return `${icono('jugar')} Jugar`;
}
const minutosDesde = x => Math.max(1, Math.round((Date.now() / 1000 - (x.desde || Date.now() / 1000)) / 60));
function marcarJugando() {
  $$('button[data-jugar]').forEach(b => {
    const j = estado.juegos?.find(x => x.id === b.dataset.jugar); if (!j || b.hidden) return;
    const html = textoJugar(j);
    if (b._jt !== html) { b._jt = html; b.innerHTML = html; }
    b.classList.toggle('jugando', estaJugando(j.id));
    b.classList.toggle('abriendo', estaAbriendo(j.id));
    if (b._titulo === undefined) b._titulo = b.title;   // el de siempre (por ejemplo, "se abre sin pasar por Steam")
    b.title = estaJugando(j.id) ? 'Ya está abierto' : estaAbriendo(j.id) ? 'Abriendo: dice "Jugando" apenas Save Room lo ve abierto' : b._titulo;
  });
  const ids = new Set((estado.jugando || []).map(x => x.id));
  $$('.tapa[data-id]').forEach(t => t.classList.toggle('jugando', ids.has(t.dataset.id)));
  const p = $('#jugando-ahora'); if (!p) return;
  const x = estado.jugando?.[0], j = x && estado.juegos?.find(y => y.id === x.id);
  p.hidden = !x;
  document.body.classList.toggle('con-juego', !!x);
  if (!x) return;
  p.dataset.ficha = x.id;
  const mas = estado.jugando.length > 1 ? `<small class="ja-mas">+${estado.jugando.length - 1}</small>` : '';
  const html = `<span class="ja-tapa">${j?.arte?.portada ? `<img src="${urlArte(j, 'portada')}" alt="">` : ''}<i class="ja-vivo" aria-hidden="true"></i></span>
    <span class="ja-texto"><small>Jugando · ${duracion(minutosDesde(x))}</small><b>${esc(x.nombre)}</b></span>${mas}`;
  if (p._html !== html) { p._html = html; p.innerHTML = html; }
  p.title = `Estás jugando a ${x.nombre} desde hace ${duracion(minutosDesde(x))}. Tocá para ver su ficha.`;
  p.setAttribute('aria-label', p.title);
}
// despues de Jugar: se le pide al servidor que mire ya (y de nuevo un rato despues), asi "Jugando" aparece rapido
function mirarJuego() {
  [6000, 15000, 30000, 60000, 120000].forEach(ms => setTimeout(() => { if (abriendo.id) latido(true); }, ms));
  setTimeout(marcarJugando, ABRIENDO_MS + 500);
}

latido();
setInterval(() => latido(), 20000);
addEventListener('pagehide', () => navigator.sendBeacon('/api/adios?t=' + encodeURIComponent(TOKEN)));
addEventListener('pageshow', () => latido());

document.addEventListener('submit', ev => {
  const bm = ev.target.closest('form[data-buscar-musica]');
  if (bm) { ev.preventDefault(); return buscarMusica(bm.dataset.buscarMusica, bm.elements.q.value); }
  const f = ev.target.closest('form[data-form]');
  if (!f) return;
  ev.preventDefault();
  const valor = f.elements.valor.value.trim().replace(/^"|"$/g, '');
  ocupado(f.querySelector('button:not([type=button])'), () => configurar(f.dataset.form, valor));
});
$('#visor').addEventListener('close', () => { const v = $('#visor-video'); v.pause(); v.removeAttribute('src'); v.load(); });

// sin cargador: los juegos rinden menos y la bateria baja rapido
function textoBateria(b) {
  if (!b) return '';
  return ` Estás sin cargador${b.porcentaje != null ? ` (${b.porcentaje} %)` : ''}: el juego va a rendir menos y la batería baja rápido.`;
}

/* ---------- sin conexion: cada tienda tiene su modo sin conexion; Save Room abre el juego igual y avisa que esperar ---------- */
function ayudaSinConexion(j) {
  if (!j || j.abrir_directo) return '';
  return {
    steam: 'Sin conexión, Steam ofrece «Iniciar en modo sin conexión» si ya entraste antes en esta PC. Tus partidas en la nube se suben solas cuando vuelva internet.',
    epic: 'Sin conexión, Epic deja jugar si abriste el juego al menos una vez con internet.',
    xbox: 'Sin conexión, los juegos de Microsoft Store andan si esta PC es tu «dispositivo sin conexión» (Microsoft Store, Configuración, Permisos sin conexión).',
    gog: 'Los juegos de GOG andan sin conexión.',
  }[j.tienda] || '';
}
// al cortarse avisa; al volver, se pone al dia lo que quedo esperando (la lista, la ficha abierta, Modrinth y el reproductor de Spotify)
addEventListener('conexion', ev => {
  if (!ev.detail.en) return aviso('Sin conexión: lo que necesita internet queda en gris (YouTube, Spotify, Modrinth, instalar y los juegos solo en línea). El resto anda igual.', { ms: 7000 });
  aviso('Volvió la conexión: todo anda de nuevo.');
  cargar(false);
  if (estado.ficha) recargarFicha().catch(() => {});
  if (spo.estado?.reproducir && !window.Spotify) { sp.falla = null; $('#sp-sdk')?.remove(); spCargarSdk(); }   // si no pudo cargar sin internet, otra vez
});

// el paso a paso de Xbox: pegar la clave de OpenXBL (se prueba y se guarda en el servidor; la guia se va sola)
api('/api/openxbl').then(r => { estado.openxbl = r.hay; if (r.hay) pintarTiendaAntes(); }).catch(() => {});
api('/api/replay').then(r => { estado.replay = r.hay; if (r.hay) pintarNumeros(); }).catch(() => {});
document.addEventListener('submit', async ev => {
  const f = ev.target.closest('[data-guia-openxbl]'); if (!f) return;
  ev.preventDefault();
  const b = f.querySelector('button'); b.disabled = true; b.textContent = 'Probando…';
  try {
    const r = await api('/api/openxbl/clave', { clave: f.clave.value });
    estado.openxbl = true; pintarTiendaAntes();
    aviso(r.gamertag ? `Listo, ${r.gamertag}: Save Room ya puede hablar con tu Xbox.` : 'Listo: la clave anda y quedó guardada.');
  } catch (e) { fallo(e); b.disabled = false; b.textContent = 'Guardar'; }
});

// "Ordenar por": abre su lista; elegir cambia el select escondido (que hace el resto); tocar afuera la cierra
$('#orden-abrir').addEventListener('click', () => { const m = $('#orden-menu'), abrir = m.hidden; m.hidden = !abrir; $('#orden-abrir').setAttribute('aria-expanded', abrir); });
$('#orden-menu').addEventListener('click', ev => {
  const o = ev.target.closest('[data-orden]'); if (!o) return;
  const sel = $('#orden-estante'); sel.value = o.dataset.orden; sel.dispatchEvent(new Event('change'));
  $('#orden-menu').hidden = true; $('#orden-abrir').setAttribute('aria-expanded', 'false'); pintarControlesEstante();
});
document.addEventListener('click', ev => { if (!ev.target.closest('.orden-propio')) { $('#orden-menu').hidden = true; $('#orden-abrir').setAttribute('aria-expanded', 'false'); } });



/* ---------- desde donde abrir un juego con mods (23/12) ----------
   Si el juego va con mods (o tiene un Script Extender) y se puede abrir de mas de una forma (el Script Extender, el .exe
   directo, la tienda), pregunta. "No volver a preguntar" lo recuerda en el catalogo (abrir_con); Mayus + clic en Jugar
   vuelve a preguntar. Devuelve {} (lo de siempre), {con, recordar} o null si se cancelo. */
async function comoAbrir(id, forzar) {
  let o;
  try { o = await api('/api/abrir/opciones?id=' + encodeURIComponent(id)); } catch { return {}; }
  if (o.opciones.length < 2 || (!o.conMods && !forzar)) return {};
  if (o.recordado && !forzar) return { con: o.recordado };
  const j = estado.juegos.find(x => x.id === id);
  const d = document.createElement('dialog');
  d.className = 'confirmar abrir-con';
  const marcada = o.recordado || o.opciones[0].id;
  d.innerHTML = `<h3>¿Desde dónde abro ${esc(j?.nombre || 'el juego')}?</h3>
    <p>${o.conMods ? 'Tiene mods: algunos solo andan si lo abrís de cierta forma.' : 'Se puede abrir de más de una forma.'}</p>
    <div class="abrir-opciones">${o.opciones.map(x => `<button type="button" class="abrir-opcion" data-con="${esc(x.id)}" aria-pressed="${x.id === marcada}"><b>${esc(x.nombre)}</b><small>${esc(x.detalle)}</small></button>`).join('')}</div>
    <label class="abrir-recordar"><input type="checkbox"${o.recordado ? ' checked' : ''}> No volver a preguntar (Mayús + clic en Jugar vuelve a preguntar)</label>
    <div class="confirmar-botones"><button type="button" class="boton fantasma" data-cerrar-abrir>Cancelar</button><button type="button" class="boton" data-abrir-ya>${icono('jugar')} Jugar</button></div>`;
  document.body.append(d);
  d.showModal();
  return new Promise(res => {
    let elegido = marcada, fin = null;
    d.addEventListener('click', ev => {
      const b = ev.target.closest('[data-con]');
      if (b) { elegido = b.dataset.con; d.querySelectorAll('[data-con]').forEach(x => x.setAttribute('aria-pressed', x === b)); if (ev.detail === 2) d.querySelector('[data-abrir-ya]').click(); return; }
      if (ev.target.closest('[data-abrir-ya]')) { fin = { con: elegido, recordar: d.querySelector('.abrir-recordar input').checked }; d.close(); }
      else if (ev.target.closest('[data-cerrar-abrir]')) d.close();
    });
    d.addEventListener('close', () => { d.remove(); res(fin); }, { once: true });
  });
}


/* ---------- un mod recien bajado (23/12) ----------
   Despues de "Ver en Nexus" en una ficha, el servidor mira tus Descargas una hora; si aparece un mod, el latido lo
   trae aca. Si la ventana no esta a la vista, avisa con Windows y lo ofrece al volver. Antes de instalar, el plan. */
const modsPendientes = [];
function modBajado(m) {
  if (document.hidden) {
    modsPendientes.push(m);
    if (typeof avisoWindows === 'function') avisoWindows('Bajaste un mod', `Volvé a Save Room para instalar ${m.archivo} en ${m.nombre}.`);
    return;
  }
  aviso(`Bajaste ${m.archivo}. ¿Lo instalo en ${m.nombre}?`, { ms: 30000, accion: { texto: 'Instalar', fn: () => instalarModBajado(m).catch(fallo) } });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) modsPendientes.splice(0).forEach(modBajado); });
async function instalarModBajado(m) {
  const p = await api('/api/mods/plan', { id: m.id, ruta: m.ruta });
  if (p.cuantosChoques) throw new Error(`Ya existe ${p.choques[0]}${p.cuantosChoques > 1 ? ` y ${p.cuantosChoques - 1} archivos más` : ''}: no instalé nada. Si es una versión vieja del mod, desactivala primero.`);
  const donde = p.lugares.map(l => `${l.archivos} ${l.archivos === 1 ? 'archivo' : 'archivos'} a ${l.lugar}`).join(', ');
  if (!await confirmar(`¿Instalo ${p.archivo} en ${m.nombre}?`, `Van ${donde}. No se pisa nada de lo que ya tenés, y queda anotado en el historial del juego.`, 'Instalar')) return;
  const r = await api('/api/mods/instalar', { id: m.id, ruta: m.ruta });
  aviso(`Listo: ${p.archivo} quedó instalado en ${m.nombre} (${r.archivos} archivos).`);
  if (estado.ficha?.juego?.id === m.id && typeof abrirFicha === 'function') abrirFicha(m.id);
}
