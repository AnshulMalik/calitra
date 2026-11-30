"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Camera, StopCircle } from "@phosphor-icons/react";

// BarcodeDetector is not in lib.dom yet (Chrome/Android, Safari 17+ behind support checks).
type DetectedBarcode = { rawValue: string };
interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>;
}
interface BarcodeDetectorCtor {
  new (opts?: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats(): Promise<string[]>;
}

function getDetectorCtor(): BarcodeDetectorCtor | null {
  const w = window as unknown as { BarcodeDetector?: BarcodeDetectorCtor };
  return w.BarcodeDetector ?? null;
}

/** Only our own QR landing pages: same origin, `/q/<token>`. Returns the path to open, or null. */
function qrTarget(raw: string): string | null {
  try {
    const u = new URL(raw.trim(), window.location.href);
    if (u.origin !== window.location.origin) return null;
    if (!/^\/q\/[A-Za-z0-9_-]+\/?$/.test(u.pathname)) return null;
    return u.pathname;
  } catch {
    return null;
  }
}

type Phase = "idle" | "scanning" | "opening";

/**
 * Optional in-browser scanner. Renders nothing unless the browser has
 * BarcodeDetector with QR support and a camera API; the instructions on the
 * page cover everyone else (the phone's camera app opens the label URL).
 */
export function ScanCamera() {
  const t = useTranslations("dash");
  const router = useRouter();
  const [supported, setSupported] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const loopRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    const Ctor = getDetectorCtor();
    if (!Ctor || !navigator.mediaDevices?.getUserMedia) return;
    let alive = true;
    Ctor.getSupportedFormats()
      .then((f) => {
        if (alive && f.includes("qr_code")) setSupported(true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  function stop() {
    window.clearTimeout(loopRef.current);
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
  }
  useEffect(() => stop, []);

  async function start() {
    const Ctor = getDetectorCtor();
    if (!Ctor) return;
    setMessage(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    } catch (e) {
      const denied = e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError");
      setMessage(denied ? t("scanDenied") : t("scanFail"));
      return;
    }
    streamRef.current = stream;
    setPhase("scanning");
    const video = videoRef.current;
    if (!video) return stop();
    video.srcObject = stream;
    try {
      await video.play();
    } catch {
      /* autoplay of a muted inline video is allowed; ignore */
    }
    const detector = new Ctor({ formats: ["qr_code"] });
    const tick = async () => {
      if (!streamRef.current) return;
      try {
        if (video.readyState >= 2) {
          const codes = await detector.detect(video);
          for (const c of codes) {
            const path = qrTarget(c.rawValue);
            if (path) {
              stop();
              setPhase("opening");
              router.push(path);
              return;
            }
          }
          if (codes.length) setMessage(t("scanWrong"));
        }
      } catch {
        /* a frame that can’t be read: try the next one */
      }
      loopRef.current = window.setTimeout(tick, 250);
    };
    tick();
  }

  if (!supported) return null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
      <div
        style={{
          display: phase === "idle" ? "none" : "block", position: "relative", width: "100%", aspectRatio: "1 / 1", maxWidth: 420,
          background: "var(--color-neutral-900)", borderRadius: "var(--radius-lg)", overflow: "hidden",
        }}
      >
        <video ref={videoRef} playsInline muted aria-label={t("scanVideo")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        <div aria-hidden style={{ position: "absolute", inset: "18%", border: "3px solid var(--color-accent-300)", borderRadius: "var(--radius-lg)" }} />
      </div>
      {phase === "scanning" && <p style={{ margin: 0, fontSize: 15, color: "var(--muted)" }}>{t("scanHint")}</p>}
      {phase === "opening" && <p style={{ margin: 0, fontSize: 15 }}>{t("scanOpening")}</p>}
      {message && (
        <p role="alert" style={{ margin: 0, fontSize: 15, color: "var(--color-accent-2-700)" }}>{message}</p>
      )}
      {phase === "idle" ? (
        <button type="button" className="btn btn-primary btn-block" style={{ minHeight: 56, fontSize: 16 }} onClick={start}>
          <Camera weight="duotone" size={22} aria-hidden />
          {t("scanOpen")}
        </button>
      ) : phase === "scanning" ? (
        <button
          type="button"
          className="btn btn-secondary btn-block"
          style={{ minHeight: 56, fontSize: 16 }}
          onClick={() => {
            stop();
            setPhase("idle");
            setMessage(null);
          }}
        >
          <StopCircle weight="duotone" size={22} aria-hidden />
          {t("scanStop")}
        </button>
      ) : null}
    </div>
  );
}
