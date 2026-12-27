import { createPlant, applyPlantProfile } from './src/models/plant.js';
import { todayISO, parseDate, toISO } from './src/utils/date.js';
import { esc } from './src/utils/html.js';
import { winter, events, record, pause, shift, defaults } from './src/utils/calc.js';
import { read, save } from './src/storage/idb.js';
import { tabs, art, button as b, modal, field, submit, tick, past } from './src/ui/common.js';
import { edit, observe } from './src/ui/editor.js';
import { agenda, atelier, collection, dashboard, groups, results, rooms, sheet } from './src/ui/views.js';
import { browse, stats, guardian, winterForm } from './src/ui/tools.js';
import { transfer } from './src/import-export/actions.js';
import { register, update, notify, permission, download } from './src/platform.js';
const page = document.querySelector('#page'),
  toast = document.querySelector('#toast');
let state,
  tab = 0,
  day = todayISO(),
  log = false,
  hidden,
  undo,
  timer,
  sorted,
  busy = false;
const filters = {
  room: '',
  status: '',
  q: ''
};
const plant = id => state.plants.find(p => p.id === id);
const dialog = () => [...document.querySelectorAll('dialog[open]')].at(-1);

function message(text, reversible = false) {
  clearTimeout(timer);
  toast.hidden = false;
  toast.innerHTML = esc(text) + (reversible ? b('undo', 'Annuler') : '');
  timer = setTimeout(() => {
    toast.hidden = true;
    undo = null;
  }, 6000);
}

function render() {
  const {
    plants,
    settings: s
  } = state;
  sorted = groups(plants, s);
  document.querySelector('#modes').innerHTML = b('winter', art(14) + (winter(s) ? 'Hiver' : '') + '<span class="sr">Mode hiver</span>') + b('vacation', art(15) + (s.vacationMode ? 'Pause' : '') + '<span class="sr">Vacances</span>');
  document.querySelector('nav').innerHTML = tabs.map((name, i) => b('tab', art(i + 1) + name, i, i === tab ? 'active' : '')).join('');
  document.querySelector('nav .active').setAttribute('aria-current', 'page');
  page.innerHTML = [() => dashboard(sorted, s, hidden), () => collection(sorted, filters), () => agenda(plants, s, day, log), () => rooms(sorted), () => atelier(s)][tab]();
}

async function commit(plants, settings = state.settings, text = 'Enregistré', replace = false, reversible = false) {
  if (busy) throw Error('Enregistrement en cours');
  busy = true;
  const previous = state;
  try {
    state = await save(state, plants, settings, replace);
    undo = reversible ? previous : null;
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    render();
    message(text, reversible);
  } finally {
    busy = false;
  }
}

function change(p, text, reversible = false) {
  const next = plant(p.id) ? state.plants.map(q => q.id === p.id ? p : q) : [...state.plants, p];
  return commit(next, state.settings, text, false, reversible);
}

function start(data = {}) {
  const p = createPlant(data);
  if (state.settings.vacationMode) p.pauseStart = todayISO();
  edit(p.profilPlante === 'custom' ? p : createPlant(applyPlantProfile(p, p.profilPlante)), q => change(q, 'Plante ajoutée'), true);
}

function batch(single) {
  const list = (single ? events(single, state.settings) : sorted.flatMap(g => g.list)).filter(e => e.rank < (single ? 4 : 2));
  modal(single ? single.nom : 'Ma tournée', list.map(({
    p,
    task
  }, i) => tick('item' + i, esc(p.nom + ' · ' + task.label + ' ' + task.quantity), false)).join('') + submit('Valider la sélection'), data => {
    const checked = list.filter((_, i) => data.has('item' + i));
    if (!checked.length) throw Error('Sélectionne les soins réalisés.');
    return commit(state.plants.map(p => {
      const types = checked.filter(e => e.p === p).map(e => e.task.type);
      return types.length ? record(p, types, 'Soin') : p;
    }), state.settings, checked.length + ' soin(s) validé(s)', false, true);
  });
}

function care(action, value) {
  const [id, type] = JSON.parse(value),
    p = plant(id),
    t = p.careTasks.find(x => x.type === type);
  const done = (kind, date, quantity) => change(record(p, [type], kind, date, quantity), kind + ' · ' + p.nom, true);
  if (action === 'done') return done('Soin');
  const later = action === 'later' || action === 'wet',
    adjust = action === 'adjust';
  const date = later ? shift(todayISO(), action === 'wet' ? 2 : 1) : adjust ? todayISO() : t.lastDoneAt || todayISO();
  modal(p.nom + ' · ' + t.label, field('date', later ? 'Revoir le' : 'Date du soin', date, 'date', (later ? 'min="' + shift(todayISO(), 1) + '"' : past()) + ' required') + (adjust ? field('amount', 'Quantité ou note pour cette fois', t.quantity) : '') + submit(later ? 'Reporter' : adjust ? 'Valider le soin' : 'Corriger la date'), data => done({
    later: 'Report',
    wet: 'Terre humide',
    correct: 'Correction',
    adjust: 'Soin'
  }[action], data.get('date'), data.get('amount')));
}

async function handle(action, v) {
  const {
    plants,
    settings: s
  } = state;
  const p = plant(v);
  const prefs = next => commit(plants, next);
  switch (action) {
    case 'tab':
      toast.hidden = true;
      tab = +v;
      window.scrollTo(0, 0);
      break;
    case 'room':
      Object.assign(filters, {
        room: v,
        q: '',
        status: ''
      });
      tab = 1;
      window.scrollTo(0, 0);
      break;
    case 'new':
      return start();
    case 'library':
      return browse(start);
    case 'plant':
      return modal(p.nom, sheet(p, plants, s));
    case 'edit':
      return edit(p, q => change(q));
    case 'journal':
      return observe(p, q => change(q, 'Observation ajoutée'));
    case 'clone':
    case 'cut':
      return start({
        nom: p.nom + (action === 'cut' ? ' · bouture' : ' · copie'),
        parentId: action === 'cut' ? p.id : null,
        piece: p.piece,
        espece: p.espece,
        light: p.light,
        soil: p.soil,
        notes: p.notes,
        pot: p.pot,
        photo: action === 'clone' ? p.photo : null,
        careTasks: p.careTasks.map(t => ({
          ...t,
          lastDoneAt: null,
          offset: 0,
          deferUntil: null
        }))
      });
    case 'delete':
      if (confirm('Supprimer ' + p.nom + ' et son journal ?')) return commit(plants.filter(q => q !== p), s, 'Plante supprimée', false, true);
      return;
    case 'pause':
      return change({
        ...pause(p, !!(s.vacationMode || p.pausedAt), !!(s.vacationMode || !p.pausedAt)),
        pausedAt: p.pausedAt ? null : todayISO()
      });
    case 'vacation':
      {
        if (!confirm(s.vacationMode ? 'Reprendre les échéances ?' : 'Suspendre le décompte pour toute la collection ?')) return;
        const on = !s.vacationMode;
        return commit(plants.map(q => q.pausedAt ? q : pause(q, !on, on)), {
          ...s,
          vacationMode: on,
          vacationStartedAt: on ? todayISO() : null
        }, on ? 'Vacances activées' : 'Décompte repris');
      }
    case 'winter':
      return winterForm(s, prefs);
    case 'adjust':
    case 'done':
    case 'correct':
    case 'wet':
    case 'later':
      return care(action, v);
    case 'batch':
      return batch(p);
    case 'tour':
      return batch();
    case 'undo':
      if (undo) return commit(undo.plants, undo.settings, 'Action annulée');
      return;
    case 'month':
      {
        const d = parseDate(day);
        day = toISO(new Date(d.getFullYear(), d.getMonth() + Number(v), 1));
        break;
      }
    case 'day':
      day = v;
      break;
    case 'log':
      log = !log;
      break;
    case 'hide':
      hidden = v;
      break;
    case 'ignore':
      return prefs({
        ...s,
        ignoredSuggestions: [...s.ignoredSuggestions, 'health:' + v]
      });
    case 'reset':
      hidden = null;
      return prefs({
        ...s,
        ignoredSuggestions: []
      });
    case 'stats':
      return stats(plants);
    case 'guardian':
      return guardian(plants, s, download);
    case 'clear':
      if (prompt('Pour supprimer toutes les plantes et leurs photos, saisis EFFACER') === 'EFFACER') return commit([], defaults, 'Collection effacée', true);
      return;
    case 'notify':
      if (!s.notify) await permission();
      return prefs({
        ...s,
        notify: !s.notify
      });
    case 'test':
      return notify(state, true);
    case 'update':
      return message(await update());
    case 'full':
    case 'json':
    case 'ics':
    case 'xlsx':
    case 'model':
    case 'import':
    case 'restore':
      return transfer(action, state, commit);
    default:
      return;
  }
  render();
}
document.addEventListener('click', async e => {
  const btn = e.target.closest('button[data-a]');
  if (!btn || !state || busy) return;
  const {
    a,
    v
  } = btn.dataset;
  if (a === 'close') {
    const d = btn.closest('dialog');
    if (d.dispatchEvent(new Event('cancel', {
      cancelable: true
    }))) d.close();
    return;
  }
  try {
    await handle(a, v);
  } catch (err) {
    alert(err.message);
  }
});
page.addEventListener('input', e => {
  if (!e.target.closest('.filters')) return;
  filters[e.target.name] = e.target.value;
  document.querySelector('#results').innerHTML = results(sorted, filters);
});

async function init() {
  state = await read();
  if (state.migrate) state = await save(state, state.plants, state.settings, true);
  filters.room = state.settings.roomFilter?.replace(/^room:/, '');
  render();
  try {
    await register();
    await notify(state);
  } catch {
    message('Cache ou alertes indisponibles. Vérifie la connexion.');
  }
}
init().catch(err => {
  page.textContent = 'Impossible de charger le carnet. Conserve les données du site et réessaie. ' + err.message;
  state = null;
});
document.addEventListener('visibilitychange', () => {
  if (state && !document.hidden && !dialog()) {
    render();
    notify(state).catch(() => message('Alerte indisponible.'));
  }
});
