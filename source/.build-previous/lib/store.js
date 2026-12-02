export function load(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v == null ? fallback : JSON.parse(v);
  } catch (e) {
    console.warn('load failed', key, e);
    return fallback;
  }
}

export function save(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (e) {
    console.warn('save failed', key, e);
  }
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function today() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) {
    return false;
  }
}

export async function shareText(text, title) {
  try {
    if (navigator.share) {
      await navigator.share({ text, title: title || '会议纪要' });
      return true;
    }
  } catch (e) {
    return false;
  }
  return false;
}

export const KEYS = {
  settings: 'pipeqc.settings.v1',
  cache: 'pipeqc.cache.v1',
  usage: 'pipeqc.usage.v1',
  meetings: 'pipeqc.meetings.v1',
  history: 'pipeqc.history.v1',
  favs: 'pipeqc.favs.v1',
  drawings: 'pipeqc.drawings.v1'
};
