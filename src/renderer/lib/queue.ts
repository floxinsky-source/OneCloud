import type { ScTrack } from "../../shared/types";

/** В случайном порядке каждый трек играет один раз, пока не включён повтор списка. */
export function nextIndex(queue: ScTrack[], index: number, shuffle: boolean, loop: boolean, played: Set<number>): number {
  if (!queue.length) return -1;
  if (!shuffle) return index + 1 < queue.length ? index + 1 : loop ? 0 : -1;
  const id = queue[index]?.id;
  if (id) played.add(id);
  let available = queue.map((_, i) => i).filter(i => !played.has(queue[i].id));
  if (!available.length && loop) {
    played.clear();
    if (id) played.add(id);
    available = queue.map((_, i) => i).filter(i => queue[i].id !== id);
    if (!available.length) return 0;
  }
  return available.length ? available[Math.floor(Math.random() * available.length)] : -1;
}

export function freshTracks(queue: ScTrack[], related: ScTrack[]): ScTrack[] {
  const ids = new Set(queue.map(t => t.id));
  return related.filter(t => {
    if (!t?.id || !t.title || !t.permalink_url || t.streamable === false || t.policy === "BLOCK" || ids.has(t.id)) return false;
    ids.add(t.id);
    return true;
  });
}
