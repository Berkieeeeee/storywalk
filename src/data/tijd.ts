/** 83 wordt '1:23'. */
export function clock(seconds: number) {
  const value = Math.max(0, Math.round(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
}

/** 83 wordt '1 min 23', 45 wordt '45 sec'. */
export function listenTime(seconds: number) {
  const value = Math.max(0, Math.round(seconds));
  if (value < 60) return `${value} sec`;
  const remainder = value % 60;
  return remainder ? `${Math.floor(value / 60)} min ${remainder}` : `${value / 60} min`;
}
