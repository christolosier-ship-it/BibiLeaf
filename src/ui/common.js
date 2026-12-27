import { esc } from '../utils/html.js';
import { todayISO, parseDate } from '../utils/date.js';
import { CARE_TASK_DEFS } from '../models/plant.js';
export const tabs = ['Aujourd’hui', 'Plantes', 'Agenda', 'Pièces', 'Atelier'];
export const art = n => `<i aria-hidden="true" class="art" style="background-position:${n % 4 * 100 / 3}% ${Math.floor(n / 4) * 100 / 3}%"></i>`;
export const taskIcon = t => art(Object.hasOwn(CARE_TASK_DEFS, t.type) ? 6 + Object.keys(CARE_TASK_DEFS).indexOf(t.type) : 1);
export const photo = p => p.photo ? `<img class="portrait" src="${esc(p.photo)}" alt="">` : art(0);
export const dateText = d => parseDate(d)?.toLocaleDateString('fr-FR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric'
}) || 'À définir';
export const button = (a, title, v = '', cls = '') => `<button type="button" class="${cls}" data-a="${a}" data-v="${esc(v)}">${title}</button>`;
export const field = (key, label, value = '', type = 'text', attrs = '') => `<label>${label}<input name="${key}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
export const tick = (key, label, on) => `<label class="tick"><input name="${key}" type="checkbox" ${on ? 'checked' : ''}>${label}</label>`;
export const past = () => `max="${todayISO()}"`;
export const select = (key, label, value, choices) => `<label>${label}<select name="${key}">${Object.entries(choices).map(([v, c]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(c.label || c)}</option>`).join('')}</select></label>`;
export const row = (title, body) => `<section><h2>${title}</h2>${body}</section>`;
export const empty = msg => `<p class="empty">${msg}</p>`;
export const openPlant = p => button('plant', photo(p) + '<span>' + esc(p.nom) + '<small>' + esc(p.piece || p.espece || 'Ma collection') + '</small></span>', p.id, 'plant');
export const submit = title => `<button class="primary" type="submit">${title}</button>`;

export function modal(title, content, onSave) {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = `<div class="top"><h2>${esc(title)}</h2><button aria-label="Fermer" data-a="close">×</button></div><form>${content}<p role="alert"></p></form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form');
  let dirty = false,
    busy = false;
  form.oninput = () => {
    dirty = true;
  };
  form.onsubmit = async e => {
    e.preventDefault();
    if (busy || !onSave) return;
    busy = true;
    try {
      if ((await onSave(new FormData(form), form)) !== false) dialog.close();
    } catch (err) {
      const el = form.querySelector('[role=alert]');
      el.textContent = err.message;
      el.scrollIntoView();
    } finally {
      busy = false;
    }
  };
  dialog.addEventListener('cancel', e => {
    if (busy || dirty && !confirm('Fermer sans enregistrer ?')) e.preventDefault();
  });
  dialog.onclose = () => dialog.remove();
  dialog.showModal();
  return form;
}
