"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PadSurface } from "inkroom/react";
import { getBoardWsUrl } from "@/lib/board";
import { ArrowLeftIcon } from "@/components/Icons";

function PadInner() {
  const searchParams = useSearchParams();
  const roomId = (searchParams.get("room") || "STUDIO").trim().toUpperCase();
  const wsUrl = getBoardWsUrl(roomId, "pad");

  return (
    <PadSurface
      wsUrl={wsUrl}
      roomId={roomId}
      headerStart={
        <Link
          href="/"
          className="gb-btn"
          title="Back to LessonForge"
          style={{
            background: "var(--gb-toolbar-bg)",
            border: "1px solid var(--gb-border)",
          }}
        >
          <ArrowLeftIcon className="h-4 w-4" />
        </Link>
      }
    />
  );
}

export default function PadPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading pad…</div>}>
      <PadInner />
    </Suspense>
  );
}
