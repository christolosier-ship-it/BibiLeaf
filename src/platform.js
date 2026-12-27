import { todayISO } from './utils/date.js';
import { events } from './utils/calc.js';
let registration;

export async function register() {
  if (!('serviceWorker' in navigator)) return;
  registration = await navigator.serviceWorker.register('./service-worker.js');
}

export async function update() {
  if (!registration) throw Error('Service hors ligne indisponible sur ce navigateur.');
  if (!navigator.onLine) throw Error('Hors ligne. La version installée reste disponible.');
  await registration.update();
  const worker = registration.installing;
  if (worker) await new Promise((resolve, reject) => {
    worker.addEventListener('statechange', () => {
      if (worker.state === 'redundant') reject(Error('Mise à jour incomplète. Version conservée.'));
      if (['installed', 'activated'].includes(worker.state)) resolve();
    });
  });
  if (!registration.waiting) return 'Version à jour.';
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
    once: true
  });
  registration.waiting.postMessage({
    type: 'SKIP_WAITING'
  });
  return 'Mise à jour en cours…';
}

export async function permission() {
  if (!('Notification' in window) || !registration) throw Error('Alertes indisponibles. Essaie depuis l’application installée ou exporte le calendrier.');
  if ((await Notification.requestPermission()) !== 'granted') throw Error('Autorise les notifications dans les réglages de ton appareil.');
}

export async function notify({
  plants,
  settings
}, test = false) {
  if (test) await permission();else if (!settings.notify || !registration || globalThis.Notification?.permission !== 'granted' || localStorage.getItem('bibi-alert') === todayISO()) return;
  const count = plants.flatMap(p => events(p, settings)).filter(e => e.rank < 2).length;
  if (!test && !count) return;
  await registration.showNotification('BibiLeaf', {
    tag: 'garden',
    body: test ? 'Les alertes sont activées.' : count + ' soin(s) à faire ou en retard.',
    icon: './icons/icon-192.png'
  });
  if (!test) localStorage.setItem('bibi-alert', todayISO());
}

export function download(blob, ext) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'BibiLeaf-' + todayISO() + '.' + ext;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
