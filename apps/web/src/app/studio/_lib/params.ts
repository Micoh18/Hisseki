/** Route params may arrive encoded or not; never throw on a stray `%`. */
export function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
