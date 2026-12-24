"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/i18n/provider";

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
}

export function BottomSheet({
  open,
  onClose,
  title,
  children,
  className = "",
}: BottomSheetProps) {
  const { t: tr } = useI18n();
  const [snap, setSnap] = useState<"50" | "100">("50");
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragStartY = useRef<number | null>(null);
  const dragCurrentY = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const sheet = sheetRef.current;

    if (sheet) {
      const focusables = sheet.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length > 0) {
        focusables[0]?.focus();
      } else {
        sheet.focus();
      }

      const trapFocus = (e: KeyboardEvent) => {
        if (e.key !== "Tab") return;
        const focusableElements = sheet.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        );
        if (focusableElements.length === 0) return;
        const first = focusableElements[0];
        const last = focusableElements[focusableElements.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first) {
            last?.focus();
            e.preventDefault();
          }
        } else {
          if (document.activeElement === last) {
            first?.focus();
            e.preventDefault();
          }
        }
      };

      sheet.addEventListener("keydown", trapFocus);
      return () => {
        window.removeEventListener("keydown", handleKeyDown);
        sheet.removeEventListener("keydown", trapFocus);
        previouslyFocused?.focus();
      };
    }

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleTouchStart = (e: React.TouchEvent | React.MouseEvent) => {
    const clientY = "touches" in e ? e.touches[0]?.clientY : e.clientY;
    if (clientY !== undefined) {
      dragStartY.current = clientY;
      dragCurrentY.current = clientY;
    }
  };

  const handleTouchMove = (e: React.TouchEvent | React.MouseEvent) => {
    const clientY = "touches" in e ? e.touches[0]?.clientY : e.clientY;
    if (clientY !== undefined) {
      dragCurrentY.current = clientY;
    }
  };

  const handleTouchEnd = () => {
    if (dragStartY.current === null || dragCurrentY.current === null) return;
    const diff = dragCurrentY.current - dragStartY.current;
    if (diff > 100) {
      if (snap === "100") {
        setSnap("50");
      } else {
        onClose();
      }
    } else if (diff < -100) {
      if (snap === "50") {
        setSnap("100");
      }
    }
    dragStartY.current = null;
    dragCurrentY.current = null;
  };

  const heightClass = snap === "100" ? "h-[90vh]" : "h-[50vh]";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:hidden" role="dialog" aria-modal="true" aria-label={title}>
      <div
        ref={sheetRef}
        tabIndex={-1}
        className={`w-full max-w-lg rounded-t-2xl border border-edge bg-panel shadow-2xl transition-all duration-300 flex flex-col ${heightClass} ${className}`}
      >
        <div
          role="button"
          tabIndex={0}
          className="flex h-8 w-full cursor-grab items-center justify-center touch-none select-none"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onMouseDown={handleTouchStart}
          onMouseMove={handleTouchMove}
          onMouseUp={handleTouchEnd}
          aria-label={"Draggable handle"}
        >
          <div className="h-1.5 w-12 rounded-full bg-muted/40" />
        </div>
        <div className="flex items-center justify-between border-b border-edge px-4 pb-3 pt-1">
          <h2 className="text-base font-semibold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost text-xs px-2 py-1"
            aria-label={tr("Close")}
          >
            {tr("Close")}
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          {children}
        </div>
      </div>
    </div>
  );
}
