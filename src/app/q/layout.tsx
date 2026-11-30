/** QR landing pages share the signed-in page frame (see globals.css .page-frame). */
export default function QrLayout({ children }: LayoutProps<"/q">) {
  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <div className="page-frame">{children}</div>
    </div>
  );
}
