import { createPlant, APP_VERSION, CARE_TASK_DEFS } from '../models/plant.js';
import { defaults, forecast } from '../utils/calc.js';
import { parseDate, todayISO } from '../utils/date.js';
import { archive, unpack } from './zip.js';

export function backup({
  plants,
  settings
}, full = true) {
  const files = {};
  let index = 0;
  function photo(src) {
    if (!full || !src) return null;
    const [mime, body] = src.split(';base64,');
    const path = 'photos/' + ++index + '.' + mime.split('/')[1];
    files[path] = Uint8Array.from(atob(body), c => c.charCodeAt(0));
    return path;
  }
  const clean = plants.map(p => ({
    ...p,
    photo: photo(p.photo),
    journal: p.journal.map(j => ({
      ...j,
      photo: photo(j.photo)
    }))
  }));
  const json = JSON.stringify({
    type: 'bibileaf-backup',
    backupVersion: 3,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    containsPhotos: full,
    settings,
    plants: clean
  });
  return full ? archive({
    ...files,
    'collection.json': json
  }) : new Blob([json], {
    type: 'application/json'
  });
}

function check(valid) {
  if (!valid) throw Error('Sauvegarde incompatible ou incomplète. Aucune modification.');
}
const validDate = d => !d || typeof d === 'string' && parseDate(d);

export function validatePlants(rows) {
  check(Array.isArray(rows));
  const ids = new Set();
  for (const p of rows) {
    check(p && ['number', 'string'].includes(typeof p.id) && p.id && typeof p.nom === 'string' && p.nom.trim());
    check(!ids.has(String(p.id)));
    ids.add(String(p.id));
    check([p.pausedAt, p.pauseStart, p.derniereEau, p.dernierEngrais].every(validDate));
    check(!p.schemaVersion || [1, 2, 3].includes(p.schemaVersion));
    for (const k of ['freqEau', 'freqEngrais']) if (p[k] != null) check(Number.isInteger(+p[k]) && +p[k] >= 1 && +p[k] <= 36500);
    for (const k of ['piece', 'espece', 'notes', 'light', 'pot', 'soil']) check(p[k] == null || typeof p[k] === 'string');
    if (p.schemaVersion >= 2) check(p.careTasks?.length);
    const types = new Set();
    check(p.careTasks === undefined || Array.isArray(p.careTasks));
    for (const t of p.careTasks ?? []) {
      check(t && typeof t.type === 'string' && !types.has(t.type));
      check(Object.hasOwn(CARE_TASK_DEFS, t.type) || /^custom-[\w-]+$/.test(t.type) && typeof t.label === 'string');
      types.add(t.type);
      check(['label', 'notes', 'quantity'].every(k => t[k] == null || ['number', 'string'].includes(typeof t[k])));
      check(typeof t.enabled === 'boolean' && validDate(t.lastDoneAt) && validDate(t.deferUntil));
      check(!t.lastDoneAt || t.lastDoneAt <= todayISO());
      check(Number.isInteger(t.offset ?? 0) && (t.offset ?? 0) >= 0 && (t.offset ?? 0) < 100000);
      for (const field of ['frequencyDays', 'springDays', 'summerDays', 'autumnDays', 'winterDays']) {
        if (t[field] != null || field === 'frequencyDays') check(Number.isInteger(t[field]) && t[field] >= 1 && t[field] <= 36500);
      }
    }
    for (const list of [p.journal ?? [], p.healthHistory ?? []]) {
      check(Array.isArray(list) && list.every(j => j && parseDate(j.date) && ['note', 'kind', 'label', 'status'].every(k => j[k] == null || typeof j[k] === 'string')));
    }
  }
}

export async function restore(file, current) {
  const full = file.name.toLowerCase().endsWith('.bibileaf');
  const files = full ? await unpack(file) : null;
  const data = JSON.parse(full ? new TextDecoder().decode(files.get('collection.json')) : await file.text());
  check(data.type === 'bibileaf-backup' && [1, 2, 3].includes(data.backupVersion ?? 1));
  check(!!data.containsPhotos === full);
  validatePlants(data.plants);
  const settings = {
    ...defaults
  };
  for (const key of Object.keys(defaults)) {
    const value = data.settings?.[key];
    if (value == null) continue;
    check(key === 'vacationStartedAt' ? validDate(value) : typeof value === typeof defaults[key]);
    settings[key] = value;
  }
  check(Array.isArray(settings.ignoredSuggestions));
  check(parseDate('2024-' + settings.winterAutoStart) && parseDate('2024-' + settings.winterAutoEnd));
  check(!settings.vacationMode || settings.vacationStartedAt);
  function photo(path, existing) {
    if (!full) return existing || null;
    if (!path) return null;
    check(/^photos\/\d+\.(jpeg|webp|png|jpg|gif)$/i.test(path) && files.has(path));
    const bytes = files.get(path);
    check(bytes.length);
    let body = '';
    for (let i = 0; i < bytes.length; i += 16384) body += String.fromCharCode(...bytes.subarray(i, i + 16384));
    return 'data:image/' + path.split('.').pop() + ';base64,' + btoa(body);
  }
  const plants = data.plants.map(p => {
    const old = current.find(q => q.id === String(p.id));
    const journal = (p.journal || []).map(j => ({
      ...j,
      photo: photo(j.photo, j.id && old?.journal.find(x => x.id === j.id)?.photo)
    }));
    return createPlant({
      ...p,
      pauseStart: p.pauseStart || p.pausedAt || settings.vacationStartedAt,
      journal,
      photo: photo(p.photo, old?.photo)
    });
  });
  return {
    plants,
    settings
  };
}
const escapeICS = x => String(x).replace(/\\/g, '\\\\').replace(/\r?\n|\r/g, '\\n').replace(/[,;]/g, '\\$&');

function fold(line) {
  let out = '',
    length = 0;
  for (const char of line) {
    const n = new TextEncoder().encode(char).length;
    if (length + n > 75) {
      out += '\r\n ';
      length = 1;
    }
    out += char;
    length += n;
  }
  return out;
}

export function calendar(plants, settings) {
  const dates = forecast(plants, settings);
  if (!dates.length) throw Error('Aucun soin daté dans les 30 prochains jours.');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BibiLeaf//FR'];
  for (const {
    date,
    p,
    task,
    projection
  } of dates) {
    lines.push('BEGIN:VEVENT', 'UID:' + encodeURIComponent(p.id) + '-' + task.type + '-' + date + '@bibileaf', 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + date.replaceAll('-', ''), 'SUMMARY:' + escapeICS(task.label + ' · ' + p.nom), 'DESCRIPTION:' + escapeICS([p.piece, task.quantity, projection ? 'Prévision' : ''].filter(Boolean).join(' · ')), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:BibiLeaf', 'TRIGGER:PT9H', 'END:VALARM', 'END:VEVENT');
  }
  return new Blob([[...lines, 'END:VCALENDAR', ''].map(fold).join('\r\n')], {
    type: 'text/calendar'
  });
}
