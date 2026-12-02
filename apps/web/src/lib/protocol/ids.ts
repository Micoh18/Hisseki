/**
 * Alias públicos. El id canónico on-chain lo arma `@hisseki/sdk`
 * (`canonicalWorkId(dirección G…, slug)`) en el servidor.
 * Este módulo no importa el SDK: lo usan componentes de cliente.
 */

export const DEMO_ARTIST_HANDLE = "tucara";
export const DEMO_SLUG = "obra-demo-01";
/** Enlace corto histórico. Redirige y verifica la misma obra demo. */
export const DEMO_WORK_ALIAS = "work_demo_01";
/** URL amigable. No es el id on-chain. */
export const DEMO_WORK_ID = `${DEMO_ARTIST_HANDLE}/${DEMO_SLUG}`;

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

export function isStellarAddress(value: string): boolean {
  return /^G[A-Z2-7]{55}$/.test(value);
}

export function isDemoPublicId(workId: string): boolean {
  const clean = workId.trim().replace(/^@/, "");
  return clean === DEMO_WORK_ALIAS || clean === DEMO_WORK_ID;
}
