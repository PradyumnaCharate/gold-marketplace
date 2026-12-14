"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, X } from "lucide-react";
import { bff } from "@/lib/client";
import { authHeaders } from "@/lib/auth-storage";
import { useAuth } from "@/lib/auth-store";
import { useFlags } from "@/lib/flags";
import { useStore } from "@/lib/store";
import type { BodyPart, SavedPreview, TryOnJobView, TryOnQuota } from "@/lib/types";
import { preparePhoto, type Prepared } from "@/lib/tryon/image";
import { createError, FAIL_REASONS, PART_LABEL, TIPS } from "@/lib/tryon/messages";
import { getTryonPrefs, removeTryonToken, saveTryonPrefs, saveTryonSession, saveTryonToken, tryonHeaders } from "@/lib/tryon/storage";
import { LoginLink } from "../auth/LoginLink";
import { CastButton } from "../cast/CastButton";

export interface TryOnProduct {
  id: string;
  slug: string;
  title: string;
  imageUrl: string | null;
  bodyPart: BodyPart;
}

type Phase = "form" | "checking" | "sending" | "waiting" | "done" | "quick";
export const RESUME_KEY = "gf_tryon_resume";

const POLL_MS = 1500;
const MAX_WAIT_MS = 120_000;

const remember = (v: { jobId: string; slug: string } | null) => {
  try {
    if (v) sessionStorage.setItem(RESUME_KEY, JSON.stringify(v));
    else sessionStorage.removeItem(RESUME_KEY);
  } catch {
    /* storage blocked: the shopper simply starts again after logging in */
  }
};
export const readResume = (): { jobId: string; slug: string } | null => {
  try {
    const j = JSON.parse(sessionStorage.getItem(RESUME_KEY) || "null");
    return j && typeof j.jobId === "string" && typeof j.slug === "string" ? j : null;
  } catch {
    return null;
  }
};

/**
 * Try it on: photo (camera or upload) -> checks in the browser -> AI preview (poll) -> before/after. When the AI preview cannot be used
 * (limit reached, busy, failed) the shopper can fall back to the quick preview that is drawn on their device and uploads nothing.
 */
export function TryOnDialog({ product, open, onClose, resumeJobId }: { product: TryOnProduct; open: boolean; onClose: () => void; resumeJobId?: string | null }) {
  const ref = useRef<HTMLDialogElement>(null);
  const flags = useFlags();
  const toast = useStore((s) => s.showToast);
  const customer = useAuth((s) => s.customer);
  const [phase, setPhase] = useState<Phase>("form");
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [keep, setKeep] = useState(false);
  const [prefsSaved, setPrefsSaved] = useState(false);
  const [editingPrefs, setEditingPrefs] = useState(false);
  const [msg, setMsg] = useState<{ text: string; quick: boolean } | null>(null);
  const [quota, setQuota] = useState<TryOnQuota | null>(null);
  const [job, setJob] = useState<{ id: string; resultUrl: string | null } | null>(null);
  const [quickUrl, setQuickUrl] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedPreview | null>(null);
  const [saveConsent, setSaveConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [split, setSplit] = useState(50);
  const run = useRef(0); // bumped to cancel a polling loop
  const quickLandmarks = useRef<import("@/lib/tryon/geometry").Pt[] | null>(null);
  const part = product.bodyPart;

  const stopPolling = useCallback(() => {
    run.current += 1;
  }, []);

  // open / close the native dialog
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // free object urls
  useEffect(() => () => void (photoUrl && URL.revokeObjectURL(photoUrl)), [photoUrl]);
  useEffect(() => () => void (quickUrl && URL.revokeObjectURL(quickUrl)), [quickUrl]);
  useEffect(() => stopPolling, [stopPolling]);

  // remaining tries + remembered consent preferences
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const savedPrefs = getTryonPrefs();
    if (savedPrefs?.consent) {
      setConsent(true);
      setKeep(savedPrefs.keep);
      setPrefsSaved(true);
      setEditingPrefs(false);
    }
    void bff<TryOnQuota & { sessionId?: string }>("/api/tryon/quota", { headers: tryonHeaders() }).then((r) => {
      if (!alive || !r.ok) return;
      saveTryonSession(r.data.sessionId);
      setQuota(r.data);
    });
    void import("@/lib/tryon/vision").then((v) => v.warmUp(part)); // the model downloads while the shopper picks a photo
    return () => {
      alive = false;
    };
  }, [open, part, customer]);

  const poll = useCallback(
    async (id: string) => {
      const token = ++run.current;
      const t0 = Date.now();
      while (run.current === token) {
        const r = await bff<TryOnJobView>(`/api/tryon/${id}`, { headers: tryonHeaders(id) });
        if (run.current !== token) return;
        if (!r.ok) {
          setMsg({ text: r.error.code === "NOT_FOUND" ? "This preview is no longer available. Please create a new one." : createError(r.error.code).text, quick: true });
          setPhase("form");
          return;
        }
        if (typeof r.data.remaining === "number") setQuota((q) => (q ? { ...q, remaining: r.data.remaining as number } : q));
        if (r.data.status === "done" && r.data.resultUrl) {
          setJob({ id, resultUrl: r.data.resultUrl });
          setPhase("done");
          remember({ jobId: id, slug: product.slug });
          return;
        }
        if (r.data.status === "failed" || r.data.status === "cancelled" || (r.data.status === "done" && !r.data.resultUrl)) {
          setMsg({ text: FAIL_REASONS[r.data.reason || ""] || "We could not create the preview. Please try again.", quick: true });
          setPhase("form");
          return;
        }
        if (Date.now() - t0 > MAX_WAIT_MS) {
          setMsg({ text: FAIL_REASONS.TIMEOUT, quick: true });
          setPhase("form");
          return;
        }
        setJob({ id, resultUrl: null });
        setPhase("waiting");
        await new Promise((res) => setTimeout(res, POLL_MS));
      }
    },
    [product.slug],
  );

  // back from the login page with a finished preview
  useEffect(() => {
    if (open && resumeJobId && phase === "form" && !job) void poll(resumeJobId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, resumeJobId]);

  const reset = () => {
    stopPolling();
    setPhase("form");
    setPrepared(null);
    setPhotoUrl(null);
    setQuickUrl(null);
    setJob(null);
    setSaved(null);
    setMsg(null);
    setSaveConsent(false);
    quickLandmarks.current = null;
    remember(null);
  };

  const close = () => {
    stopPolling();
    onClose();
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setMsg(null);
    try {
      const p = await preparePhoto(file);
      setPrepared(p);
      setPhotoUrl(URL.createObjectURL(p.blob));
    } catch (e) {
      setMsg({ text: (e as Error).message === "TOO_LARGE" ? "That photo is too large. Please choose a smaller one." : "That file is not a photo we can read. Please choose a JPEG, PNG or WebP picture.", quick: false });
    }
  };

  const check = async () => {
    if (!prepared) return null;
    setPhase("checking");
    const { checkPhoto } = await import("@/lib/tryon/vision");
    const c = await checkPhoto(part, prepared.canvas);
    if (!c.ok) {
      setMsg({ text: c.message, quick: false });
      setPhase("form");
      return null;
    }
    quickLandmarks.current = c.landmarks;
    return c;
  };

  const createAi = async () => {
    if (!prepared || !photoUrl) return;
    if (!consent) return setMsg({ text: "Please tick the box to agree to the photo notice.", quick: false });
    setMsg(null);
    const c = await check();
    if (!c) return;
    setPhase("sending");
    saveTryonPrefs({ consent: true, keep });
    setPrefsSaved(true);
    setEditingPrefs(false);
    const fd = new FormData();
    fd.set("photo", prepared.blob, "photo.jpg");
    fd.set("productId", product.id);
    fd.set("bodyPart", part);
    fd.set("consent", "true");
    fd.set("keepPhoto", keep ? "true" : "false");
    const r = await fetch("/api/tryon", { method: "POST", body: fd, headers: { ...authHeaders(), ...tryonHeaders() }, credentials: "same-origin", cache: "no-store" })
      .then((x) => x.json())
      .catch(() => null);
    if (!r || r.error) {
      setMsg(createError(r?.error?.code || "NETWORK", r?.error?.details));
      setPhase("form");
      return;
    }
    saveTryonToken(r.data.jobId, r.data.token);
    saveTryonSession(r.data.sessionId);
    setQuota((q) => ({ remaining: r.data.remaining, limit: r.data.limit, resetsAt: r.data.resetsAt ?? q?.resetsAt ?? "" }));
    void poll(r.data.jobId);
  };

  const makeQuick = async () => {
    if (!prepared || !product.imageUrl) return;
    setMsg(null);
    const c = quickLandmarks.current ? { ok: true as const, landmarks: quickLandmarks.current } : await check();
    if (!c || !c.landmarks) {
      if (c) setMsg({ text: "The quick preview needs the photo check, which could not start on this device. Please try the AI preview instead.", quick: false });
      return;
    }
    setBusy(true);
    try {
      const { quickPreview } = await import("@/lib/tryon/overlay");
      const out = await quickPreview(prepared.canvas, c.landmarks, part, { imageUrl: product.imageUrl, title: product.title, slug: product.slug });
      const blob = await new Promise<Blob | null>((res) => out.toBlob(res, "image/jpeg", 0.9));
      if (!blob) throw new Error("blob");
      setQuickUrl(URL.createObjectURL(blob));
      setPhase("quick");
    } catch {
      setMsg({ text: "We could not draw the quick preview. Please try another photo.", quick: false });
      setPhase("form");
    }
    setBusy(false);
  };

  const cancel = async () => {
    const id = job?.id;
    stopPolling();
    setPhase("form");
    if (id) {
      await bff(`/api/tryon/${id}`, { method: "DELETE", headers: tryonHeaders(id) });
      removeTryonToken(id);
    }
    setJob(null);
  };

  const remove = async () => {
    const id = job?.id;
    if (!id) return;
    setBusy(true);
    await bff(`/api/tryon/${id}`, { method: "DELETE", headers: tryonHeaders(id) });
    removeTryonToken(id);
    setBusy(false);
    reset();
    toast("Preview deleted.");
  };

  const save = async () => {
    if (!job) return;
    if (!customer) return;
    if (!saveConsent) return setMsg({ text: "Please tick the box to agree to keep this preview in your account.", quick: false });
    setBusy(true);
    const r = await bff<SavedPreview>(`/api/tryon/${job.id}/save`, { method: "POST", body: { saveConsent: true }, headers: tryonHeaders(job.id) });
    setBusy(false);
    if (!r.ok) {
      setMsg({ text: r.error.code === "SAVED_LIMIT" ? r.error.message : "We could not save the preview. Please try again.", quick: false });
      return;
    }
    setMsg(null);
    setSaved(r.data);
    toast("Saved to My previews.");
  };

  const waiting = phase === "waiting" || phase === "sending" || phase === "checking";
  const ratio = prepared ? `${prepared.width} / ${prepared.height}` : "4 / 5";
  const aiLeft = quota ? (quota.remaining === 1 ? "1 AI preview left today" : `${quota.remaining} AI previews left today`) : "";

  return (
    <dialog ref={ref} className="tryon" aria-labelledby="tryon-h" onClose={() => open && close()} onCancel={stopPolling}>
      <div className="tryon-in">
        <div className="tryon-head">
          <h2 id="tryon-h">Try on: {product.title}</h2>
          <button type="button" className="icon" aria-label="Close" onClick={close}>
            <X aria-hidden="true" />
          </button>
        </div>

        <div className="tryon-grid">
          <div className="tryon-stage">
            {phase === "done" && job?.resultUrl ? (
              <div className="cmp" style={{ aspectRatio: ratio }}>
                {photoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photoUrl} alt="Your photo" className="cmp-b" />
                )}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={job.resultUrl} alt={`AI preview of ${product.title} on your ${PART_LABEL[part]}`} className="cmp-a" style={photoUrl ? { clipPath: `inset(0 0 0 ${split}%)` } : undefined} />
                <span className="ailabel">AI preview</span>
                {photoUrl && <span className="cmp-line" style={{ left: `${split}%` }} aria-hidden="true" />}
                {photoUrl && <input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))} aria-label="Compare your photo with the AI preview" className="cmp-range" />}
              </div>
            ) : phase === "quick" && quickUrl ? (
              <div className="cmp" style={{ aspectRatio: ratio }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={quickUrl} alt={`Quick preview of ${product.title} on your ${PART_LABEL[part]}`} className="cmp-a" />
              </div>
            ) : photoUrl ? (
              <div className="cmp" style={{ aspectRatio: ratio }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoUrl} alt="Your photo" className="cmp-a" />
                {waiting && <div className="cmp-wait" aria-hidden="true"><span className="spin" /></div>}
              </div>
            ) : (
              <div className="cmp empty" style={{ aspectRatio: "4 / 5" }}>
                <p>Your photo appears here</p>
              </div>
            )}
          </div>

          <div className="tryon-side">
            <div role="status" aria-live="polite" className="tryon-status">
              {phase === "checking" && "Checking your photo…"}
              {phase === "sending" && "Sending your photo…"}
              {phase === "waiting" && (job ? "Creating your preview. This usually takes a few seconds…" : "Creating your preview…")}
            </div>

            {msg && (
              <p className="alert" role="alert">
                {msg.text}
              </p>
            )}

            {(phase === "form" || waiting) && (
              <>
                <p className="mut">
                  We will place it on your <b>{PART_LABEL[part]}</b>.
                </p>
                <ul className="tips">
                  {TIPS[part].map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
                <div className="btns">
                  <label className="btn alt filebtn">
                    <Camera size={16} aria-hidden="true" /> Take a photo
                    <input type="file" accept="image/*" capture="user" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} disabled={waiting} />
                  </label>
                  <label className="btn alt filebtn">
                    <ImagePlus size={16} aria-hidden="true" /> Upload a photo
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} disabled={waiting} />
                  </label>
                </div>
                {prefsSaved && !editingPrefs ? (
                  <p className="mut small">
                    Photo consent saved{keep ? " (photo kept for 24 hours)" : ""}.{" "}
                    <button type="button" className="lnk" onClick={() => setEditingPrefs(true)} disabled={waiting}>
                      Change
                    </button>
                  </p>
                ) : (
                  <>
                    <label className="chk">
                      <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} disabled={waiting} />
                      <span>I agree that my photo is used only to create this preview and is deleted within 24 hours.</span>
                    </label>
                    <label className="chk">
                      <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} disabled={waiting} />
                      <span>Keep my photo for 24 hours so I can try more pieces.</span>
                    </label>
                  </>
                )}
                {aiLeft && <p className="mut">{aiLeft}</p>}
                <div className="btns">
                  <button type="button" className="btn gold" onClick={createAi} disabled={!prepared || waiting || (quota?.remaining === 0)}>
                    Create AI preview
                  </button>
                  {waiting && (
                    <button type="button" className="btn alt" onClick={cancel}>
                      Cancel
                    </button>
                  )}
                </div>
                {(msg?.quick || quota?.remaining === 0) && product.imageUrl && (
                  <div>
                    <button type="button" className="btn alt" onClick={makeQuick} disabled={!prepared || busy}>
                      Try the quick preview instead
                    </button>
                    <p className="mut small">Drawn on your device. Nothing is uploaded.</p>
                  </div>
                )}
                {!msg?.quick && product.imageUrl && prepared && !waiting && (
                  <button type="button" className="lnk" onClick={makeQuick} disabled={busy}>
                    Or use the free quick preview on this device
                  </button>
                )}
                <p className="mut small">Your photo is used only for this preview. Size and shade may differ from the real piece.</p>
              </>
            )}

            {phase === "done" && job && (
              <>
                <p className="mut">Size and shade may differ from the real piece.</p>
                {saved ? (
                  <p className="ok" role="status">
                    Saved. <Link href="/account/previews">See My previews</Link>
                  </p>
                ) : customer ? (
                  <>
                    <label className="chk">
                      <input type="checkbox" checked={saveConsent} onChange={(e) => setSaveConsent(e.target.checked)} />
                      <span>Keep this preview in my account until I delete it.</span>
                    </label>
                    <button type="button" className="btn" onClick={save} disabled={busy}>
                      Save to my account
                    </button>
                  </>
                ) : flags.accounts ? (
                  <LoginLink className="btn" next={`/p/${product.slug}`} onOpen={() => remember({ jobId: job.id, slug: product.slug })}>
                    Log in to save this preview
                  </LoginLink>
                ) : null}
                <div className="btns">
                  {job.resultUrl && (
                    <a className="btn alt" href={job.resultUrl} download={`${product.slug}-preview.jpg`}>
                      Download
                    </a>
                  )}
                  <button type="button" className="btn alt" onClick={reset}>
                    Try another photo
                  </button>
                  <button type="button" className="btn alt" onClick={remove} disabled={busy}>
                    Delete
                  </button>
                </div>
                {flags.cast && saved && <CastButton source={{ type: "preview", savedId: saved.id }} shots={saved.imageUrl ? [{ url: saved.imageUrl, alt: `Preview of ${product.title}` }] : []} />}
              </>
            )}

            {phase === "quick" && (
              <>
                <p className="mut">This quick preview was drawn on your device from the product photo. It is a rough guide only. Nothing was uploaded.</p>
                <div className="btns">
                  {quickUrl && (
                    <a className="btn alt" href={quickUrl} download={`${product.slug}-quick-preview.jpg`}>
                      Download
                    </a>
                  )}
                  <button type="button" className="btn alt" onClick={() => { setQuickUrl(null); setPhase("form"); }}>
                    Back
                  </button>
                  <button type="button" className="btn alt" onClick={reset}>
                    Try another photo
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
