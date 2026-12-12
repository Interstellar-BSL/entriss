"use client";

import { useEffect, useRef } from "react";

type WedgeCaptureFieldProps = {
  enabled: boolean;
  /** Called only for paste of a complete/near-complete payload — never mid-scan fragments. */
  onBulkInput?: (text: string) => void;
  label?: string;
};

/**
 * Dedicated focus target for USB keyboard-wedge scanners.
 *
 * Characters are handled by the window keydown wedge adapter (with preventDefault
 * on this field) so React onChange must NOT flush at length 10 — that truncated
 * CECON scans of long entriss.v1 tokens to the first fragment.
 */
export function WedgeCaptureField({
  enabled,
  onBulkInput,
  label = "QR scanner capture",
}: WedgeCaptureFieldProps) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const focusCapture = () => {
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.tagName === "SELECT" ||
          active.isContentEditable)
      ) {
        // Do not steal focus from Find My Visit or other forms.
        if (active.getAttribute("data-qr-wedge") !== "capture") {
          return;
        }
      }
      ref.current?.focus({ preventScroll: true });
    };

    focusCapture();
    const interval = window.setInterval(focusCapture, 1200);
    window.addEventListener("focus", focusCapture);
    window.addEventListener("click", focusCapture);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", focusCapture);
      window.removeEventListener("click", focusCapture);
    };
  }, [enabled]);

  if (!enabled) {
    return null;
  }

  return (
    <label className="sr-only">
      {label}
      <input
        ref={ref}
        type="text"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        inputMode="none"
        data-qr-wedge="capture"
        aria-label={label}
        className="sr-only"
        // Do not flush onChange by length — keydown adapter owns the buffer.
        onChange={(event) => {
          // Clear any residual value so the field stays empty for focus only.
          if (event.target.value.length > 0) {
            event.target.value = "";
          }
        }}
        onPaste={(event) => {
          const text = event.clipboardData.getData("text");
          event.preventDefault();
          if (text.trim().length > 0) {
            onBulkInput?.(text);
          }
        }}
      />
    </label>
  );
}
