// What a vertex or edge carries on the canvas, and how to update it cheaply.
export interface Data {
  id: string;
  text: string;
  source?: string;
  target?: string;
  color?: string;
  shape?: string;
}

/** Only the fields that differ between prev and next, or null when nothing changed. */
export function diffData(prev: Data | undefined, next: Data): Partial<Data> | null {
  if (!prev) return next;
  const patch: Partial<Data> = {};
  let changed = false;
  for (const key of Object.keys(next) as (keyof Data)[]) {
    if (prev[key] !== next[key]) {
      (patch as Record<string, unknown>)[key] = next[key];
      changed = true;
    }
  }
  return changed ? patch : null;
}
