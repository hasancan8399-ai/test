import { en } from './en.js';
import { tr } from './tr.js';

const DICTS = { en, tr };
let currentLang = 'en';

export function setLang(lang) {
  currentLang = lang === 'tr' ? 'tr' : 'en';
  document.documentElement.lang = currentLang;
  return currentLang;
}

export function getLang() {
  return currentLang;
}

/**
 * Translate a key with optional {var} interpolation.
 * @param {string} key
 * @param {Record<string, string | number>} [vars]
 */
export function t(key, vars) {
  const dict = DICTS[currentLang] || en;
  let value = dict[key] ?? en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      value = value.replaceAll(`{${k}}`, String(v));
    }
  }
  return value;
}

export function formatDuration(mins) {
  const m = Math.max(0, Math.round(mins));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h > 0 && rem > 0) return `${h}${t('hourUnit')} ${rem}${t('minUnit')}`;
  if (h > 0) return `${h}${t('hourUnit')}`;
  return `${rem}${t('minUnit')}`;
}

export function formatClock(totalMins) {
  const m = ((Math.round(totalMins) % 1440) + 1440) % 1440;
  const hh = Math.floor(m / 60);
  const mm = m % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
