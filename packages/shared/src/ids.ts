let seq = 0;

export function uid(prefix = 'id'): string {
  seq += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}${seq.toString(36)}`;
}
