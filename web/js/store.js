// Shared client-side store for the RUBHYSANT web client.

export const DEFAULT_PALETTE = [
  '#ff8a3d', '#ff3b5c', '#ffd23f', '#f4f7ff', '#2f7bff', '#35e07a', '#22d3ee', '#ff4fd8', '#a78bfa', '#c6ff4a',
  '#ff9ecb', '#7dd3fc', '#fca5a5', '#fde68a', '#86efac', '#93c5fd', '#d8b4fe', '#f0abfc', '#5eead4', '#fb923c',
];

export const app = {
  user: null,
  me: null,
  catalog: null,
  universe: null,
  ws: null,
  activity: [],
  chat: [],
  rooms: [],
  online: { count: 0, real: 0, archivists: 0, explorers: [] },
  listeners: { chat: new Set(), rooms: new Set(), room: new Set(), room_chat: new Set(), feedback: new Set(), presence: new Set(), activity: new Set() },
  on(evt, fn) {
    const set = this.listeners[evt];
    if (!set) return () => {};
    set.add(fn);
    return () => set.delete(fn);
  },
  emit(evt, data) {
    const set = this.listeners[evt];
    if (!set) return;
    for (const fn of [...set]) { try { fn(data); } catch (e) { console.error(e); } }
  },
  go(hash) { location.hash = hash; },
  refreshMe: async () => {},
  updateChrome: () => {},
  applyTheme: () => {},
  toastRewards: () => {},
  activeSkinColors: null,
  prefs: { autoRotate: true },
  pageCleanup: null,
  serverTime: Math.floor(Date.now() / 1000),
};

export function puzzleById(id) {
  return app.catalog?.puzzles?.find((p) => p.id === id) || null;
}
export function trialById(id) {
  return app.catalog?.trials?.find((t) => t.id === id) || null;
}
export function trialForPuzzle(puzzleId) {
  return app.catalog?.trials?.find((t) => t.puzzle_id === puzzleId) || null;
}
export function ownedItems(kind = null) {
  const items = app.me?.owned_items || [];
  return kind ? items.filter((i) => i.kind === kind) : items;
}
export function equippedPayload(kind) {
  const eq = app.me?.user?.equipped || {};
  const id = kind === 'skin' ? eq.skin : kind === 'skyline' ? eq.skyline : eq.soundscape;
  const item = (app.me?.owned_items || []).find((i) => i.id === id);
  return item?.payload || null;
}
