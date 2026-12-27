import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlant, applyPlantProfile, createCareTask } from '../src/models/plant.js';
import { events, defaults, pause, record, forecast, winter, frequency, shift } from '../src/utils/calc.js';
import { parseDate, todayISO } from '../src/utils/date.js';
import { backup, restore, validatePlants, calendar } from '../src/import-export/backup.js';
import { workbook } from '../src/import-export/xlsx.js';
import { unpack } from '../src/import-export/zip.js';
const settings = {
  ...defaults
};
const old = {
  nom: 'Mona',
  id: 'a',
  freqEau: 7,
  derniereEau: '2024-01-01',
  photo: 'data:image/jpeg;base64,AQID'
};
const plant = createPlant(old);
const file = (blob, name = 'copie.bibileaf') => new File([blob], name);
test('V1 convertie avec photo et huit routines', () => {
  assert.equal(plant.careTasks.length, 8);
  assert.equal(plant.photo, old.photo);
  assert.equal(plant.careTasks[0].lastDoneAt, old.derniereEau);
});
test('Les dates locales tiennent compte des années bissextiles et du changement d’heure', () => {
  assert.equal(parseDate('2025-02-29'), null);
  assert.equal(shift('2024-02-28', 1), '2024-02-29');
  assert.equal(shift('2025-03-29', 2), '2025-03-31');
});
test('Urgences et priorités', () => {
  for (const [date, status] of [['03', 'ok'], ['06', 'soon'], ['08', 'today'], ['09', 'late']]) {
    assert.equal(events(plant, settings, '2024-01-' + date)[0].status, status);
  }
  const p = createPlant(applyPlantProfile(plant, 'tropical'));
  p.careTasks[2].lastDoneAt = '2023-01-01';
  assert.equal(events(p, settings, '2024-01-03')[0].task.type, 'rotation');
});
test('Hiver automatique et intervalles personnalisés', () => {
  const s = {
    ...settings,
    winterAutoEnabled: true
  };
  assert.equal(winter(s, '2024-03-31'), true);
  assert.equal(winter(s, '2024-04-01'), false);
  assert.equal(frequency(plant.careTasks[0], s, '2024-12-01'), 10);
  assert.equal(frequency({
    ...plant.careTasks[0],
    summerDays: 4
  }, s, '2024-07-14'), 4);
});
test('Une seule pause pour les périodes superposées', () => {
  const p = pause(plant, false, true, '2024-01-03');
  const next = pause(pause(p, true, true, '2024-01-05'), true, false, '2024-01-10');
  assert.equal(next.careTasks[0].lastDoneAt, '2024-01-01');
  assert.equal(events(next, settings, '2024-01-10')[0].date, '2024-01-15');
});
test('Terre humide, dose ponctuelle et rectification', () => {
  const p = record(plant, ['water'], 'Terre humide', '2024-01-11');
  assert.equal(events(p, settings, '2024-01-08')[0].date, '2024-01-11');
  assert.equal(p.derniereEau, old.derniereEau);
  const q = record(p, ['water'], 'Soin', '2024-01-12', '55 ml');
  assert.equal(q.careTasks[0].deferUntil, null);
  assert.equal(q.journal.at(-1).note, '55 ml');
  assert.equal(q.volumeEau, '');
  assert.equal(record(q, ['water'], 'Correction', '2024-01-13').journal[1].date, '2024-01-13');
});
test('Prévisions hebdomadaires et pause', async () => {
  assert.equal(forecast([plant], settings, '2024-01-08').length, 5);
  assert.equal(forecast([plant], {
    ...settings,
    vacationMode: true
  }).length, 0);
  const ics = await calendar([plant], settings).text();
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 5);
  assert.match(ics, /BEGIN:VALARM/);
});
test('Archive avec portrait, observation et routine libre', async () => {
  const p = structuredClone(plant);
  p.journal = [{
    date: todayISO(),
    id: 'photo',
    photo: p.photo
  }];
  p.careTasks.push(createCareTask('custom-test', {
    enabled: true,
    label: 'Aérer'
  }));
  const result = await restore(file(backup({
    plants: [p],
    settings
  })), []);
  assert.equal(result.plants[0].photo, p.photo);
  assert.equal(result.plants[0].journal[0].photo, p.photo);
  assert.equal(result.plants[0].careTasks.at(-1).label, 'Aérer');
});
test('JSON sans photo, rapprochement par identifiant', async () => {
  const f = file(backup({
    plants: [plant],
    settings
  }, false), 'backup.json');
  assert.equal((await restore(f, [])).plants[0].photo, null);
  assert.equal((await restore(f, [plant])).plants[0].photo, plant.photo);
});
test('Rejet des doublons et fichiers incomplets', async () => {
  assert.throws(() => validatePlants([plant, plant]));
  assert.throws(() => validatePlants([plant, {
    ...plant,
    id: 'b',
    careTasks: [null]
  }]));
  const raw = new Uint8Array(await backup({
    plants: [plant],
    settings
  }).arrayBuffer());
  raw[45] ^= 1;
  await assert.rejects(restore(file(raw), []));
});
test('XLSX autonome, huit routines et texte traité comme valeur', async () => {
  const zip = await unpack(workbook([{
    ...plant,
    nom: '=A1 & B1'
  }]));
  const xml = new TextDecoder().decode(zip.get('xl/worksheets/sheet1.xml'));
  assert.match(xml, /Rotation du pot/);
  assert.match(xml, /=A1 &amp; B1/);
  assert.doesNotMatch(xml, /<f>/);
});
