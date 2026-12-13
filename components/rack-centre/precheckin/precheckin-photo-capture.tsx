"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Camera, ImagePlus, RefreshCw, Check } from "lucide-react";

import {
  PRECHECK_PHOTO_ACCEPT,
  canvasFrameToJpegDataUrl,
  isAcceptedPhotoDataUrl,
  validatePreCheckPhotoDataUrl,
  validatePreCheckPhotoFile,
} from "@/lib/rack-centre/precheckin-photo-capture";
import { storedImageUrl } from "@/lib/rack-centre/stored-image";

type Mode = "idle" | "camera" | "preview";

type Props = {
  photoDataUrl: string;
  photoName: string;
  returningPhotoOnFile?: boolean;
  disabled?: boolean;
  onChange: (next: { photoDataUrl: string; photoName: string }) => void;
  onNotice: (message: string | null) => void;
};

function streamIsLive(stream: MediaStream | null): boolean {
  return Boolean(
    stream?.getVideoTracks().some(
      (track) => track.readyState === "live" && track.enabled,
    ),
  );
}

export function PreCheckInPhotoCapture({
  photoDataUrl,
  photoName,
  returningPhotoOnFile = false,
  disabled = false,
  onChange,
  onNotice,
}: Props) {
  const inputId = useId();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<Mode>(() =>
    isAcceptedPhotoDataUrl(photoDataUrl) ? "preview" : "idle",
  );
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [pendingCapture, setPendingCapture] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const releaseStream = useCallback(() => {
    for (const track of streamRef.current?.getTracks() ?? []) {
      track.stop();
    }
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      releaseStream();
    };
  }, [releaseStream]);

  useEffect(() => {
    if (isAcceptedPhotoDataUrl(photoDataUrl) && mode !== "camera") {
      setMode("preview");
      setPendingCapture(null);
    }
  }, [photoDataUrl, mode]);

  const startCamera = useCallback(async () => {
    if (disabled || typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera capture is not supported on this device. Use Upload photo instead.");
      return;
    }
    setStarting(true);
    setCameraError(null);
    onNotice(null);
    releaseStream();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "user" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setMode("camera");
      setPendingCapture(null);
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => undefined);
      }
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setCameraError(
          "Camera permission was denied. Enable the camera or use Upload photo.",
        );
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setCameraError("No camera was found. Use Upload photo instead.");
      } else {
        setCameraError("Camera could not be started. Use Upload photo instead.");
      }
      setMode(isAcceptedPhotoDataUrl(photoDataUrl) ? "preview" : "idle");
    } finally {
      setStarting(false);
    }
  }, [disabled, onNotice, photoDataUrl, releaseStream]);

  const setVideoNode = useCallback((node: HTMLVideoElement | null) => {
    videoRef.current = node;
    if (node && streamRef.current) {
      node.srcObject = streamRef.current;
      void node.play().catch(() => undefined);
    }
  }, []);

  function captureFrame() {
    const video = videoRef.current;
    if (!video || !streamIsLive(streamRef.current)) {
      setCameraError("Wait for the live preview, then take the photo.");
      return;
    }
    const dataUrl = canvasFrameToJpegDataUrl(
      video,
      video.videoWidth,
      video.videoHeight,
    );
    const validated = validatePreCheckPhotoDataUrl(dataUrl, "camera");
    if (!validated.ok) {
      setCameraError(validated.message);
      return;
    }
    setPendingCapture(validated.dataUrl);
    releaseStream();
    setMode("preview");
    setCameraError(null);
  }

  function confirmPending() {
    if (!pendingCapture) {
      return;
    }
    onChange({
      photoDataUrl: pendingCapture,
      photoName: photoName.trim() || "Camera photo",
    });
    setPendingCapture(null);
    onNotice(null);
  }

  function clearPhoto() {
    releaseStream();
    setPendingCapture(null);
    setMode("idle");
    onChange({ photoDataUrl: "", photoName: "" });
    onNotice(null);
  }

  function retake() {
    setPendingCapture(null);
    onChange({ photoDataUrl: "", photoName: photoName });
    void startCamera();
  }

  function onFileSelected(file: File | undefined) {
    if (!file) {
      return;
    }
    const fileCheck = validatePreCheckPhotoFile(file);
    if (!fileCheck.ok) {
      onNotice(fileCheck.message);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const validated = validatePreCheckPhotoDataUrl(result, "upload");
      if (!validated.ok) {
        onNotice(validated.message);
        return;
      }
      releaseStream();
      setPendingCapture(null);
      setMode("preview");
      onChange({
        photoDataUrl: validated.dataUrl,
        photoName: file.name || "Uploaded photo",
      });
      onNotice(null);
    };
    reader.onerror = () => onNotice("The photo could not be read.");
    reader.readAsDataURL(file);
  }

  const displayUrl = pendingCapture || storedImageUrl(photoDataUrl);
  const awaitingConfirm = Boolean(pendingCapture);
  const livePreview = mode === "camera";

  return (
    <div className="precheck-photo-capture">
      <div className="precheck-photo-capture__header">
        <strong>Visitor photograph</strong>
        <span className="field-hint">
          Take a clear face photo with your camera. File upload is available as a fallback.
          {returningPhotoOnFile && displayUrl
            ? " A valid photo already on file can be reused."
            : ""}
        </span>
      </div>

      {cameraError ? (
        <p className="precheck-photo-capture__error" role="alert">
          {cameraError}
        </p>
      ) : null}

      {livePreview ? (
        <div className="precheck-photo-capture__stage">
          <video
            ref={setVideoNode}
            autoPlay
            playsInline
            muted
            className="precheck-photo-capture__video"
            aria-label="Live front camera preview"
          />
          <div className="precheck-photo-capture__actions">
            <button
              type="button"
              className="btn"
              disabled={disabled}
              onClick={() => {
                releaseStream();
                setMode(displayUrl ? "preview" : "idle");
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={disabled}
              onClick={captureFrame}
            >
              <Camera size={16} />
              Capture
            </button>
          </div>
        </div>
      ) : null}

      {!livePreview && displayUrl ? (
        <div className="precheck-photo-capture__stage">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={displayUrl}
            alt="Visitor photograph preview"
            className="precheck-photo-capture__image"
            width={320}
            height={240}
          />
          <div className="precheck-photo-capture__actions">
            {awaitingConfirm ? (
              <>
                <button type="button" className="btn" disabled={disabled} onClick={retake}>
                  <RefreshCw size={16} />
                  Retake
                </button>
                <button
                  type="button"
                  className="btn primary"
                  disabled={disabled}
                  onClick={confirmPending}
                >
                  <Check size={16} />
                  Use this photo
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn" disabled={disabled} onClick={retake}>
                  <RefreshCw size={16} />
                  Retake
                </button>
                <button type="button" className="btn" disabled={disabled} onClick={clearPhoto}>
                  Remove
                </button>
              </>
            )}
          </div>
          <span className="field-hint">
            {awaitingConfirm
              ? "Confirm this photograph before continuing."
              : photoName.trim()
                ? `Photo ready · ${photoName}`
                : "Photo ready for arrival check-in."}
          </span>
        </div>
      ) : null}

      {!livePreview && !displayUrl ? (
        <div className="precheck-photo-capture__actions precheck-photo-capture__actions--stack">
          <button
            type="button"
            className="btn primary"
            disabled={disabled || starting}
            onClick={() => void startCamera()}
          >
            <Camera size={16} />
            {starting ? "Opening camera…" : "Take Photo"}
          </button>
          <button
            type="button"
            className="btn"
            disabled={disabled}
            onClick={() => fileRef.current?.click()}
          >
            <ImagePlus size={16} />
            Upload photo
          </button>
        </div>
      ) : null}

      {!livePreview && displayUrl && !awaitingConfirm ? (
        <button
          type="button"
          className="return-toggle"
          disabled={disabled}
          onClick={() => fileRef.current?.click()}
        >
          Or upload a different photo
        </button>
      ) : null}

      <input
        id={inputId}
        ref={fileRef}
        type="file"
        accept={PRECHECK_PHOTO_ACCEPT}
        capture="user"
        hidden
        disabled={disabled}
        onChange={(event) => {
          onFileSelected(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </div>
  );
}
