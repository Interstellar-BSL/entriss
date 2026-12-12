"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { BrowserCameraQrAdapter } from "@/lib/devices/qr/adapters/browser-camera.adapter";
import { KeyboardWedgeQrAdapter } from "@/lib/devices/qr/adapters/keyboard-wedge.adapter";
import type { NormalizedQrScan } from "@/lib/devices/types";
import type { WedgeScanDiagnostics, WedgeTerminator } from "@/lib/kiosk/qr-wedge";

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
  const [diagnostics, setDiagnostics] = useState<WedgeScanDiagnostics | null>(null);
  const [wedgeError, setWedgeError] = useState<string | null>(null);

  useEffect(() => {
    const wedge = wedgeRef.current;
    const camera = cameraRef.current;
    if (!enabled) {
      // Stop listeners but keep last diagnostics in React state for the UI.
      void wedge.stopScan();
      void camera.stopScan();
      return;
    }

    let cancelled = false;
    wedge.onDiagnostics((d) => {
      if (!cancelled) {
        setDiagnostics(d);
      }
    });
    wedge.onError((message) => {
      if (!cancelled) {
        setWedgeError(message);
      }
    });

    void (async () => {
      await wedge.initialize();
      await camera.initialize();
      if (cancelled) {
        return;
      }
      await wedge.startScan((scan) => {
        setWedgeError(null);
        onScanRef.current(scan);
      });
      await camera.startScan((scan) => onScanRef.current(scan));
    })();

    return () => {
      cancelled = true;
      wedge.onDiagnostics(null);
      wedge.onError(null);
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

  const ingestWedgeText = useCallback((raw: string, terminator: WedgeTerminator = "idle") => {
    wedgeRef.current.ingestRawText(raw, terminator);
    void wedgeRef.current.getStatus().then((status) => {
      setWedgeError(status.lastError);
    });
  }, []);

  const refreshWedgeError = useCallback(async () => {
    const status = await wedgeRef.current.getStatus();
    setWedgeError(status.lastError);
    return status;
  }, []);

  return {
    handleCameraDecode,
    setCameraReady,
    ingestWedgeText,
    diagnostics,
    wedgeError,
    refreshWedgeError,
  };
}
