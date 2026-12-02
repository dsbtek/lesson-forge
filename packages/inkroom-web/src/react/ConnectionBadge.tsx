import React from "react";

interface Props {
  connected: boolean;
  label?: string;
}

export function ConnectionBadge({ connected, label }: Props) {
  return (
    <span className="gb-badge">
      <span className={`gb-dot ${connected ? "gb-dot--live" : "gb-dot--off"}`} />
      <span>{label ?? (connected ? "Live" : "Offline")}</span>
    </span>
  );
}
