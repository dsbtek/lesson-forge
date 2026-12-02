"use client";

import React from "react";
import type { LessonSummary } from "@/lib/api";
import type { LessonCue } from "@/lib/board";

interface Props {
  lessons: LessonSummary[];
  selectedLessonId: string;
  onSelectLesson: (id: string) => void;
  cues: LessonCue[];
  activeCueIndex: number;
  onSelectCue: (idx: number) => void;
}

export default function LessonCueDrawer({
  lessons,
  selectedLessonId,
  onSelectLesson,
  cues,
  activeCueIndex,
  onSelectCue,
}: Props) {
  return (
    <div className="gb-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: "#f8fafc" }}>
        LessonForge Cues
      </div>

      {lessons.length === 0 ? (
        <div style={{ fontSize: 12, color: "#94a3b8" }}>
          Sign in on the main workspace to load lesson cues here.
        </div>
      ) : (
        <select
          className="gb-input"
          value={selectedLessonId}
          onChange={(e) => onSelectLesson(e.target.value)}
          aria-label="Select lesson for cues"
        >
          <option value="">-- Select a lesson --</option>
          {lessons.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
            </option>
          ))}
        </select>
      )}

      {cues.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 320, overflowY: "auto" }}>
          {cues.map((c, idx) => {
            const active = idx === activeCueIndex;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectCue(idx)}
                style={{
                  textAlign: "left",
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: `1px solid ${active ? "#38bdf8" : "#334155"}`,
                  background: active ? "rgba(56, 189, 248, 0.14)" : "#1e293b",
                  color: "#f8fafc",
                  cursor: "pointer",
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: active ? "#38bdf8" : "#f8fafc" }}>
                  {c.title}
                </div>
                <div style={{ fontSize: 11, color: "#cbd5e1", marginTop: 2 }}>
                  {c.body}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
