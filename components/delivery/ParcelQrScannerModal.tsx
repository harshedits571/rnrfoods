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

export function ParcelQrScannerModal({ open, onClose, onScanCode }: Props) {
  const [error, setError] = useState<string | null>(null);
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

    if (typeof window !== "undefined" && !window.isSecureContext) {
      setError(
        "Live camera preview requires HTTPS on mobile. Tap 'Take QR Photo' below or enter Order ID."
      );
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
              "Camera unavailable. Tap 'Take QR Photo' below or enter Order ID."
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
    try {
      const fileScanner = new Html5Qrcode("delivery-parcel-qr-file-tmp");
      const decoded = await fileScanner.scanFile(file, false);
      try {
        fileScanner.clear();
      } catch {
        // ignore
      }
      onScanCodeRef.current(decoded);
    } catch {
      setError("Could not read a QR code from that photo. Please try again.");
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

        <div
          id="delivery-parcel-qr-reader"
          className="w-full overflow-hidden rounded-2xl bg-black min-h-[220px]"
        />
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
          onClick={() => fileInputRef.current?.click()}
          className="w-full py-2.5 px-4 rounded-xl bg-[#F3F3F5] border border-[#E5E5E5] text-xs font-bold text-[#111111] flex items-center justify-center gap-2"
        >
          <Camera className="w-4 h-4" />
          Take QR Photo (Works without HTTPS)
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
