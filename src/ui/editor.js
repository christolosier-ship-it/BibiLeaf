import { createPlant, createCareTask, PLANT_PROFILES, HEALTH_STATUSES, careTasksFromProfile } from '../models/plant.js';
import { todayISO } from '../utils/date.js';
import { modal, field, select, tick, submit, button, past, taskIcon, photo } from './common.js';
import { compressImageFile } from './photo.js';
import { esc } from '../utils/html.js';
import { record } from '../utils/calc.js';

function imageField(p) {
  return `<div class="flex"><div class="preview">${photo(p)}</div><label class="grow">Photo<input type="file" name="image" accept="image/*"></label></div>${p.photo ? tick('remove', 'Retirer la photo', false) : ''}`;
}

function watchImage(form, p) {
  let pending = Promise.resolve(p.photo);
  form.elements.image.onchange = e => {
    const file = e.target.files[0];
    if (!file) return;
    if (form.elements.remove) form.elements.remove.checked = false;
    pending = compressImageFile(file);
    pending.then(src => {
      form.querySelector('.preview').innerHTML = photo({
        photo: src
      });
    }).catch(e => alert(e.message));
  };
  return () => form.elements.remove?.checked ? null : pending;
}

function routine(t) {
  return `<details><summary>${taskIcon(t)} ${esc(t.label)} <small>${t.enabled ? t.frequencyDays + ' j' : 'Inactif'}</small></summary>
    ${tick('enabled', 'Activer', t.enabled)}<div class="pair">${field('frequencyDays', 'Tous les (jours)', t.frequencyDays, 'number', 'min="1" max="36500" required')}
    ${field('lastDoneAt', 'Dernière date', t.lastDoneAt, 'date', past())}</div>${field('quantity', 'Quantité ou consigne', t.quantity)}
    <small>Intervalles saisonniers en jours, facultatifs</small><div class="pair">${['spring', 'summer', 'autumn', 'winter'].map((k, i) => field(k + 'Days', ['Printemps', 'Été', 'Automne', 'Hiver'][i], t[k + 'Days'], 'number', 'min="1" max="36500"')).join('')}</div>
    ${tick('winterSensitive', 'Espacer de 50 % en mode hiver sans intervalle défini', t.winterSensitive)}
    ${t.type.startsWith('custom-') ? tick('removeTask', 'Retirer cette routine', false) : ''}</details>`;
}

function collect(form, tasks) {
  return Array.from(form.querySelectorAll('details')).map((el, i) => {
    const task = {
      ...tasks[i]
    };
    for (const input of el.querySelectorAll('input')) {
      const {
        name,
        type,
        value,
        checked
      } = input;
      task[name] = type === 'checkbox' ? checked : type === 'number' ? Number(value) || null : type === 'date' ? value || null : value;
    }
    if (task.lastDoneAt !== tasks[i].lastDoneAt) {
      task.deferUntil = null;
      task.offset = 0;
    }
    return task;
  }).filter(t => !t.removeTask);
}

export function edit(p, save, isNew = false) {
  let tasks = p.careTasks;
  const form = modal(isNew ? 'Nouvelle plante' : 'Modifier la plante', `
    <fieldset>${imageField(p)}${field('nom', 'Nom', p.nom, 'text', 'required maxlength="100"')}${field('espece', 'Espèce', p.espece)}</fieldset>
    <fieldset>${field('piece', 'Pièce', p.piece)}${field('light', 'Exposition et orientation', p.light)}${field('pot', 'Pot · diamètre et matière', p.pot)}${field('soil', 'Substrat', p.soil)}</fieldset>
    <fieldset>${select('profilPlante', 'Profil de soins', p.profilPlante, PLANT_PROFILES)}<p id="description"></p><div id="routines">${tasks.map(routine).join('')}</div>${button('custom', '＋ Routine personnalisée')}</fieldset>
    <fieldset>${select('healthStatus', 'Santé', p.healthStatus, HEALTH_STATUSES)}
    <label>Notes<textarea name="notes">${esc(p.notes)}</textarea></label><div id="summary"></div></fieldset>
    <footer>${isNew ? button('prev', 'Retour') + button('next', 'Continuer', '', 'primary') : ''}${submit(isNew ? 'Ajouter la plante' : 'Enregistrer')}</footer>`, async data => {
    if (isNew && step < 3) {
      move(1);
      return false;
    }
    const nom = data.get('nom').trim();
    if (!nom) throw Error('Renseigne un nom');
    const fields = Object.fromEntries(['espece', 'piece', 'light', 'pot', 'soil', 'profilPlante', 'healthStatus', 'notes'].map(k => [k, data.get(k).trim()]));
    const healthHistory = [...p.healthHistory];
    if (fields.healthStatus !== p.healthStatus) healthHistory.push({
      status: fields.healthStatus,
      date: todayISO(),
      note: ''
    });
    const careTasks = collect(form, tasks);
    let plant = createPlant({
      ...p,
      ...fields,
      healthHistory,
      nom,
      careTasks,
      photo: await getPhoto(),
      updatedAt: new Date().toISOString()
    });
    for (const t of careTasks) {
      const prev = p.careTasks.find(x => x.type === t.type);
      if (!isNew && prev?.lastDoneAt && t.lastDoneAt && prev.lastDoneAt !== t.lastDoneAt) {
        const date = t.lastDoneAt;
        plant.careTasks.find(x => x.type === t.type).lastDoneAt = prev.lastDoneAt;
        plant = record(plant, [t.type], 'Correction', date);
      }
    }
    await save(plant);
  });
  const getPhoto = watchImage(form, p);
  const profile = form.elements.profilPlante,
    box = form.querySelector('#routines');
  let selected = profile.value;
  const description = () => form.querySelector('#description').textContent = PLANT_PROFILES[profile.value].description;
  description();
  profile.onchange = () => {
    if (profile.value !== 'custom') {
      if ((!isNew || box.dataset.changed) && !confirm('Remplacer les intervalles par ceux du profil ?')) {
        profile.value = selected;
        return;
      }
      const current = collect(form, tasks);
      tasks = careTasksFromProfile(profile.value, {
        careTasks: current
      }).map(t => {
        const old = current.find(x => x.type === t.type);
        return {
          ...t,
          offset: old.offset,
          deferUntil: old.deferUntil
        };
      }).concat(current.filter(t => t.type.startsWith('custom-')));
      box.innerHTML = tasks.map(routine).join('');
    }
    selected = profile.value;
    description();
  };
  box.oninput = e => {
    box.dataset.changed = '1';
    if (e.target.name !== 'lastDoneAt') {
      selected = profile.value = 'custom';
      description();
    }
    const el = e.target.closest('details');
    el.querySelector('small').textContent = el.querySelector('[name=enabled]').checked ? el.querySelector('[name=frequencyDays]').value + ' j' : 'Inactif';
  };
  form.querySelector('[data-a=custom]').onclick = () => {
    const label = prompt('Nom de la routine')?.trim();
    if (!label) return;
    const t = createCareTask('custom-' + crypto.randomUUID(), {
      enabled: true,
      label,
      winterSensitive: false
    });
    tasks.push(t);
    box.insertAdjacentHTML('beforeend', routine(t));
    box.lastElementChild.open = true;
    box.lastElementChild.querySelector('input').dispatchEvent(new Event('input', {
      bubbles: true
    }));
  };
  let step = 0;
  function move(delta) {
    const panels = [...form.querySelectorAll('fieldset')];
    if (delta > 0) {
      if (!step && !form.elements.nom.value.trim()) {
        form.elements.nom.value = '';
        form.elements.nom.reportValidity();
        return;
      }
      for (const input of panels[step].querySelectorAll('input')) {
        if (!input.checkValidity()) {
          if (input.closest('details')) input.closest('details').open = true;
          input.reportValidity();
          return;
        }
      }
    }
    step += delta;
    panels.forEach((el, i) => el.hidden = i !== step);
    form.querySelector('[data-a=prev]').hidden = !step;
    form.querySelector('[data-a=next]').hidden = step === 3;
    form.querySelector('[type=submit]').hidden = step !== 3;
    form.closest('dialog').querySelector('h2').textContent = step + 1 + '/4 · ' + ['Identité', 'Emplacement', 'Routines', 'Confirmation'][step];
    form.querySelector('#summary').textContent = form.elements.nom.value + ' · ' + collect(form, tasks).filter(t => t.enabled).map(t => t.label + ' ' + t.frequencyDays + ' j').join(', ');
    form.closest('dialog').scrollTop = 0;
  }
  if (isNew) {
    form.querySelector('[data-a=prev]').onclick = () => move(-1);
    form.querySelector('[data-a=next]').onclick = () => move(1);
    move(0);
  }
}

export function observe(p, save) {
  const form = modal('Journal de ' + p.nom, `${imageField({})}${field('date', 'Date', todayISO(), 'date', past() + ' required')}
    ${select('kind', 'Observation', 'Croissance', Object.fromEntries(['Croissance', 'Floraison', 'Maladie', 'Parasites', 'Traitement', 'Note'].map(x => [x, x])))}
    ${field('height', 'Hauteur en cm', '', 'number', 'min="0" step="0.1"')}${field('leaves', 'Nouvelles feuilles', '', 'number', 'min="0"')}
    ${select('status', 'État de santé', p.healthStatus, HEALTH_STATUSES)}<label>Note<textarea name="note"></textarea></label>${submit('Ajouter au journal')}`, async data => {
    const note = [data.get('note'), data.get('height') && data.get('height') + ' cm', data.get('leaves') && data.get('leaves') + ' feuille(s)'].filter(Boolean).join(' · ');
    const status = data.get('status'),
      date = data.get('date');
    const entry = {
      id: crypto.randomUUID(),
      kind: data.get('kind'),
      note,
      date,
      photo: await getPhoto()
    };
    const healthHistory = [...p.healthHistory, {
      date,
      status,
      note
    }];
    await save({
      ...p,
      healthHistory,
      healthStatus: status,
      journal: [...p.journal, entry]
    });
  });
  const getPhoto = watchImage(form, {});
}
