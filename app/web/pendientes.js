// Pendientes: ventana escondida. Se abre con el cartelito de obra al final de la pagina.
(() => {
  const dlg = document.getElementById('pendientes');
  const lista = dlg.querySelector('ol');
  let items = [], por = 'tokens';
  const barritas = n => '▮'.repeat(n) + '▯'.repeat(5 - n);
  const pintar = () => {
    const otro = por === 'tokens' ? 'calor' : 'tokens';
    lista.innerHTML = [...items].sort((a, b) => a[por] - b[por] || a[otro] - b[otro]).map(i =>
      `<li><b>${i.t}</b><span>${i.d}</span><small>Tokens ${barritas(i.tokens)} · Calor ${barritas(i.calor)}</small></li>`).join('');
    dlg.querySelectorAll('[data-por]').forEach(b => b.setAttribute('aria-pressed', b.dataset.por === por));
  };
  document.getElementById('btn-pendientes').addEventListener('click', async () => {
    if (!items.length) items = (await (await fetch('/web/pendientes.json', { cache: 'no-store' })).json()).items;
    pintar(); dlg.showModal();
  });
  dlg.addEventListener('click', ev => {
    if (ev.target.dataset.por) { por = ev.target.dataset.por; pintar(); }
    else if (ev.target === dlg || ev.target.closest('[data-cerrar]')) dlg.close();
  });
})();
