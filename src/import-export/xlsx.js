import { archive, unpack } from './zip.js';
import { createPlant, CARE_TASK_DEFS, PLANT_PROFILES, HEALTH_STATUSES } from '../models/plant.js';
import { parseDate, todayISO, toISO, addDays } from '../utils/date.js';
import { esc } from '../utils/html.js';
import { validatePlants } from './backup.js';
const labels = ['ID', 'Nom', 'Espèce', 'Pièce', 'Photo URL', 'Fréquence eau (jours)', 'Volume eau', 'Dernière eau (YYYY-MM-DD)', 'Engrais activé (oui/non)', 'Fréquence engrais (jours)', 'Quantité engrais', 'Dernier engrais (YYYY-MM-DD)', 'Notes', 'Profil plante', 'État santé', 'Soins actifs', 'Exposition', 'Pot', 'Substrat'];
const types = Object.keys(CARE_TASK_DEFS).slice(2);
for (const type of types) {
  const name = CARE_TASK_DEFS[type].label;
  labels.push(name + ' (jours)', name + ' (date)', name + ' (note)');
}

function column(n) {
  return (n >= 26 ? column(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + n % 26);
}
const ns = 'http://schemas.openxmlformats.org/';
const doc = ns + 'officeDocument/2006/relationships';
const rel = (kind, target) => `<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${doc}/${kind}" Target="${target}"/></Relationships>`;
const sheetNS = ns + 'spreadsheetml/2006/main';

export function workbook(plants) {
  const rows = [labels, ...plants.map(p => [p.id, p.nom, p.espece, p.piece, '', p.freqEau, p.volumeEau, p.derniereEau, p.engraisActif ? 'oui' : 'non', p.freqEngrais, p.quantiteEngrais, p.dernierEngrais, p.notes, p.profilPlante, p.healthStatus, p.careTasks.filter(t => t.enabled).map(t => t.type).join(', ') || 'aucun', p.light, p.pot, p.soil, ...types.flatMap(type => {
    const t = p.careTasks.find(t => t.type === type);
    return [t.frequencyDays, t.lastDoneAt, t.quantity];
  })])];
  const xml = rows.map((row, i) => `<row r="${i + 1}">${row.map((v, j) => `<c r="${column(j)}${i + 1}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`).join('')}</row>`).join('');
  return archive({
    '[Content_Types].xml': `<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    '_rels/.rels': rel('officeDocument', 'xl/workbook.xml'),
    'xl/workbook.xml': `<workbook xmlns="${sheetNS}" xmlns:r="${doc}"><sheets><sheet name="BibiLeaf" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': rel('worksheet', 'worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${sheetNS}"><cols><col min="1" max="37" width="23" customWidth="1"/></cols><sheetData>${xml}</sheetData></worksheet>`
  }, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

export async function spreadsheet(file, current) {
  const files = await unpack(file);
  function xml(path) {
    const text = new TextDecoder().decode(files.get(path));
    if (/<!DOCTYPE/i.test(text)) throw Error('XML non pris en charge');
    const root = new DOMParser().parseFromString(text, 'application/xml');
    if (root.querySelector('parsererror')) throw Error('Classeur illisible');
    return root;
  }
  const shared = files.has('xl/sharedStrings.xml') ? Array.from(xml('xl/sharedStrings.xml').querySelectorAll('si'), x => x.textContent) : [];
  const rows = Array.from(xml('xl/worksheets/sheet1.xml').querySelectorAll('row'), row => {
    const cells = [];
    for (const c of row.querySelectorAll('c')) {
      if (c.querySelector('f')) throw Error('Remplace les formules par leurs valeurs.');
      const col = c.getAttribute('r').match(/^[A-Z]+/)[0];
      const i = [...col].reduce((n, x) => 26 * n + x.charCodeAt(0) - 64, 0) - 1;
      const value = c.textContent.trim();
      if (c.getAttribute('t') === 's' && shared[Number(value)] === undefined) throw Error('Valeur Excel introuvable');
      cells[i] = c.getAttribute('t') === 's' ? shared[Number(value)] : value;
    }
    return cells;
  });
  const header = rows.shift();
  if (!header || header[0] !== 'ID' || header[1] !== 'Nom' || header.some((v, i) => v && v !== labels[i])) throw Error('Utilise le modèle Excel BibiLeaf.');
  const result = [];
  for (const row of rows) {
    if (!row.some(Boolean)) continue;
    const r = row.map(x => x?.trim());
    if (!r[1]) throw Error('Nom manquant dans le classeur');
    const old = current.find(p => p.id === r[0]);
    const p = structuredClone(old || createPlant({
      id: r[0]
    }));
    for (const [i, key] of Object.entries({
      1: 'nom',
      2: 'espece',
      3: 'piece',
      12: 'notes',
      13: 'profilPlante',
      14: 'healthStatus',
      16: 'light',
      17: 'pot',
      18: 'soil'
    })) {
      if (r[i]) p[key] = r[i];
    }
    if (!Object.hasOwn(PLANT_PROFILES, p.profilPlante) || !Object.hasOwn(HEALTH_STATUSES, p.healthStatus)) throw Error('Profil ou santé inconnu');
    const active = r[15]?.split(',').map(x => x.trim());
    if (active?.some(x => x !== 'aucun' && !p.careTasks.some(t => t.type === x) && !x.startsWith('custom-'))) throw Error('Soin inconnu');
    for (const [i, t] of p.careTasks.entries()) {
      if (i >= 8) continue;
      if (r[15]) t.enabled = active.includes(t.type);
      if (i === 1 && r[8]) {
        if (!/^(oui|non)$/i.test(r[8])) throw Error('Engrais attendu en oui ou non');
        t.enabled = r[8].toLowerCase() === 'oui';
      }
      const n = i < 2 ? 5 + 4 * i : 19 + 3 * (i - 2);
      if (r[n]) t.frequencyDays = Number(r[n]);
      if (r[n + (i < 2 ? 1 : 2)]) t.quantity = r[n + (i < 2 ? 1 : 2)];
      const date = r[n + (i < 2 ? 2 : 1)];
      if (date && readDate(date) !== t.lastDoneAt) {
        t.lastDoneAt = readDate(date);
        t.offset = 0;
        t.deferUntil = null;
      }
    }
    if (old && p.healthStatus !== old.healthStatus) p.healthHistory.push({
      status: p.healthStatus,
      date: todayISO(),
      note: 'Import Excel'
    });
    result.push(p);
  }
  if (!result.length) throw Error('Classeur vide');
  validatePlants(result);
  return result.map(createPlant);
}

function readDate(x) {
  const d = /^\d{1,5}$/.test(x) ? toISO(addDays(new Date(1899, 11, 30), Number(x))) : x;
  if (!parseDate(d) || d > todayISO()) throw Error('Date incorrecte dans le classeur');
  return d;
}
