/* Gestor de biblioteca: los sonidos de la apertura y de la salida (22/12). Muy bajitos, hechos en el momento con
   Web Audio (sin archivos): chispazos de neón cuando titilan las letras, un zumbido grave que acompaña el logo,
   un brillo cuando agarra el color, un golpe sordo cuando se prende la barra, el barrido de la línea de luz y un
   soplido al abrirse todo. La salida es lo mismo al revés: el zumbido baja de tono como un equipo que se apaga.
   Los tiempos son los de estilo.css (html.rx-va, html.rx-abre y html.rx-sale): si cambian allá, cambian acá.
   Se apagan en Configuración (localStorage.sonidosIntro = '0'). */
'use strict';

const snd = { ctx: null, sal: null, ruido: null, vivos: new Set(), espera: null };
const sonidosPrendidos = () => localStorage.sonidosIntro !== '0';
const VOLUMEN_SONIDOS = .16;   // todo pasa por aca: tenue, por debajo de la musica

// el contexto de audio se arma y se despierta antes de la animacion (mientras carga), asi lo programado sale a tiempo
function prepararSonido() {
  if (!sonidosPrendidos() || !window.AudioContext) return;
  try {
    if (!snd.ctx) {
      const c = snd.ctx = new AudioContext();
      const comp = c.createDynamicsCompressor();
      snd.sal = c.createGain(); snd.sal.gain.value = VOLUMEN_SONIDOS;
      snd.sal.connect(comp).connect(c.destination);
      // un segundo de ruido blanco, para chispazos, barrido y soplido
      const b = c.createBuffer(1, c.sampleRate, c.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      snd.ruido = b;
    }
    if (snd.ctx.state === 'suspended') snd.ctx.resume().catch(() => { });
  } catch { snd.ctx = null; }
}
// listo para sonar: si el navegador no lo dejo despertar (sin permiso de sonar), no suena nada (y no sale tarde)
const sndListo = () => sonidosPrendidos() && snd.ctx?.state === 'running' ? snd.ctx : null;

function callarSonido() {
  snd.espera = null;
  for (const n of snd.vivos) { try { n.stop(); } catch { } }
  snd.vivos.clear();
}
function vivo(n, fin) { snd.vivos.add(n); n.onended = () => snd.vivos.delete(n); n.start(n._t0 || 0); n.stop(fin); return n; }

// envolvente: sube en a, se queda en v y cae (exponencial) hasta t + dur
function env(c, t, v, a, dur) {
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(v, t + a);
  g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  g.connect(snd.sal);
  return g;
}
function ruido(c, t, dur) {
  const s = c.createBufferSource(); s.buffer = snd.ruido; s.loop = true;
  s.loopStart = Math.random() * .5; s._t0 = t;
  return s;
}

// chispazo de neon: un pellizco de ruido muy corto por un filtro agudo
function chispa(c, t, v = 1, frec = 2600 + Math.random() * 1800) {
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = frec; f.Q.value = 6;
  const g = env(c, t, .5 * v, .002, .045);
  const s = ruido(c, t, .05); s.connect(f).connect(g);
  vivo(s, t + .06);
}
// brillo: dos senos limpios (la nota y su quinta), ataque suave y cola larga
function brillo(c, t, frec, v = 1, dur = 1.1) {
  for (const [m, k] of [[1, 1], [1.5, .45], [2, .18]]) {
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = frec * m; o._t0 = t;
    o.connect(env(c, t, .22 * v * k, .02, dur));
    vivo(o, t + dur + .05);
  }
}
// golpe sordo: un seno grave que cae de tono
function golpe(c, t, v = 1, de = 85, a = 42) {
  const o = c.createOscillator(); o.type = 'sine'; o._t0 = t;
  o.frequency.setValueAtTime(de, t); o.frequency.exponentialRampToValueAtTime(a, t + .3);
  o.connect(env(c, t, .9 * v, .008, .4));
  vivo(o, t + .45);
}
// barrido: ruido por un filtro que se mueve (de grave a agudo, o al reves) con forma de campana
function barrido(c, t, dur, de, a, v = 1) {
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 3.5;
  f.frequency.setValueAtTime(de, t); f.frequency.exponentialRampToValueAtTime(a, t + dur);
  const g = c.createGain(); g.connect(snd.sal);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.32 * v, t + dur * .45); g.gain.linearRampToValueAtTime(0, t + dur);
  const s = ruido(c, t, dur); s.connect(f).connect(g);
  vivo(s, t + dur + .02);
}
// zumbido de tubo: diente de sierra grave por un filtro bajo; puede caer de tono (la salida)
function zumbido(c, t, dur, v, frec = 110, cae = 0) {
  const o = c.createOscillator(); o.type = 'sawtooth'; o._t0 = t;
  o.frequency.setValueAtTime(frec, t);
  if (cae) o.frequency.exponentialRampToValueAtTime(cae, t + dur);
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380; f.Q.value = .7;
  const g = c.createGain(); g.connect(snd.sal);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + dur * .3);
  g.gain.setValueAtTime(v, t + dur * .7); g.gain.linearRampToValueAtTime(0, t + dur);
  o.connect(f).connect(g);
  vivo(o, t + dur + .02);
}

// las letras del logo: cuando titila cada una (los picos de rx-letra, rx-letra-b y rx-slot)
function letrasDelLogo() {
  return $$('.marca-caja .marca .letra').map(el => ({
    k: +getComputedStyle(el).getPropertyValue('--k') || 0,
    casillero: el.classList.contains('casillero'),
    par: el.matches(':nth-child(even)'),
  }));
}

/* 1) el logo (html.rx-va): t = 0 cuando se pone la clase */
function sonidoLogo() {
  const c = sndListo(); if (!c) return;
  callarSonido();
  const t = c.currentTime + .03;
  zumbido(c, t + .15, 1.9, .05, 98);   // el logo agarrando corriente
  for (const l of letrasDelLogo()) {
    if (l.casillero) {   // rx-slot: .8 s desde .3 + k·75 ms
      const t0 = t + .3 + l.k * .075;
      chispa(c, t0 + .8 * .40, .5, 1900); chispa(c, t0 + .8 * .75, .8, 2200);
    } else if (l.par) {   // rx-letra-b: .9 s desde .15 + k·75 ms
      const t0 = t + .15 + l.k * .075;
      chispa(c, t0 + .9 * .18, .6); chispa(c, t0 + .9 * .44, .9);
    } else {   // rx-letra
      const t0 = t + .15 + l.k * .075;
      chispa(c, t0 + .9 * .08, .7); chispa(c, t0 + .9 * .20, .35); chispa(c, t0 + .9 * .50, .9);
    }
  }
  // rx-tono (1,9 s): dos intentos de agarrar el color y al final lo agarra
  brillo(c, t + 1.9 * .50, 659, .35, .5);
  brillo(c, t + 1.9 * .66, 659, .45, .6);
  brillo(c, t + 1.9 * .80, 784, .8, 1.4);
  chispa(c, t + 1 + .8 * .20, .5, 3200); chispa(c, t + 1 + .8 * .45, .6, 3400);   // el icono
}

/* la espera (html.rx-espera): un colchon grave que respira, mientras cargan los juegos y la musica */
function sonidoEspera() {
  const c = sndListo(); if (!c) return;
  const t = c.currentTime + .02;
  const g = c.createGain(); g.connect(snd.sal);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.05, t + 1.2);
  const lfo = c.createOscillator(), prof = c.createGain();   // respira cada ~2,2 s, como el logo
  lfo.frequency.value = .45; prof.gain.value = .02; lfo.connect(prof).connect(g.gain);
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520; f.connect(g);
  const nodos = [lfo];
  for (const [fr, tipo] of [[110, 'sine'], [110.8, 'triangle'], [165, 'sine']]) {
    const o = c.createOscillator(); o.type = tipo; o.frequency.value = fr; o.connect(f); nodos.push(o);
  }
  for (const n of nodos) { snd.vivos.add(n); n.start(t); }
  snd.espera = { g, nodos };
}
function callarEspera() {
  const e = snd.espera, c = snd.ctx; if (!e || !c) return;
  snd.espera = null;
  const t = c.currentTime;
  e.g.gain.cancelScheduledValues(t); e.g.gain.setValueAtTime(e.g.gain.value, t); e.g.gain.linearRampToValueAtTime(0, t + .35);
  for (const n of e.nodos) { try { n.stop(t + .4); } catch { } n.onended = () => snd.vivos.delete(n); }
}
// cada paso de la espera que se cumple: un brillo, mas agudo cada vez
function sonidoPaso(n) {
  const c = sndListo(); if (!c) return;
  brillo(c, c.currentTime + .02, [523, 659, 784][n - 1] || 784, .5, .9);
}

/* 2) la apertura (html.rx-abre): t = 0 cuando se pone la clase */
function sonidoAbre() {
  const c = sndListo(); if (!c) return;
  const t = c.currentTime + .03;
  golpe(c, t, .7);                                // la barra se prende
  chispa(c, t + .15 + .55 * .25, .4, 2900); chispa(c, t + .27 + .55 * .25, .4, 3300);   // sus botones
  barrido(c, t + .35, .85, 380, 3200, .8);        // la linea de luz baja por el panel
  barrido(c, t + .95, .75, 900, 240, .6);         // todo lo demas se abre (soplido que se apaga)
  golpe(c, t + .97, .35, 60, 36);
}

/* la salida (html.rx-sale): t = 0 cuando se pone la clase; dura 1,6 s */
function sonidoOutro() {
  prepararSonido();
  const c = sndListo(); if (!c) return;
  callarSonido();
  const t = c.currentTime + .02;
  zumbido(c, t, 1.5, .055, 120, 38);            // el equipo que se apaga: el tono cae
  barrido(c, t, .5, 1400, 300, .5);             // el resto se cae
  barrido(c, t + .2, .5, 3000, 420, .6);        // la linea sube por el panel
  chispa(c, t + .05, .4, 2400);                 // el reproductor
  chispa(c, t + .6, .35, 2700);                 // los botones de la barra
  golpe(c, t + .68, .45, 70, 40);               // la barra
  chispa(c, t + .85, .4, 3000);                 // el icono
  brillo(c, t + .72, 523, .3, .7);              // el logo pierde el color
  for (const l of letrasDelLogo()) {            // las letras, de derecha a izquierda (rx-letra-sale)
    const t0 = t + .9 + (7 - l.k) * .038;
    chispa(c, t0 + .42 * .2, .5, 2000 + l.k * 160); chispa(c, t0 + .42 * .6, .3, 1800 + l.k * 160);
  }
  golpe(c, t + 1.38, .3, 55, 30);               // el ultimo click
}

/* la despedida corta (esconder la ventana) y la entrada corta (volver): un suspiro de dos notas, para abajo y para arriba */
function sonidoChau() {
  prepararSonido();
  const c = sndListo(); if (!c) return;
  const t = c.currentTime + .01;
  brillo(c, t, 784, .3, .35); brillo(c, t + .08, 523, .25, .5);
}
function sonidoHola() {
  prepararSonido();
  const c = sndListo(); if (!c) return;
  const t = c.currentTime + .02;
  chispa(c, t, .35, 3000);
  brillo(c, t + .02, 523, .22, .4); brillo(c, t + .11, 784, .32, .7);
}
