type IconProps = { size?: number };

export function IconPlay({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path d="M5 3.5v9l8-4.5-8-4.5Z" fill="currentColor" />
    </svg>
  );
}
export function IconPause({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path d="M4.5 3h2.2v10H4.5zM9.3 3H11.5v10H9.3z" fill="currentColor" />
    </svg>
  );
}
export function IconImage({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" fill="none" stroke="currentColor" />
      <circle cx="5.5" cy="6" r="1" fill="currentColor" />
      <path d="M2 11.5 6 8l2.2 2 2-1.6L14 12" fill="none" stroke="currentColor" />
    </svg>
  );
}
export function IconCheck({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path d="M3 8.2 6.2 11.5 13 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
export function IconExternal({ size = 12 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path d="M6 4H4.5A1.5 1.5 0 0 0 3 5.5v6A1.5 1.5 0 0 0 4.5 13h6a1.5 1.5 0 0 0 1.5-1.5V10" fill="none" stroke="currentColor" />
      <path d="M8 3h5v5M13 3 7 9" fill="none" stroke="currentColor" />
    </svg>
  );
}
export function IconKey({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <circle cx="6" cy="8" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 8h6M12 8v2.2M14 8v1.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}
export function IconLink({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path d="M6.5 9.5 9.5 6.5M7 5.2 8.2 4a2.2 2.2 0 0 1 3.1 3.1L10.1 8.4M8.9 10.8 7.7 12a2.2 2.2 0 0 1-3.1-3.1L5.8 7.6" fill="none" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}
export function IconQr({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path d="M2 2h4v4H2zM10 2h4v4h-4zM2 10h4v4H2zM10 10h1.5V12H10zM12.5 10H14v1.5h-1.5zM11 13h3v1h-3z" fill="currentColor" />
    </svg>
  );
}
export function IconCopy({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <rect x="5" y="5" width="8" height="8" rx="1.2" fill="none" stroke="currentColor" />
      <path d="M4 11H3.2A1.2 1.2 0 0 1 2 9.8V3.2A1.2 1.2 0 0 1 3.2 2h6.6A1.2 1.2 0 0 1 11 3.2V4" fill="none" stroke="currentColor" />
    </svg>
  );
}
export function IconDownload({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path d="M8 2v8M5 7.5 8 10.5 11 7.5M3 13h10" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}
export function IconUpload({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path d="M8 12V4M5 6.5 8 3.5 11 6.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M3 13h10" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}
