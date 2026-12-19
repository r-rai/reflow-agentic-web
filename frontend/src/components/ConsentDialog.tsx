import React, { useEffect, useId, useRef } from "react";
import type { ConsentDecision } from "@lib/contracts";

export interface PendingConsent {
  title: string;
  origin: string;
  detail: string;
  resolve: (decision: ConsentDecision) => void;
}

interface ConsentDialogProps {
  pendingConsent: PendingConsent | null;
  triggerRef: React.MutableRefObject<HTMLElement | null>;
}

export default function ConsentDialog({ pendingConsent, triggerRef }: ConsentDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const wasOpenRef = useRef<boolean>(false);
  const headingId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (pendingConsent) {
      if (!dialog.open) {
        dialog.showModal();
      }
      wasOpenRef.current = true;
    } else {
      if (dialog.open) {
        dialog.close();
      }
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        const trigger = triggerRef.current;
        triggerRef.current = null;
        if (trigger && trigger.isConnected) {
          trigger.focus();
        }
      }
    }
  }, [pendingConsent, triggerRef]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      e.preventDefault();
      pendingConsent?.resolve("decline");
    };

    dialog.addEventListener("cancel", handleCancel);
    return () => {
      dialog.removeEventListener("cancel", handleCancel);
    };
  }, [pendingConsent]);

  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target === dialogRef.current) {
      pendingConsent?.resolve("decline");
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      aria-describedby={descriptionId}
      onClick={handleBackdropClick}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-[#dfdbd2] bg-white p-0 text-[#181a1f] shadow-lg backdrop:bg-black/40"
    >
      {pendingConsent && (
        <div className="p-6">
          <h3 id={headingId} className="text-base font-semibold text-[#181a1f]">
            {pendingConsent.title}
          </h3>
          <div id={descriptionId}>
            <p className="mt-2 text-xs text-[#4b5262]">
              Destination:{" "}
              <code className="break-all text-[#181a1f]" style={{ overflowWrap: "anywhere" }}>
                {pendingConsent.origin}
              </code>
            </p>
            <p className="mt-2 rounded-lg border border-[#e5e0d5] bg-[#f9f7f2] p-3 text-xs text-[#181a1f]">
              {pendingConsent.detail}
            </p>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              data-d="decline"
              onClick={() => pendingConsent.resolve("decline")}
              className="rounded-lg border border-[var(--rf-control-border)] bg-white px-4 py-2 text-sm font-medium text-[#181a1f] hover:border-[#b91c1c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rf-focus-ring)]"
            >
              Decline
            </button>
            <button
              type="button"
              data-d="allow"
              onClick={() => pendingConsent.resolve("allow")}
              className="rounded-lg bg-[#1d4ed8] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e40af] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--rf-focus-ring)]"
            >
              Allow
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
