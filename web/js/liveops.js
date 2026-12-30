// LiveOps schedule selection: pure so the card can re-evaluate on every tick
// and the event boundary logic is testable without a browser.
export function pickLiveops(events, nowAt) {
  const list = Array.isArray(events) ? events : [];
  const active = list
    .filter((e) => e.starts_at <= nowAt && nowAt < e.ends_at)
    .sort((a, b) => a.ends_at - b.ends_at)[0];
  const upcoming = list
    .filter((e) => e.starts_at > nowAt)
    .sort((a, b) => a.starts_at - b.starts_at)[0];
  const last = list
    .filter((e) => e.ends_at <= nowAt)
    .sort((a, b) => b.ends_at - a.ends_at)[0];
  return { active: active || null, upcoming: upcoming || null, last: last || null };
}
