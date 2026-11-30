import "server-only";

/** Public URL a QR code points to. Uses the random qr_token, not the id, so renaming never breaks labels. */
export function qrUrl(token: string, origin: string): string {
  return new URL(`/q/${token}`, process.env.APP_URL ?? origin).toString();
}
