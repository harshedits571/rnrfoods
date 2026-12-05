"use client";

import { useEffect, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeScannerState } from "html5-qrcode";
import { Camera, QrCode, X } from "lucide-react";

type Props = {
  open: boolean;
  onClose: () => void;
  onScanCode: (rawText: string) => void;
};

async function safeStopAndClear(scanner: Html5Qrcode | null) {
  if (!scanner) return;
  try {
    const state = scanner.getState();
    if (
      state === Html5QrcodeScannerState.SCANNING ||
      state === Html5QrcodeScannerState.PAUSED
    ) {
      await scanner.stop();
    }
  } catch {
    // Ignore if already stopped
  }
  try {
    scanner.clear();
  } catch {
    // Ignore clear errors
  }
}

async function resizeImageFile(file: File, maxDim = 1200): Promise<File> {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      if (scale >= 1) {
        resolve(file);
        return;
      }
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          resolve(new File([blob], "qr.jpg", { type: "image/jpeg" }));
        },
        "image/jpeg",
        0.92
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

export function ParcelQrScannerModal({ open, onClose, onScanCode }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [isSecure, setIsSecure] = useState(true);
  const [scanningPhoto, setScanningPhoto] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const handledRef = useRef(false);
  const onScanCodeRef = useRef(onScanCode);
  onScanCodeRef.current = onScanCode;

  useEffect(() => {
    if (!open) return;
    handledRef.current = false;
    setError(null);

    const secure =
      typeof window === "undefined" ? true : Boolean(window.isSecureContext);
    setIsSecure(secure);

    if (!secure) {
      return;
    }

    const regionId = "delivery-parcel-qr-reader";
    let cancelled = false;

    const startScanner = async () => {
      try {
        const scanner = new Html5Qrcode(regionId);
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          (decodedText) => {
            if (handledRef.current) return;
            handledRef.current = true;
            const active = scannerRef.current;
            scannerRef.current = null;
            safeStopAndClear(active).finally(() => {
              onScanCodeRef.current(decodedText);
            });
          },
          () => {}
        );
      } catch (err: any) {
        if (!cancelled) {
          setError(
            err?.message ||
              "Live camera unavailable. Tap 'Scan QR with Camera' below or enter Order ID."
          );
        }
      }
    };

    const timer = setTimeout(startScanner, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      const active = scannerRef.current;
      scannerRef.current = null;
      void safeStopAndClear(active);
    };
  }, [open]);

  const handlePhotoScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setScanningPhoto(true);
    setError(null);
    try {
      const resized = await resizeImageFile(file, 1200);
      const fileScanner = new Html5Qrcode("delivery-parcel-qr-file-tmp");
      let decoded: string;
      try {
        decoded = await fileScanner.scanFile(resized, false);
      } catch {
        decoded = await fileScanner.scanFile(file, false);
      }
      try {
        fileScanner.clear();
      } catch {
        // ignore
      }
      onScanCodeRef.current(decoded);
    } catch {
      setError(
        "Could not detect a QR code in that photo. Please hold steady and try again."
      );
    } finally {
      setScanningPhoto(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-[#111111]" />
            <h3 className="font-bold text-base text-[#111111]">
              Scan Parcel QR to Dispatch
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl border border-[#EAEAEA] text-[#555]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isSecure && (
          <div
            id="delivery-parcel-qr-reader"
            className="w-full overflow-hidden rounded-2xl bg-black min-h-[220px]"
          />
        )}
        <div id="delivery-parcel-qr-file-tmp" className="hidden" />

        {error && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
            {error}
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handlePhotoScan}
          className="hidden"
        />
        <button
          type="button"
          disabled={scanningPhoto}
          onClick={() => fileInputRef.current?.click()}
          className={`w-full py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 ${
            isSecure
              ? "bg-[#F3F3F5] border border-[#E5E5E5] text-[#111111]"
              : "bg-[#111111] text-white"
          }`}
        >
          <Camera className="w-4 h-4" />
          {scanningPhoto ? "Reading QR Code..." : "Open Camera to Scan QR"}
        </button>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!manualCode.trim()) return;
            onScanCodeRef.current(manualCode.trim());
            setManualCode("");
          }}
          className="flex gap-2 pt-1"
        >
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Or enter Order ID / QR text..."
            className="flex-1 px-3 py-2 text-xs border border-[#E5E5E5] rounded-xl"
          />
          <button
            type="submit"
            className="px-4 py-2 bg-[#111111] text-white text-xs font-bold rounded-xl"
          >
            Dispatch
          </button>
        </form>
      </div>
    </div>
  );
}
