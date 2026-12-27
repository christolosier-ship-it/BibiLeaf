import { backup, restore, calendar } from './backup.js';
import { workbook, spreadsheet } from './xlsx.js';
import { download } from '../platform.js';
import { todayISO } from '../utils/date.js';
import { modal, submit } from '../ui/common.js';

export function transfer(action, state, commit) {
  const {
    plants,
    settings
  } = state;
  if (action === 'full') return download(backup(state), 'bibileaf');
  if (action === 'json') return download(backup(state, false), 'json');
  if (action === 'ics') return download(calendar(plants, settings), 'ics');
  if (action === 'model' || action === 'xlsx') return download(workbook(action === 'model' ? [] : plants), 'xlsx');
  const excel = action === 'import';
  modal(excel ? 'Importer Excel' : 'Restaurer', `<p>${excel ? 'Les lignes de même ID mettent à jour les fiches. Sans ID, une plante est créée.' : 'La restauration remplace les plantes et les réglages. Le JSON ne conserve que les photos locales de même identifiant.'}</p>
    <input required type="file" name="file" accept="${excel ? '.xlsx' : '.bibileaf,.json'}">${submit('Vérifier le fichier')}`, async data => {
    const file = data.get('file');
    if (!excel) {
      const next = await restore(file, plants);
      if (!confirm(`Remplacer ${plants.length} plante(s) par ${next.plants.length} plante(s) et leurs réglages ?${next.plants.length ? '' : ' Attention, la sauvegarde est vide.'}`)) return false;
      return commit(next.plants, next.settings, 'Collection restaurée', true);
    }
    const updates = await spreadsheet(file, plants);
    const map = new Map(plants.map(p => [p.id, p]));
    for (const p of updates) {
      if (!map.has(p.id) && settings.vacationMode) p.pauseStart = todayISO();
      map.set(p.id, p);
    }
    const added = map.size - plants.length;
    if (!confirm(`${added} ajout(s), ${updates.length - added} mise(s) à jour. Continuer ?`)) return false;
    await commit([...map.values()], settings, 'Import terminé');
  });
}
