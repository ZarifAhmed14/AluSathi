import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

function CameraPreview({ bn, onCapture, close }: { bn: boolean; onCapture: (file: File) => void; close: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const active = useRef(false);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    active.current = true;
    let disposed = false;
    let stream: MediaStream | undefined;
    const hidden = () => { if (document.hidden) close(); };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", close);
    window.addEventListener("hashchange", close);
    window.addEventListener("popstate", close);
    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setError(bn ? "ক্যামেরা খুলতে HTTPS সংযোগ ও ক্যামেরা সমর্থিত ব্রাউজার ব্যবহার করুন। চাইলে গ্যালারি থেকে ছবি দিতে পারেন।" : "Use HTTPS and a browser that supports camera access. You can also choose a photo from your gallery.");
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false,
        });
        if (disposed) { stream.getTracks().forEach(track => track.stop()); return; }
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play();
          if (!disposed) setReady(video.current.videoWidth > 0);
        }
      } catch (failure) {
        stream?.getTracks().forEach(track => track.stop());
        if (disposed) return;
        const denied = failure instanceof DOMException && ["NotAllowedError", "SecurityError"].includes(failure.name);
        setError(denied
          ? (bn ? "ব্রাউজারের সাইট সেটিংসে ক্যামেরার অনুমতি দিন, তারপর আবার চেষ্টা করুন।" : "Allow camera access in your browser's site settings, then try again.")
          : (bn ? "ক্যামেরা খোলা যায়নি। অন্য অ্যাপে ক্যামেরা চালু থাকলে বন্ধ করে আবার চেষ্টা করুন।" : "The camera could not open. Close other apps using it and try again."));
      }
    }
    void start();
    return () => {
      active.current = false;
      disposed = true;
      stream?.getTracks().forEach(track => track.stop());
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", close);
      window.removeEventListener("hashchange", close);
      window.removeEventListener("popstate", close);
    };
  }, [bn, close]);

  async function capture() {
    const source = video.current;
    if (!source?.videoWidth || !ready || saving) return;
    const capturedStream = source.srcObject;
    setSaving(true);
    try {
      const scale = Math.min(1, 2048 / Math.max(source.videoWidth, source.videoHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(source.videoWidth * scale);
      canvas.height = Math.round(source.videoHeight * scale);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("canvas_unavailable");
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", .92));
      if (!active.current || video.current?.srcObject !== capturedStream) return;
      if (!blob) throw new Error("capture_failed");
      onCapture(new File([blob], `potato-photo-${Date.now()}.jpg`, { type: "image/jpeg" }));
      close();
    } catch {
      if (active.current) setError(bn ? "ছবিটি তোলা যায়নি। আবার চেষ্টা করুন।" : "The photo could not be captured. Please try again.");
    } finally {
      if (active.current) setSaving(false);
    }
  }

  return <>
    <div className="live-camera-preview">
      <video ref={video} autoPlay muted playsInline aria-label={bn ? "সরাসরি ক্যামেরা" : "Live camera preview"} onLoadedData={() => setReady(Boolean(video.current?.videoWidth))} />
    </div>
    {error ? <p role="alert">{error}</p> : !ready && <p role="status">{bn ? "ক্যামেরা খুলছে…" : "Opening camera…"}</p>}
    <div className="live-camera-actions">
      <button className="main-button" type="button" disabled={!ready || saving} onClick={() => void capture()}>{saving ? <Loader2 className="animate-spin" size={18} /> : <Camera size={18} />}{bn ? "ছবি তুলুন" : "Capture photo"}</button>
      <DialogClose asChild><button className="secondary-main" type="button">{bn ? "বন্ধ করুন" : "Close"}</button></DialogClose>
    </div>
  </>;
}

export default function PhotoCameraButton({ onCapture, disabled = false }: { onCapture: (file: File) => void; disabled?: boolean }) {
  const { language } = useLanguage();
  const bn = language === "bn";
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return <Dialog open={open} onOpenChange={setOpen}>
    <button className="secondary-main" type="button" disabled={disabled} onClick={() => setOpen(true)}><Camera size={18} />{bn ? "ছবি তুলুন" : "Take photo"}</button>
    <DialogContent hideCloseButton className="live-camera-dialog">
      <DialogTitle>{bn ? "ক্যামেরায় ছবি তুলুন" : "Take a photo"}</DialogTitle>
      <DialogDescription>{bn ? "আলু বা পাতাটি ফ্রেমের মাঝখানে রাখুন। ছবি পরিষ্কার হলে নিচের বোতাম চাপুন।" : "Centre the potato or leaf. Press capture when the image is clear."}</DialogDescription>
      {open && <CameraPreview bn={bn} onCapture={onCapture} close={close} />}
    </DialogContent>
  </Dialog>;
}
