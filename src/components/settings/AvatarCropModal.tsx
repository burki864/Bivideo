import React, { useEffect, useRef, useState } from 'react';
import { Check, Loader2, X, ZoomIn, ZoomOut } from 'lucide-react';

interface AvatarCropModalProps {
  imageSrc: string | null;
  onCancel: () => void;
  onConfirm: (croppedBlob: Blob) => Promise<void>;
}

const PREVIEW_SIZE = 260;
const OUTPUT_SIZE = 512;

export function AvatarCropModal({
  imageSrc,
  onCancel,
  onConfirm,
}: AvatarCropModalProps) {
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, origX: 0, origY: 0 });

  useEffect(() => {
    if (!imageSrc) {
      setImgEl(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      setImgEl(img);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    };
    img.src = imageSrc;
  }, [imageSrc]);

  if (!imageSrc) return null;

  const baseScale = imgEl
    ? Math.max(PREVIEW_SIZE / imgEl.naturalWidth, PREVIEW_SIZE / imgEl.naturalHeight)
    : 1;
  const effectiveScale = baseScale * zoom;

  const handlePointerDown = (e: React.PointerEvent) => {
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffset({
      x: dragStartRef.current.origX + dx,
      y: dragStartRef.current.origY + dy,
    });
  };

  const handlePointerUp = () => {
    setDragging(false);
  };

  const handleExport = async () => {
    if (!imgEl || saving) return;
    setSaving(true);

    try {
      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const ratio = OUTPUT_SIZE / PREVIEW_SIZE;
      const drawWidth = imgEl.naturalWidth * effectiveScale * ratio;
      const drawHeight = imgEl.naturalHeight * effectiveScale * ratio;
      const drawX = (OUTPUT_SIZE - drawWidth) / 2 + offset.x * ratio;
      const drawY = (OUTPUT_SIZE - drawHeight) / 2 + offset.y * ratio;

      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      ctx.drawImage(imgEl, drawX, drawY, drawWidth, drawHeight);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
      );

      if (blob) {
        await onConfirm(blob);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Profil fotoğrafını kırp"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 dark:border-white/[0.08]">
          <h3 className="font-display font-semibold text-sm">Profil Fotoğrafını Kırp</h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            aria-label="Kapat"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="flex justify-center">
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              style={{ width: PREVIEW_SIZE, height: PREVIEW_SIZE }}
              className="relative rounded-full overflow-hidden bg-zinc-900 border-2 border-rose-500/70 cursor-grab active:cursor-grabbing touch-none select-none"
            >
              {imgEl && (
                <img
                  src={imageSrc}
                  alt="Kırpma önizlemesi"
                  draggable={false}
                  style={{
                    width: imgEl.naturalWidth * effectiveScale,
                    height: imgEl.naturalHeight * effectiveScale,
                    transform: `translate(${(PREVIEW_SIZE - imgEl.naturalWidth * effectiveScale) / 2 + offset.x}px, ${(PREVIEW_SIZE - imgEl.naturalHeight * effectiveScale) / 2 + offset.y}px)`,
                  }}
                  className="max-w-none pointer-events-none select-none"
                />
              )}
            </div>
          </div>

          <p className="text-[11px] text-center text-zinc-500 dark:text-zinc-400">
            Konumu ayarlamak için fotoğrafı sürükleyin
          </p>

          <div className="flex items-center gap-3">
            <ZoomOut className="w-4 h-4 text-zinc-400 shrink-0" />
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              aria-label="Yakınlaştır"
              className="flex-1 accent-rose-600"
            />
            <ZoomIn className="w-4 h-4 text-zinc-400 shrink-0" />
          </div>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onCancel}
              disabled={saving}
              className="px-4 py-2 rounded-xl text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900"
            >
              İptal
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={saving || !imgEl}
              className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>{saving ? 'Yükleniyor...' : 'Uygula ve Kaydet'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
