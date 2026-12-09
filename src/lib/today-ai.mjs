// Shared validation and offline ordering. Provider output may only select these tasks.
export function normalizeTodayInput(value) {
  if (!value || !['bn', 'en'].includes(value.language) || !/^\d{4}-\d{2}-\d{2}$/.test(value.date || '') || !Number.isFinite(Date.parse(value.date))) return null;
  if (value.cropDay !== null && (!Number.isInteger(value.cropDay) || value.cropDay < 0 || value.cropDay > 3650)) return null;
  if (!['unavailable', 'normal', 'humid', 'current', 'forecast', 'heavy'].includes(value.weather) || !['none', 'healthy', 'marks', 'unclear', 'stale'].includes(value.photo)) return null;
  if (!Array.isArray(value.tasks) || value.tasks.length < 1 || value.tasks.length > 12) return null;
  const tasks = [];
  for (const task of value.tasks) {
    if (!task || !['field', 'photo'].includes(task.source) || !new RegExp(`^${task.source}:[a-z0-9][a-z0-9-]{0,60}$`).test(task.id || '')) return null;
    if (typeof task.title !== 'string' || !task.title.trim() || task.title.length > 400 || typeof task.why !== 'string' || task.why.length > 900) return null;
    tasks.push({ id: task.id, source: task.source, title: task.title.trim(), why: task.why.trim() });
  }
  if (new Set(tasks.map(task => task.id)).size !== tasks.length) return null;
  return { language: value.language, date: value.date, cropDay: value.cropDay, weather: value.weather, photo: value.photo, tasks };
}

export function previewTaskIds(input) {
  const score = task => task.id.startsWith('field:rain-') ? 0 : task.source === 'photo' && input.photo === 'marks' ? 1 : task.source === 'field' ? 2 : 3;
  const ranked = [...input.tasks].sort((a, b) => score(a) - score(b));
  const chosen = ranked.slice(0, 3);
  for (const source of ['field', 'photo']) {
    const task = ranked.find(item => item.source === source);
    if (task && !chosen.some(item => item.source === source)) chosen[chosen.length - 1] = task;
  }
  return chosen.map(task => task.id);
}

export function validateTaskIds(value, input) {
  const ids = value?.taskIds;
  if (!Array.isArray(ids) || !ids.length || ids.length > 3 || new Set(ids).size !== ids.length || ids.some(id => !input.tasks.some(task => task.id === id))) return null;
  if (['field', 'photo'].every(source => input.tasks.some(task => task.source === source)) && !['field', 'photo'].every(source => ids.some(id => input.tasks.find(task => task.id === id)?.source === source))) return null;
  return ids;
}
