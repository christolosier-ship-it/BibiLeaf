import { art, button as b, empty, row, openPlant, taskIcon, photo, dateText, field, select } from './common.js';
import { esc } from '../utils/html.js';
import { events, compare, forecast, winter, shift } from '../utils/calc.js';
import { todayISO, parseDate, toISO } from '../utils/date.js';
import { HEALTH_STATUSES, APP_VERSION } from '../models/plant.js';
const title = (label, action = b('new', '＋ Ajouter', '', 'primary')) => `<div class="top"><h1>${label}</h1>${action}</div>`;
const labels = {
  today: 'Aujourd’hui',
  setup: 'À configurer',
  soon: 'Bientôt',
  ok: 'À jour',
  paused: 'En pause',
  late: 'En retard'
};
const badge = e => e ? `<em class="${e.status}">${e.status === 'late' ? -e.delta + ' j de retard' : e.status === 'soon' ? 'J + ' + e.delta : labels[e.status]}</em>` : '';
const key = (p, t) => JSON.stringify([p.id, t.type]);

function taskLine({
  p,
  task: t,
  status,
  date,
  every,
  ...rest
}, full = false) {
  const k = key(p, t);
  const stopped = status === 'paused';
  return `<div class="task"><div class="flex">${taskIcon(t)}<div class="grow"><strong>${esc(t.label)}</strong>
    <small>${esc(t.quantity)} ${full ? ' · Tous les ' + every + ' j' : ''}</small></div>${badge({
    status,
    ...rest
  })}</div>
    ${full ? `<small>Dernier soin · ${dateText(t.lastDoneAt)}${stopped ? '' : '<br>Prochain · ' + dateText(date)}</small>` : ''}
    <div class="actions">${stopped ? '' : b('done', 'Fait', k, 'primary') + b('adjust', 'Détail', k) + ((t.type === 'water' ? b('wet', 'Terre humide', k) : '') + b('later', 'Reporter', k))}
    ${b('correct', t.lastDoneAt ? 'Modifier date' : 'Dater', k, 'quiet')}</div></div>`;
}

export function groups(plants, s) {
  return plants.map(p => ({
    p,
    list: events(p, s)
  })).sort((a, b) => compare(a.list[0], b.list[0]) || a.p.nom.localeCompare(b.p.nom, 'fr'));
}

export function dashboard(groups, s, hidden) {
  const day = new Date().toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  });
  const due = groups.flatMap(g => g.list).filter(e => e.rank < 2);
  const visible = groups.filter(g => g.list[0]?.rank <= 3);
  const count = groups.filter(g => g.list[0]?.rank < 2).length;
  const first = !groups.length;
  const setup = visible.flatMap(g => g.list).filter(e => e.status === 'setup').length;
  const head = first ? 'Bienvenue dans ton jardin' : s.vacationMode ? 'Jardin en pause' : due.length ? due.length + ' soin' + (due.length > 1 ? 's' : '') + ' à faire' : setup ? 'Routines à préciser' : 'Tout est à jour';
  const info = first ? 'Une photo, un nom et ta première routine.' : s.vacationMode ? 'Les dates réelles restent inchangées.' : count ? count + ' plante' + (count > 1 ? 's' : '') + ' à visiter' : setup ? setup + ' dernière(s) date(s) à renseigner.' : 'Aucun soin daté en attente.';
  const intro = `<section class="hero">${art(first ? 0 : s.vacationMode ? 15 : 1)}<small>${day}</small><h1>${head}</h1><p>${info}</p>${s.vacationMode ? b('vacation', 'Reprendre', '', 'primary') : due.length ? b('tour', 'Commencer la tournée', '', 'primary') : b('new', first ? 'Ajouter ma première plante' : '＋ Ajouter une plante', '', 'primary')}</section>`;
  if (first) return intro + row('Trouver une plante', `<p>Découvre les profils du carnet et adapte-les à ta pièce.</p>${b('library', 'Feuilleter la bibliothèque')}`);
  if (s.vacationMode) return intro;
  const safety = groups.find(({
    p
  }) => ['bad', 'watch'].includes(p.healthStatus) && !s.ignoredSuggestions.includes('health:' + p.id) && hidden !== p.id);
  const cards = visible.map(({
    p,
    list
  }) => {
    const pending = list.filter(e => e.rank <= 3);
    return `<section>${openPlant(p)}${pending.map(e => taskLine(e)).join('')}${pending.length > 1 ? b('batch', 'Sélectionner plusieurs soins', p.id, 'wide') : ''}</section>`;
  });
  return intro + (safety ? row('À observer', openPlant(safety.p) + b('hide', 'Plus tard', safety.p.id) + b('ignore', 'Ignorer', safety.p.id)) : '') + (cards.length ? '<h2>Soins et rappels</h2><div class="grid">' + cards.join('') + '</div>' : empty('Aucun soin prévu dans les deux prochains jours.'));
}
export const room = p => p.piece.trim() || 'Sans pièce';

export function rooms(groups) {
  return title('Mes pièces') + '<div class="grid">' + ([...new Set(groups.map(g => room(g.p)))].sort().map(name => {
    const here = groups.filter(g => room(g.p) === name);
    return row(esc(name), `<div class="thumbs">${here.slice(0, 5).map(g => photo(g.p)).join('')}</div><p>${here.length} plante(s) · ${here.flatMap(g => g.list).filter(e => e.rank < 2).length} soin(s) à faire</p>${b('room', 'Voir la pièce', name)}`);
  }).join('') || empty('Renseigne la pièce sur une fiche plante.')) + '</div>';
}

export function collection(groups, f) {
  const names = [...new Set(groups.map(g => room(g.p)))].sort();
  if (!names.includes(f.room)) f.room = '';
  return title('Mes plantes') + `<div class="filters">${field('q', 'Rechercher', f.q, 'search', 'placeholder="Nom, espèce, notes…"')}${select('room', 'Pièce', f.room, {
    '': 'Toutes',
    ...Object.fromEntries(names.map(x => [x, x]))
  })}${select('status', 'État', f.status, {
    '': 'Tous',
    ...labels,
    watch: 'Santé à surveiller'
  })}</div><div class="grid" id="results">${results(groups, f)}</div>`;
}

export function results(groups, f) {
  const norm = x => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return groups.filter(({
    p,
    list
  }) => (!f.room || f.room === room(p)) && (!f.status || (f.status === 'watch' ? ['watch', 'bad'].includes(p.healthStatus) : list.some(e => e.status === f.status))) && norm([p.nom, p.espece, p.piece, p.notes].join(' ')).includes(norm(f.q))).map(({
    p,
    list
  }) => {
    const e = list[0];
    return `<section>${openPlant(p)}<small>${p.espece && p.piece ? esc(p.espece) + ' · ' : ''}${HEALTH_STATUSES[p.healthStatus].shortLabel}</small>
    ${list.slice(0, 2).map(x => `<p class="flex">${taskIcon(x.task)}<span class="grow">${esc(x.task.label)}</span>${badge(x)}</p>`).join('')}
    ${e && e.rank < 5 ? b('adjust', esc(e.task.label) + ' · Valider', key(p, e.task), 'wide') : ''}</section>`;
  }).join('') || empty('Aucune plante à afficher.');
}

export function sheet(p, plants, s) {
  const parent = plants.find(q => q.id === p.parentId);
  const list = events(p, s);
  const facts = [p.espece, p.piece, p.light, p.pot, p.soil].filter(Boolean).map(esc).join(' · ');
  return `<div class="cover">${photo(p)}</div><p>${facts}</p><p>${esc(p.notes)}</p>
    <div class="actions">${b('edit', 'Modifier', p.id)}${b('journal', '＋ Observation', p.id, 'primary')}${b('pause', p.pausedAt ? 'Reprendre' : 'Suspendre', p.id)}</div>
    ${parent ? 'Plante mère ' + b('plant', esc(parent.nom), parent.id) : ''}
    ${plants.filter(q => q.parentId === p.id).map(q => b('plant', 'Bouture · ' + esc(q.nom), q.id)).join('')}
    <h3>Santé · ${HEALTH_STATUSES[p.healthStatus].shortLabel}</h3>
    ${p.healthHistory.slice().reverse().map(j => `<small>${dateText(j.date)} · ${esc(HEALTH_STATUSES[j.status]?.shortLabel || j.status)} ${esc(j.note)}</small>`).join('')}
    <h3>Routines</h3>${list.map(e => taskLine(e, true)).join('') || empty('Aucune routine active')}
    <h3>Journal</h3>${history([p])}
    <div class="actions">${b('clone', 'Dupliquer', p.id)}${b('cut', 'Bouturer', p.id)}${b('delete', 'Supprimer', p.id, 'danger')}</div>`;
}

function history(plants) {
  return plants.flatMap(p => p.journal.map(j => ({
    ...j,
    plant: p.nom
  }))).reverse().sort((a, b) => b.date.localeCompare(a.date)).map(j => `<article><small>${dateText(j.date)} · ${esc(j.plant)}</small><strong>${esc(j.kind)} ${esc(j.label)}</strong><p>${esc(j.note)}</p>${j.photo ? `<img loading="lazy" src="${esc(j.photo)}" alt="Observation">` : ''}</article>`).join('') || empty('Les soins validés et les observations apparaîtront ici.');
}

export function agenda(plants, s, day, log) {
  const header = title('Agenda', b('log', log ? 'Calendrier' : 'Historique'));
  if (log) return header + row('Journal du jardin', history(plants));
  const d = parseDate(day),
    m = d.getMonth(),
    y = d.getFullYear(),
    first = new Date(y, m, 1),
    n = new Date(y, m + 1, 0).getDate();
  const future = forecast(plants, s, todayISO(), Math.max(0, Math.round((new Date(y, m + 1, 1) - parseDate(todayISO())) / 86400000)));
  const list = plants.flatMap(p => p.journal.map(j => ({
    ...j,
    p
  })));
  const dates = Array.from({
    length: n
  }, (_, i) => shift(toISO(first), i));
  const items = future.filter(e => e.date === day);
  return header + row(`<span class="top">${b('month', '‹<span class="sr">Mois précédent</span>', '-1')}${d.toLocaleDateString('fr-FR', {
    month: 'long',
    year: 'numeric'
  })}${b('month', '›<span class="sr">Mois suivant</span>', '1')}</span>`, `<div class="month">${[...'LMMJVSD'].map(x => '<small>' + x + '</small>').join('')}${'<span></span>'.repeat((first.getDay() + 6) % 7)}${dates.map((x, i) => b('day', i + 1, x, (x === day ? 'primary ' : '') + (future.some(e => e.date === x) || list.some(e => e.date === x) ? 'dot' : ''))).join('')}</div>${b('day', 'Aujourd’hui', todayISO(), 'quiet')}<small>• Soin prévu ou note du journal. Les retards sont regroupés aujourd’hui.</small>`) + row(dateText(day), items.map(e => openPlant(e.p) + (e.projection || day !== todayISO() ? `<p>${esc(e.task.label)} · prévision</p>` : taskLine(e))).join('') + list.filter(j => j.date === day).map(j => `<p>${esc(j.p.nom)} · ${esc(j.kind)} ${esc(j.label)} ${esc(j.note)}</p>`).join('') || empty('Rien de prévu à cette date.')) + row('Prochains soins · 30 jours', eventsList(plants, s));
}

function eventsList(plants, s) {
  return forecast(plants, s).map(e => `<p>${dateText(e.date)} · ${esc(e.p.nom)} — ${esc(e.task.label)} ${e.projection ? '(prévision)' : ''}</p>`).join('') || empty('Aucun soin daté.');
}

export function atelier(s) {
  return title('Atelier', '') + `<div class="grid">${row('Mon jardin', b('stats', 'Statistiques') + b('library', 'Bibliothèque') + b('guardian', 'Fiche de garde'))}
    ${row('Rythme des soins', b('winter', winter(s) ? 'Hiver actif' : 'Mode hiver') + b('vacation', s.vacationMode ? 'Reprendre' : 'Vacances') + '<p>Les alertes locales sont vérifiées à l’ouverture et au retour dans l’application. Pour des rappels en dehors de BibiLeaf, importe le calendrier.</p>' + b('notify', s.notify ? 'Désactiver les alertes' : 'Activer les alertes') + b('test', 'Tester') + b('ics', 'Calendrier · 30 j'))}
    ${row('Sauvegardes', '<p>Conserve une copie hors du navigateur avant de changer d’appareil ou de vider ses données.</p>' + b('full', 'Sauvegarde avec photos', '', 'primary') + b('json', 'JSON sans photos') + b('restore', 'Restaurer une sauvegarde'))}
    ${row('Excel', '<p>Édition simple par ID. Les cellules vides conservent les valeurs existantes. Les photos et journaux restent sur cet appareil.</p>' + b('xlsx', 'Exporter') + b('model', 'Modèle') + b('import', 'Importer'))}
    ${row('BibiLeaf · ' + APP_VERSION, b('update', 'Vérifier la mise à jour') + b('reset', 'Réafficher les conseils') + b('clear', 'Effacer ma collection', '', 'danger'))}</div>`;
}
