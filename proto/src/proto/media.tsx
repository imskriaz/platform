"use client";

import React, { useRef, useState } from "react";
import { Download } from "lucide-react";
import { useApp } from "./store";
import { Btn, Modal, UploadDropzone, cx, readImageFile } from "./ui";

/* ---------------- shared photo lightbox (layered stage) ---------------- */

export function PhotoLightbox({ open, onClose, url, caption, meta }: {
  open: boolean; onClose: () => void; url: string; caption?: string; meta?: string;
}) {
  const { toast } = useApp();
  return (
    <Modal open={open} onClose={onClose} size="lg" title={caption ?? "Shared photo"}
      description={meta}>
      <div className="flex flex-col items-center gap-3">
        <div className="w-full overflow-hidden rounded-[var(--st-radius-ctl)] border" style={{ borderColor: "var(--st-border)" }}>
          <img src={url} alt={caption ?? "Shared photo"} className="mx-auto max-h-[62vh] w-full object-contain" style={{ background: "var(--st-surface-2)" }} />
        </div>
        <div className="flex w-full items-center gap-2">
          {caption && <p className="min-w-0 flex-1 truncate text-[13px] text-[var(--st-text-2)]">{caption}</p>}
          <span className="ml-auto flex shrink-0 gap-2">
            <Btn variant="secondary" size="sm" icon={<Download size={13} aria-hidden />}
              onClick={() => { const a = document.createElement("a"); a.href = url; a.download = (caption ?? "photo").replace(/\s+/g, "-").toLowerCase(); a.click(); toast("success", "Photo saved to your downloads"); }}>
              Download
            </Btn>
            <Btn variant="quiet" size="sm" onClick={onClose}>Close</Btn>
          </span>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- shared cropper stage ---------------- */

interface AdjustState { zoom: number; rotate: number }

function AdjustStage({ url, aspect, shape, state, setState }: {
  url: string; aspect: number; shape: "circle" | "rect"; state: AdjustState; setState: (s: AdjustState) => void;
}) {
  const boxClasses = shape === "circle"
    ? "mx-auto aspect-square w-[220px] rounded-full overflow-hidden"
    : "mx-auto w-full max-w-[420px] overflow-hidden rounded-[var(--st-radius-ctl)]";
  return (
    <div>
      <div className={cx("relative border", boxClasses)} style={{ borderColor: "var(--st-border)", background: "var(--st-surface-2)", aspectRatio: aspect }}>
          <img src={url} alt="Upload preview" className="h-full w-full object-cover"
          style={{ transform: `scale(${state.zoom}) rotate(${state.rotate}deg)`, transformOrigin: "center" }} />
      </div>
      <div className="mt-4 flex items-center gap-3">
        <span className="w-14 shrink-0 text-[12px] font-semibold" style={{ color: "var(--st-muted)" }}>Zoom</span>
        <input type="range" min={1} max={2.5} step={0.05} value={state.zoom}
          aria-label="Zoom"
          onChange={(e) => setState({ ...state, zoom: Number(e.target.value) })}
          className="h-1.5 w-full cursor-pointer appearance-none rounded-full"
          style={{ background: "var(--st-surface-2)", accentColor: "var(--st-accent)" }} />
      </div>
      <div className="mt-3 flex items-center justify-center gap-2">
        <Btn variant="quiet" size="sm" onClick={() => setState({ ...state, rotate: state.rotate - 90 })}>Rotate left</Btn>
        <Btn variant="quiet" size="sm" onClick={() => setState({ ...state, rotate: 0, zoom: 1 })}>Reset</Btn>
        <Btn variant="quiet" size="sm" onClick={() => setState({ ...state, rotate: state.rotate + 90 })}>Rotate right</Btn>
      </div>
    </div>
  );
}

/* ---------------- Avatar / cover upload modal ---------------- */

export function PhotoUploadModal({ open, onClose, kind }: { open: boolean; onClose: () => void; kind: "avatar" | "cover" }) {
  const { currentMember, patchMember, toast, awardPoints } = useApp();
  const [url, setUrl] = useState<string | null>(null);
  const [adj, setAdj] = useState<AdjustState>({ zoom: 1, rotate: 0 });
  const [saving, setSaving] = useState(false);

  const close = () => { setUrl(null); setAdj({ zoom: 1, rotate: 0 }); onClose(); };

  const onFile = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) { toast("danger", "That image is over 5 MB — try a smaller one"); return; }
    const dataUrl = await readImageFile(file);
    setUrl(dataUrl);
    setAdj({ zoom: 1, rotate: 0 });
  };

  const save = () => {
    if (!url || !currentMember) return;
    setSaving(true);
    const wasEmpty = kind === "avatar" ? !currentMember.avatarUrl : !currentMember.coverUrl;
    /* apply transform onto a canvas so the crop sticks */
    const img = new window.Image();
    img.onload = () => {
      const size = kind === "avatar" ? 320 : 1200;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = kind === "avatar" ? size : Math.round(size * 0.4);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#e7e9ee";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const scale = Math.max(canvas.width / img.width, canvas.height / img.height) * adj.zoom;
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((adj.rotate * Math.PI) / 180);
        ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
        const out = canvas.toDataURL("image/jpeg", 0.86);
        patchMember(currentMember.id, kind === "avatar" ? { avatarUrl: out } : { coverUrl: out });
        if (wasEmpty) awardPoints("profile.photo", 25, "Profile photo added");
        else toast("success", kind === "avatar" ? "Profile photo updated" : "Cover photo updated");
      }
      setSaving(false);
      close();
    };
    img.onerror = () => { setSaving(false); toast("danger", "Could not process that image"); };
    img.src = url;
  };

  return (
    <Modal open={open} onClose={close} size="sm"
      title={kind === "avatar" ? "Update profile photo" : "Update cover photo"}
      description={url ? "Adjust the framing, then apply — members will see the new photo everywhere." : "Choose a photo — you can zoom and rotate before applying."}>
      {!url ? (
        <UploadDropzone onFile={(f) => void onFile(f)} hint={kind === "avatar" ? "Square photos look best — we crop to a circle" : "Wide images (1600×640) look best"} />
      ) : (
        <>
          <AdjustStage url={url} aspect={kind === "avatar" ? 1 : 2.5} shape={kind === "avatar" ? "circle" : "rect"} state={adj} setState={setAdj} />
          <div className="mt-4 flex justify-between">
            <Btn variant="quiet" onClick={() => setUrl(null)}>Choose a different photo</Btn>
            <Btn variant="primary" loading={saving} onClick={save}>Apply & save</Btn>
          </div>
        </>
      )}
    </Modal>
  );
}

/* ---------------- small image attach button (composer / chat) ---------------- */

export function ImageAttachButton({ onImage, label, size = 15 }: { onImage: (url: string) => void; label: string; size?: number }) {
  const { toast } = useApp();
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" aria-label={label} title={label}
        className="t-anim grid h-8 w-8 place-items-center rounded-[var(--st-radius-ctl)] text-[var(--st-text-2)] hover:bg-[var(--st-surface-2)]"
        onClick={() => ref.current?.click()}>
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
        </svg>
      </button>
      <input ref={ref} type="file" accept="image/*" className="sr-only" onChange={async (e) => {
        const f = e.target.files?.[0];
        e.currentTarget.value = "";
        if (!f) return;
        if (f.size > 5 * 1024 * 1024) { toast("danger", "Image is over 5 MB"); return; }
        const url = await readImageFile(f);
        onImage(url);
      }} />
    </>
  );
}
