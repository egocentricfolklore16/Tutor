/**
 * A missing record means this browser has never seen the user, not that they just levelled up.
 */
export function hasNewLevel(storedLevel, currentLevel) {
  const lastSeen = Number.parseInt(storedLevel, 10);
  return Number.isFinite(lastSeen) && currentLevel > lastSeen;
}
