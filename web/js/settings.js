// Persistent player settings: physics, visuals, controls and audio.
// Every slider in the settings panel updates these live and persists them.

import { sound } from './audio.js';

export const DEFAULT_SETTINGS = {
  physics: { animMs: 150, easing: 'cubic', inertia: 0.9, sensitivity: 1.0, autoRotateSpeed: 1.0, dragTurn: true },
  visuals: { quality: 'auto', dprCap: 2, fov: 42, wireframe: true, alpha4d: 0.66, colorblind: false, reducedMotion: false },
  controls: { wheelZoom: true, invertDrag: false },
  audio: { volume: 0.8 },
};

export const COLORBLIND_PALETTE = ['#E69F00', '#56B4E9', '#009E73', '#F0E442', '#0072B2', '#D55E00', '#CC79A7', '#FFFFFF'];

const KEY = 'rubhysant_settings';
const clone = (o) => JSON.parse(JSON.stringify(o));

function merge(base, src) {
  const out = clone(base);
  if (!src || typeof src !== 'object') return out;
  for (const k of Object.keys(out)) {
    if (src[k] === undefined || src[k] === null) continue;
    if (typeof out[k] === 'object' && !Array.isArray(out[k])) out[k] = merge(out[k], src[k]);
    else if (typeof out[k] === typeof src[k]) out[k] = src[k];
    else if (typeof out[k] === 'number' && typeof src[k] === 'string' && !Number.isNaN(Number(src[k]))) out[k] = Number(src[k]);
  }
  return out;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return merge(DEFAULT_SETTINGS, JSON.parse(raw));
    const fresh = clone(DEFAULT_SETTINGS);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) fresh.visuals.reducedMotion = true;
    return fresh;
  } catch {
    return clone(DEFAULT_SETTINGS);
  }
}

export const settings = load();
const listeners = new Set();

export function onSettings(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function applyGlobalSettings() {
  document.documentElement.classList.toggle('reduced-motion', !!settings.visuals.reducedMotion);
  sound.setVolume(settings.audio.volume);
}

export function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* ignore */ }
  applyGlobalSettings();
  for (const fn of [...listeners]) {
    try { fn(settings); } catch (e) { console.error(e); }
  }
}

export function updateSetting(path, value) {
  const parts = path.split('.');
  let obj = settings;
  for (let i = 0; i < parts.length - 1; i++) obj = obj[parts[i]];
  obj[parts[parts.length - 1]] = value;
  saveSettings();
}

export function resetSettings() {
  const fresh = clone(DEFAULT_SETTINGS);
  for (const k of Object.keys(fresh)) settings[k] = fresh[k];
  saveSettings();
}

applyGlobalSettings();

