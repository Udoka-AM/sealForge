"use client";

import { PauseCircle } from "lucide-react";
import { useEffect, useState } from "react";
import type { CoordinatorStatus } from "@/lib/types";

const POLL_MS = 60_000;

/**
 * A global notice while the operator has paused escrow movements
 * (`POST /v1/admin/pause`): no refund or payout is sent until it is lifted,
 * and funds stay in the escrows. Shows the operator's stated reason.
 */
export function EscrowPauseBanner() {
  const [status, setStatus] = useState<CoordinatorStatus | null>(null);
  useEffect(() => {
    let stopped = false;
    const poll = async () => {
      try {
        const res = await fetch("/api/coordinator/v1/status", { cache: "no-store" });
        if (res.ok && !stopped) setStatus((await res.json()) as CoordinatorStatus);
      } catch {
        // Offline or coordinator down: keep the last known status.
      }
    };
    poll();
    const timer = window.setInterval(poll, POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, []);
  if (!status?.escrow_paused) return null;
  return (
    <div role="status" className="border-b border-border bg-surface-2">
      <p className="container-site flex items-start gap-2 py-2 text-sm">
        <PauseCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-warning" />
        <span>
          Refunds and payouts are paused by the operator. Funds stay in the escrows and nothing is
          sent until the pause is lifted.
          {status.pause_reason ? <> Reason: {status.pause_reason}</> : null}
        </span>
      </p>
    </div>
  );
}
