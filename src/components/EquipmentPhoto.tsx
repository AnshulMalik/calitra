/** Instrument photo with the newsprint dot screen, or a dotted placeholder plate. */
export function EquipmentPhoto({ url, code, alt, height = 120, style }: {
  url: string | null; code: string; alt: string; height?: number | string; style?: React.CSSProperties;
}) {
  if (url) {
    return (
      <div className="halftone" style={{ height, ...style }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- remote storage URL, sized by CSS */}
        <img src={url} alt={alt} style={{ width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" />
      </div>
    );
  }
  return (
    <div
      className="photo-placeholder"
      role="img"
      aria-label={alt}
      style={{ height, display: "flex", alignItems: "flex-end", padding: "var(--space-2) var(--space-3)", ...style }}
    >
      <span aria-hidden style={{ fontSize: 12, color: "var(--color-neutral-800)" }}>{code}</span>
    </div>
  );
}
