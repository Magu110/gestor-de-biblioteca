// Corre toda la bateria y dice OK o FALLA con un resumen.
//   node pruebas/correr.mjs                 compara contra la linea base
//   node pruebas/correr.mjs --linea-base    vuelve a sacar la linea base, siempre con el codigo ORIGINAL (346ca12) y los datos de hoy
//                                           (si cambiaron tus datos, por ejemplo jugaste o instalaste algo, se saca de nuevo y listo)
//   node pruebas/correr.mjs --original      compara levantando el codigo original (prueba que la bateria es estable)
//   node pruebas/correr.mjs --linea-base --codigo-actual   linea base con el codigo de hoy (solo para un cambio hecho a proposito)
//   node pruebas/correr.mjs --red           ademas prueba las rutas que salen a internet (lado Python)
//   node pruebas/correr.mjs --solo-python   o --solo-interfaz
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const pasar = args.filter(a => ['--linea-base', '--original', '--codigo-actual'].includes(a));
const partes = [];
if (!args.includes('--solo-interfaz')) partes.push(['Python (modulos, funciones y API)', 'python', [path.join('pruebas', 'test_python.py'), ...pasar, ...(args.includes('--red') ? ['--red'] : [])]]);
if (!args.includes('--solo-python')) partes.push(['Interfaz (Edge headless)', process.execPath, [path.join('pruebas', 'interfaz.mjs'), ...pasar]]);

const resumen = [];
for (const [nombre, cmd, a] of partes) {
  console.log(`\n===== ${nombre} =====`);
  const t0 = Date.now();
  const r = spawnSync(cmd, a, { cwd: RAIZ, stdio: 'inherit', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  resumen.push([nombre, r.status === 0, ((Date.now() - t0) / 1000).toFixed(0)]);
}
console.log('\n===== RESUMEN =====');
for (const [n, ok, s] of resumen) console.log(`${ok ? 'OK   ' : 'FALLA'}  ${n}  (${s} s)`);
const todo = resumen.every(r => r[1]);
console.log(todo ? '\nOK: todo igual que la linea base.' : '\nFALLA: mira arriba que cambio (las imagenes de diferencias quedan en pruebas/salida/interfaz/dif-*.png).');
process.exit(todo ? 0 : 1);
