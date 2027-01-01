"use client";

import { useEffect, useRef } from "react";
import { CloseIcon } from "@/components/Icons";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}

export default function Modal({ open, onClose, title, children }: ModalProps) {
  const backdrop = useRef<HTMLDivElement>(null);

  function dismiss() {
    const layer = backdrop.current;
    if (!layer || layer.style.opacity === "0") return;
    // Stop the entrance animation so a quick close can override its opacity.
    layer.style.animation = "none";
    layer.style.opacity = "0";

    // Let Safari paint the list before unmounting the form and unlocking scroll.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (backdrop.current === layer) onClose();
      });
    });
  }

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handler);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={backdrop}
      className="modal-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="modal-panel glass-strong w-full sm:max-w-md max-h-[92dvh] sm:max-h-[90dvh] overflow-y-auto overflow-x-hidden overscroll-contain rounded-t-3xl sm:rounded-3xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-4 border-b border-white/70 bg-[#f8fbff]">
          <h2 className="text-lg font-semibold text-slate-900 truncate">{title}</h2>
          <button
            type="button"
            onClick={dismiss}
            className="btn btn-glass w-9 h-9 shrink-0"
            aria-label="Close"
          >
            <CloseIcon size={16} />
          </button>
        </div>
        <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  );
}
