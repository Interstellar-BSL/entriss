"use client";

import { useEffect, useRef } from "react";

import {
  createWedgeBufferState,
  reduceWedgeKey,
  type WedgeBufferState,
} from "@/lib/kiosk/qr-wedge";

/**
 * Captures USB keyboard-wedge QR scanner input while the kiosk scan screen is active.
 * Does not interfere with typed form fields.
 */
export function useQrWedgeScanner(
  enabled: boolean,
  onScan: (token: string) => void,
) {
  const bufferRef = useRef<WedgeBufferState>(createWedgeBufferState());
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) {
      bufferRef.current = createWedgeBufferState();
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      const result = reduceWedgeKey(
        bufferRef.current,
        {
          key: event.key,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          altKey: event.altKey,
          target: event.target,
        },
        Date.now(),
      );

      if (result.kind === "ignored") {
        return;
      }

      bufferRef.current = result.state;
      if (result.kind === "submit") {
        event.preventDefault();
        onScanRef.current(result.token);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enabled]);
}
