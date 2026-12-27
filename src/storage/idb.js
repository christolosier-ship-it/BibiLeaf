import { createPlant, SCHEMA_VERSION } from '../models/plant.js';
import { defaults } from '../utils/calc.js';
let connection;

function open() {
  return connection ||= new Promise((resolve, reject) => {
    const req = indexedDB.open('bibileaf', 1);
    req.onupgradeneeded = () => {
      for (const [name, keyPath] of [['plants', 'id'], ['settings', 'key']]) {
        if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, {
          keyPath
        });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function read() {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['plants', 'settings']);
    const rows = tx.objectStore('plants').getAll(),
      prefs = tx.objectStore('settings').getAll();
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => {
      try {
        const settings = {
          ...defaults
        };
        for (const {
          key,
          value
        } of prefs.result) if (Object.hasOwn(defaults, key) || key === 'revision') settings[key] = value;
        const plants = rows.result.map(p => createPlant({
          ...p,
          pauseStart: p.pauseStart || p.pausedAt || settings.vacationStartedAt
        }));
        if (new Set(plants.map(p => p.id)).size !== plants.length) throw Error('Identifiants en conflit');
        resolve({
          plants,
          settings,
          migrate: rows.result.some(p => p.schemaVersion !== SCHEMA_VERSION || typeof p.id !== 'string')
        });
      } catch (e) {
        reject(e);
      }
    };
  });
}

// Toutes les écritures sont validées ensemble, y compris les paramètres.
// La révision évite qu'un autre onglet écrase une modification récente.

export async function save(before, plants, settings, replace = false) {
  const db = await open();
  const next = {
    ...settings,
    revision: crypto.randomUUID()
  };
  const old = new Map(before.plants.map(p => [p.id, p]));
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['plants', 'settings'], 'readwrite');
    const rows = tx.objectStore('plants'),
      prefs = tx.objectStore('settings');
    const revision = prefs.get('revision');
    let failure;
    tx.oncomplete = () => resolve({
      plants,
      settings: next
    });
    tx.onabort = () => reject(failure || tx.error || Error('Enregistrement impossible'));
    revision.onsuccess = () => {
      try {
        if (revision.result?.value !== before.settings.revision) throw Error('Collection modifiée dans un autre onglet. Recharge la page.');
        if (replace) {
          rows.clear();
          prefs.clear();
        }
        for (const p of plants) {
          if (replace || old.get(p.id) !== p) rows.put(p);
          old.delete(p.id);
        }
        if (!replace) for (const id of old.keys()) rows.delete(id);
        for (const [key, value] of Object.entries(next)) prefs.put({
          key,
          value
        });
      } catch (e) {
        failure = e;
        tx.abort();
      }
    };
  });
}
