"use client";

import { useCallback, useEffect, useRef } from "react";

import { BrowserCameraQrAdapter } from "@/lib/devices/qr/adapters/browser-camera.adapter";
import { KeyboardWedgeQrAdapter } from "@/lib/devices/qr/adapters/keyboard-wedge.adapter";
import type { NormalizedQrScan } from "@/lib/devices/types";

/**
 * Starts the configured QR adapters (USB keyboard-wedge + camera callback path).
 * Both emit the same NormalizedQrScan; server QR validation stays authoritative.
 */
export function useDeviceQrScanners(
  enabled: boolean,
  onScan: (scan: NormalizedQrScan) => void,
) {
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;
  const wedgeRef = useRef(new KeyboardWedgeQrAdapter());
  const cameraRef = useRef(new BrowserCameraQrAdapter());

  useEffect(() => {
    const wedge = wedgeRef.current;
    const camera = cameraRef.current;
    if (!enabled) {
      void wedge.stopScan();
      void camera.stopScan();
      return;
    }

    let cancelled = false;
    void (async () => {
      await wedge.initialize();
      await camera.initialize();
      if (cancelled) {
        return;
      }
      await wedge.startScan((scan) => onScanRef.current(scan));
      await camera.startScan((scan) => onScanRef.current(scan));
    })();

    return () => {
      cancelled = true;
      void wedge.stopScan();
      void camera.stopScan();
    };
  }, [enabled]);

  const handleCameraDecode = useCallback((rawPayload: string) => {
    return cameraRef.current.handleScan(rawPayload);
  }, []);

  const setCameraReady = useCallback((ready: boolean, error?: string | null) => {
    cameraRef.current.setCameraReady(ready, error);
  }, []);

  return {
    handleCameraDecode,
    setCameraReady,
  };
}
