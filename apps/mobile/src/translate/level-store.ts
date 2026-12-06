/**
 * The microphone level, held outside React state. The session reports it ten times a
 * second; as screen state, every report re-rendered the whole transcript. Here only the
 * meter that subscribes to it redraws.
 */

export class LevelStore {
  private value = 0;
  private readonly listeners = new Set<() => void>();

  set(next: number): void {
    if (next === this.value) return;
    this.value = next;
    for (const listener of this.listeners) listener();
  }

  /** Bound, so it can be handed straight to `useSyncExternalStore`. */
  readonly get = (): number => this.value;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
}
