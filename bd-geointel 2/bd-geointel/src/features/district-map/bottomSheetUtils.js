const SNAP_ORDER = ['peek', 'half', 'full'];

export function snapAfterDrag(currentSnap, deltaY) {
  const currentIndex = SNAP_ORDER.indexOf(currentSnap);
  if (deltaY < -45) return SNAP_ORDER[Math.min(currentIndex + 1, SNAP_ORDER.length - 1)];
  if (deltaY > 45) return SNAP_ORDER[Math.max(currentIndex - 1, 0)];
  return currentSnap;
}

export function nextSnap(currentSnap) {
  return SNAP_ORDER[(SNAP_ORDER.indexOf(currentSnap) + 1) % SNAP_ORDER.length];
}
