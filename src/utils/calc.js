import { addDays, diffDays, todayISO, toISO, parseDate } from './date.js';
import { createPlant } from '../models/plant.js';
export const defaults = {
  winterMode: false,
  winterAutoEnabled: false,
  winterAutoStart: '11-01',
  winterAutoEnd: '03-31',
  vacationMode: false,
  vacationStartedAt: null,
  ignoredSuggestions: [],
  roomFilter: 'all',
  notify: false
};

export function winter(s, day = todayISO()) {
  const md = day.slice(5),
    a = s.winterAutoStart,
    b = s.winterAutoEnd;
  return s.winterMode || s.winterAutoEnabled && (a <= b ? md >= a && md <= b : md >= a || md <= b);
}

export function frequency(t, s, day) {
  const m = +day.slice(5, 7);
  const season = m < 3 || m === 12 ? 'winter' : m < 6 ? 'spring' : m < 9 ? 'summer' : 'autumn';
  if (winter(s, day)) return t.winterDays || (t.winterSensitive ? Math.max(1, Math.floor(t.frequencyDays * 1.5)) : t.frequencyDays);
  return t[season + 'Days'] || t.frequencyDays;
}

export function shift(day, n) {
  return toISO(addDays(parseDate(day), n));
}

export function events(p, s, day = todayISO()) {
  return p.careTasks.filter(t => t.enabled).map(task => {
    const every = frequency(task, s, day);
    let date = task.lastDoneAt ? shift(task.lastDoneAt, every + task.offset) : null;
    if (task.deferUntil) date = task.deferUntil;
    const delta = date ? diffDays(parseDate(date), parseDate(day)) : null;
    const status = s.vacationMode || p.pausedAt ? 'paused' : !date ? 'setup' : delta < 0 ? 'late' : delta === 0 ? 'today' : delta <= 2 ? 'soon' : 'ok';
    const rank = {
      late: 0,
      today: 1,
      setup: 2,
      soon: 3,
      ok: 4,
      paused: 5
    }[status];
    return {
      p,
      task,
      date,
      delta,
      every,
      status,
      rank
    };
  }).sort(compare);
}

export function compare(a, b) {
  return (a?.rank ?? 6) - (b?.rank ?? 6) || (a?.delta ?? 0) - (b?.delta ?? 0);
}

export function forecast(plants, s, from = todayISO(), days = 30) {
  const list = [];
  for (const p of plants) for (const event of events(p, s, from)) {
    if (!event.date || event.status === 'paused') continue;
    let date = event.delta < 0 ? from : event.date;
    const end = shift(from, days - 1);
    for (let i = 0; date <= end && i < days; i++) {
      list.push({
        ...event,
        date,
        projection: i > 0
      });
      date = shift(date, frequency(event.task, s, date));
    }
  }
  return list.sort((a, b) => a.date.localeCompare(b.date));
}

// Une pause globale et une pause individuelle peuvent se chevaucher.

export function pause(p, wasPaused, isPaused, day = todayISO()) {
  if (wasPaused === isPaused) return p;
  if (isPaused) return {
    ...p,
    pauseStart: day
  };
  const start = p.pauseStart || day;
  const duration = diffDays(parseDate(day), parseDate(start));
  return {
    ...p,
    pauseStart: null,
    careTasks: p.careTasks.map(t => !t.enabled ? t : {
      ...t,
      offset: t.offset + (t.lastDoneAt ? Math.max(0, diffDays(parseDate(day), parseDate(t.lastDoneAt > start ? t.lastDoneAt : start))) : 0),
      deferUntil: t.deferUntil ? shift(t.deferUntil, Math.max(0, duration)) : null
    })
  };
}

export function record(p, types, kind, date = todayISO(), amount) {
  const journal = [...p.journal];
  const careTasks = p.careTasks.map(t => {
    if (!types.includes(t.type)) return t;
    const quantity = amount ?? t.quantity;
    if (kind === 'Correction') {
      const previous = journal.findLast(j => j.type === t.type && j.kind === 'Soin' && j.date === t.lastDoneAt);
      if (previous) journal[journal.indexOf(previous)] = {
        ...previous,
        date
      };
    }
    journal.push({
      kind,
      type: t.type,
      label: t.label,
      date: kind === 'Report' || kind === 'Terre humide' ? todayISO() : date,
      note: kind === 'Soin' ? quantity : kind === 'Correction' ? 'Date rectifiée' : 'Revoir le ' + date
    });
    return kind === 'Soin' || kind === 'Correction' ? {
      ...t,
      lastDoneAt: date,
      offset: 0,
      deferUntil: null
    } : {
      ...t,
      deferUntil: date
    };
  });
  return createPlant({
    ...p,
    careTasks,
    journal
  });
}
