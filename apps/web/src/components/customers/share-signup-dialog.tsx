"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";

export function ShareSignupDialog({
  open,
  businessId,
  businessName,
  available,
  onClose,
}: {
  open: boolean;
  businessId: string;
  businessName: string;
  available: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const [signupUrl, setSignupUrl] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!available || !open || typeof window === "undefined") {
      return;
    }
    const url = `${window.location.origin}/subscribe/${businessId}`;
    setSignupUrl(url);
    QRCode.toDataURL(url, { width: 220, margin: 2 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null));
  }, [available, open, businessId]);

  async function copyLink() {
    if (!signupUrl) return;
    try {
      await navigator.clipboard.writeText(signupUrl);
      toast.success("Signup link copied");
    } catch {
      toast.error("Could not copy the link. Select and copy it manually.");
    }
  }

  function downloadQr() {
    if (!qrDataUrl) return;
    const link = document.createElement("a");
    const slug =
      businessName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "signup";
    link.href = qrDataUrl;
    link.download = `${slug}-signup-qr.png`;
    link.click();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Share customer signup link"
      description={available
        ? "Customers verify their email in the portal and choose whether to receive promotional emails."
        : "Signup links are available once your business is verified and visible in the public directory."}
    >
      {available && <div className="space-y-4">
        {qrDataUrl ? (
          <div className="flex flex-col items-center gap-2 rounded-container border border-line bg-canvas p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={qrDataUrl}
              alt={`QR code for ${businessName} email signup`}
              width={220}
              height={220}
              className="rounded-control bg-white p-1"
            />
            <p className="text-xs text-muted">
              Print or display this QR code at your counter so regulars can open the signup page.
            </p>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label className="block text-[13px] font-medium text-ink">
            Public signup URL
            <input
              type="text"
              readOnly
              value={signupUrl}
              onFocus={(event) => event.currentTarget.select()}
              className="mt-1 block h-10 w-full rounded-control border border-line-strong bg-sunken px-3 font-mono text-xs text-ink"
            />
          </label>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          {qrDataUrl ? (
            <Button variant="secondary" onClick={downloadQr}>
              Download QR code
            </Button>
          ) : null}
          <Button variant="primary" onClick={copyLink}>
            Copy link
          </Button>
        </div>
      </div>}
    </Dialog>
  );
}
