/**
 * The Calitra mark: a stamped seal whose C closes into a check mark.
 * `stamp` plays the "booking confirmed" animation once, when the mark mounts:
 * the seal presses down, a faint ring of ink spreads, then the C and the check
 * draw in. With reduced motion the finished seal shows at once.
 *
 * Small sizes (< 28 px) drop the thin inner ring, which would only blur.
 */
export function CalitraSeal({
  size = 32,
  stamp = false,
  title,
  className,
}: {
  size?: number;
  stamp?: boolean;
  /** Accessible name; leave out when the word "Calitra" is next to the mark. */
  title?: string;
  className?: string;
}) {
  const small = size < 28;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={["seal", stamp ? "seal-stamp" : "", className ?? ""].join(" ").trim()}
      style={{ flex: "none", overflow: "visible" }}
    >
      {stamp && <rect className="seal-ink" x="6" y="6" width="52" height="52" rx="16" />}
      <g className="seal-body">
        <rect x="6" y="6" width="52" height="52" rx="16" stroke="var(--seal-ink, var(--color-accent))" strokeWidth={small ? 6 : 4.5} />
        {!small && (
          <rect x="12.5" y="12.5" width="39" height="39" rx="10" stroke="var(--seal-ink, var(--color-accent))" strokeWidth="1.8" opacity=".5" />
        )}
        <path className="seal-c" pathLength={1} d="M42.5 23.5A13 13 0 1 0 43 40"
          stroke="var(--seal-ink, var(--color-accent))" strokeWidth={small ? 6.5 : 5.5} strokeLinecap="round" />
        <path className="seal-check" pathLength={1} d="M27 32.5l4.5 4.5 9-10"
          stroke="var(--seal-check, var(--color-accent-2))" strokeWidth={small ? 6 : 5} strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
