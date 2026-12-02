import { ProtocolError } from "./errors";

/** Tope del slug local. El id guardado es `artist/slug`. */
export const MAX_SLUG_BYTES = 64;
export const MAX_CANONICAL_WORK_ID_BYTES = 128;

export const DEMO_ARTIST_HANDLE = "tucara";
export const DEMO_SLUG = "obra-demo-01";
/** Enlace viejo de la demo. Sigue resolviendo a la obra canónica. */
export const DEMO_WORK_ALIAS = "work_demo_01";

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function assertSlug(slug: string): void {
  if (slug.includes("/")) {
    throw new ProtocolError("BAD_WORK_ID", "El nombre de la obra no puede llevar una barra.");
  }
  const size = utf8ByteLength(slug);
  if (size === 0 || size > MAX_SLUG_BYTES) {
    throw new ProtocolError("BAD_WORK_ID", "El nombre de la obra tiene que caber en 64 bytes.");
  }
}

/**
 * Id canónico anti-squatting: `artist/slug`.
 * Dos artistas pueden usar el mismo slug; ninguno ocupa el id del otro.
 * `verify` y el resto de métodos reciben este string.
 */
export function canonicalWorkId(artist: string, slug: string): string {
  if (!artist || artist.includes("/")) {
    throw new ProtocolError("BAD_WORK_ID", "El artista no puede llevar una barra.");
  }
  assertSlug(slug);
  const canonical = `${artist}/${slug}`;
  if (utf8ByteLength(canonical) > MAX_CANONICAL_WORK_ID_BYTES) {
    throw new ProtocolError("BAD_WORK_ID", "El identificador de la obra es demasiado largo.");
  }
  return canonical;
}

export const DEMO_WORK_ID = canonicalWorkId(DEMO_ARTIST_HANDLE, DEMO_SLUG);

export function resolveWorkId(workId: string): string {
  if (workId === DEMO_WORK_ALIAS) return DEMO_WORK_ID;
  return workId;
}

export function isDemoWork(workId: string): boolean {
  return workId === DEMO_WORK_ID || workId === DEMO_WORK_ALIAS;
}

/** Slug legible a partir de un título. Vacío si no alcanza. */
export function suggestSlug(title?: string | null): string {
  const base = (title ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base.length >= 2 ? base : "";
}
