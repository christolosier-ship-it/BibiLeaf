import { modal, field, tick, button as b, submit, art, dateText } from './common.js';
import { todayISO, parseDate } from '../utils/date.js';
import { esc } from '../utils/html.js';
import { forecast } from '../utils/calc.js';
import { PLANT_PROFILES } from '../models/plant.js';
const library = [['Monstera deliciosa', 'large_leaf', 'Lumière indirecte vive', 'Prévoir un support pour les tiges.'], ['Ficus elastica', 'classic', 'Lumière vive', 'Dépoussiérer les grandes feuilles.'], ['Epipremnum aureum', 'tropical', 'Lumière indirecte', 'Guider les tiges ou les laisser retomber.'], ['Echeveria', 'succulent', 'Emplacement lumineux', 'Laisser sécher le substrat.'], ['Mammillaria', 'cactus', 'Exposition ensoleillée progressive', 'Substrat très drainant.'], ['Spathiphyllum', 'flowering', 'Lumière filtrée', 'Éviter l’eau stagnante.'], ['Nephrolepis', 'thirsty', 'Lumière tamisée', 'Surveiller le dessèchement.'], ['Calathea', 'delicate', 'Lumière indirecte', 'Éviter les courants d’air.']];

export function browse(start) {
  const form = modal('Bibliothèque', `<p>Profils de départ à ajuster selon le pot, la lumière et l’humidité réelle du sol.</p>${library.map(([name, type, light, note], i) => `<article>${art(i % 2 ? 2 : 0)}<h3>${name}</h3>${PLANT_PROFILES[type].label}<p>${light} · ${note}</p>${b('species', 'Choisir', i)}</article>`).join('')}`);
  form.onclick = e => {
    const item = e.target.closest('[data-a=species]');
    if (!item) return;
    const [espece, profilPlante, light, notes] = library[item.dataset.v];
    form.closest('dialog').close();
    start({
      espece,
      nom: espece,
      profilPlante,
      light,
      notes
    });
  };
}

export function stats(plants) {
  const log = plants.flatMap(p => p.journal).filter(j => j.kind === 'Soin');
  const water = log.filter(j => j.type === 'water');
  let ml = 0,
    known = 0;
  for (const entry of water) {
    const value = String(entry.note).trim().match(/^(\d+(?:[.,]\d+)?)\s*(ml|cl|l)$/i);
    if (value) {
      known++;
      ml += Number(value[1].replace(',', '.')) * {
        ml: 1,
        cl: 10,
        l: 1000
      }[value[2].toLowerCase()];
    }
  }
  modal('Depuis le début du journal', `<h1>${log.length} soins</h1><p>${plants.length} plante(s), dont ${plants.filter(p => ['bad', 'watch'].includes(p.healthStatus)).length} à surveiller.</p>
    <h2>${(ml / 1000).toLocaleString('fr-FR')} L d’eau</h2><p>${known} volume(s) renseigné(s) sur ${water.length} arrosage(s). Unités reconnues · ml, cl, l.</p>
    ${plants.map(p => `<article>${esc(p.nom)} · ${p.journal.filter(j => j.kind === 'Soin').length} soins<small>${p.journal.filter(j => j.kind === 'Croissance').sort((a, b) => a.date.localeCompare(b.date)).map(j => dateText(j.date) + ' · ' + esc(j.note)).join('<br>')}</small></article>`).join('')}`);
}

export function guardian(plants, s, download) {
  const list = forecast(plants, {
    ...s,
    vacationMode: false
  });
  const body = ['BibiLeaf · Fiche de garde · ' + todayISO(), 'Prévisions sur 30 jours hors pause globale. Vérifier le sol avant chaque arrosage.', '', ...plants.map(p => [p.nom, p.piece, p.light, p.notes, p.pausedAt ? 'En pause' : ''].filter(Boolean).join(' · ')), '', ...list.map(e => [dateText(e.date), e.p.piece, e.p.nom, e.task.label, e.task.quantity].filter(Boolean).join(' · '))].join('\n');
  modal('Fiche de garde', `<label>Consignes à adapter<textarea rows="14" name="body">${esc(body)}</textarea></label>${submit('Télécharger la fiche')}`, data => download(new Blob([data.get('body')], {
    type: 'text/plain;charset=utf-8'
  }), 'txt'));
}

export function winterForm(s, save) {
  const input = (key, label) => field(key, label, s[key], 'text', 'required placeholder="MM-JJ"');
  modal('Mode hiver', `<p>Hors mode hiver, les intervalles saisonniers suivent les saisons de l’hémisphère nord. En mode hiver, les soins sensibles sont espacés de 50 % si aucun intervalle hivernal n’est défini.</p>
    ${tick('winterMode', 'Forcer le mode hiver', s.winterMode)}${tick('winterAutoEnabled', 'Activation automatique', s.winterAutoEnabled)}
    <div class="pair">${input('winterAutoStart', 'Début · MM-JJ')}${input('winterAutoEnd', 'Fin · MM-JJ')}</div>${submit('Enregistrer')}`, data => {
    const a = data.get('winterAutoStart'),
      d = data.get('winterAutoEnd');
    if (!parseDate('2024-' + a) || !parseDate('2024-' + d)) throw Error('Date incorrecte, exemple 11-01 pour le 1er novembre.');
    return save({
      ...s,
      winterMode: data.has('winterMode'),
      winterAutoEnabled: data.has('winterAutoEnabled'),
      winterAutoStart: a,
      winterAutoEnd: d
    });
  });
}
