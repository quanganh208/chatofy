/**
 * Overlays a spec has mounted. An `Overlay` follows the page's room with a
 * one-second poll that only `destroy()` stops, so a spec that leaves one alive
 * has the poll fire after the test environment is gone.
 */
const mounted: { destroy(): void }[] = [];

/** Remember an overlay so `destroyTrackedOverlays` takes it down. */
export function trackOverlay<T extends { destroy(): void }>(overlay: T): T {
  mounted.push(overlay);
  return overlay;
}

/** Destroy every tracked overlay; call it from `afterEach`. */
export function destroyTrackedOverlays(): void {
  for (const overlay of mounted.splice(0)) overlay.destroy();
}
