// Le worker V2 sert le nouveau HTML mais ses anciens modules jusqu'à l'activation.
// Attendre que le cache complet soit installé avant d'ouvrir la base.

async function boot() {
  if ('serviceWorker' in navigator && navigator.serviceWorker.controller && 'caches' in window) {
    const legacy = (await caches.keys()).some(k => /^bibileaf-v[12]\./.test(k));
    if (legacy) {
      const reg = await navigator.serviceWorker.getRegistration();
      await reg.update();
      const worker = reg.waiting || reg.installing;
      if (worker) {
        navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
          once: true
        });
        const activate = () => {
          if (worker.state === 'installed') worker.postMessage({
            type: 'SKIP_WAITING'
          });
          if (worker.state === 'redundant') document.querySelector('main').textContent = 'Mise à jour interrompue. Reconnecte-toi puis recharge le carnet.';
        };
        worker.addEventListener('statechange', activate);
        activate();
        return;
      }
    }
  }
  await import('./app.js');
}
boot().catch(error => {
  document.querySelector('main').textContent = 'Ouverture impossible. Reconnecte-toi puis recharge la page sans effacer les données. ' + error.message;
});
