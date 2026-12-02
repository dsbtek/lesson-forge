"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { StudioCompositor } from "inkroom/react";
import {
  getLessonVersions,
  listLessons,
  type LessonSummary,
} from "@/lib/api";
import { createBoardRoom, getBoardWsUrl, type LessonCue } from "@/lib/board";
import LessonCueDrawer from "@/components/LessonCueDrawer";
import { ArrowLeftIcon } from "@/components/Icons";

const TOKEN_STORAGE_KEY = "lessonforge_token";

function StudioInner() {
  const searchParams = useSearchParams();
  const initialLessonId = searchParams.get("lessonId");
  const initialRoom = (searchParams.get("room") || "").trim().toUpperCase();

  const [roomId, setRoomId] = useState<string>(initialRoom || "STUDIO");
  const [envPadUrl, setEnvPadUrl] = useState<string>("");
  const [lessons, setLessons] = useState<LessonSummary[]>([]);
  const [selectedLessonId, setSelectedLessonId] = useState<string>(initialLessonId || "");
  const [cues, setCues] = useState<LessonCue[]>([]);
  const [activeCueIdx, setActiveCueIdx] = useState<number>(-1);

  useEffect(() => {
    if (!roomId || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("room") !== roomId) {
      url.searchParams.set("room", roomId);
      window.history.replaceState({}, "", url.toString());
    }
  }, [roomId]);

  useEffect(() => {
    fetch("/api/pad-config")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.mobilePadUrl === "string" && data.mobilePadUrl.trim()) {
          setEnvPadUrl(data.mobilePadUrl.trim());
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const token = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) return;
    listLessons(token)
      .then((list) => {
        setLessons(list);
        if (!selectedLessonId && list.length > 0 && initialLessonId) {
          setSelectedLessonId(initialLessonId);
        }
      })
      .catch(() => {});
  }, [initialLessonId, selectedLessonId]);

  useEffect(() => {
    const token = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token || !selectedLessonId) {
      setCues([]);
      setActiveCueIdx(-1);
      return;
    }
    getLessonVersions(token, selectedLessonId)
      .then((versions) => {
        if (versions.length === 0) return;
        const content = versions[0].content;
        const built: LessonCue[] = [];
        if (content.objectives?.length) {
          built.push({
            title: "Learning Objectives",
            body: content.objectives.map((o) => o.text).join(" · "),
          });
        }
        content.sections?.forEach((sec, idx) => {
          built.push({
            title: `${sec.title} (${sec.duration_minutes}m)`,
            body:
              sec.teacher_actions?.[0] ||
              sec.student_actions?.[0] ||
              "Facilitate activity",
            section_index: idx + 1,
            total_sections: content.sections.length,
          });
        });
        setCues(built);
        setActiveCueIdx(built.length > 0 ? 0 : -1);
      })
      .catch(() => {});
  }, [selectedLessonId]);

  const handleNewRandomRoom = async () => {
    try {
      const info = await createBoardRoom();
      setRoomId(info.room_id);
    } catch {
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let fallback = "";
      for (let i = 0; i < 6; i++) {
        fallback += chars[Math.floor(Math.random() * chars.length)];
      }
      setRoomId(fallback);
    }
  };

  const basePad =
    envPadUrl ||
    (typeof window !== "undefined" ? `${window.location.origin}/pad` : "http://localhost:3000/pad");
  const cleanPadBase = basePad.replace(/\/$/, "");
  const padUrl = roomId ? `${cleanPadBase}?room=${roomId}` : cleanPadBase;

  return (
    <StudioCompositor
      wsUrl={getBoardWsUrl(roomId, "studio")}
      roomId={roomId}
      onRoomChange={setRoomId}
      onNewRoom={handleNewRandomRoom}
      padUrl={padUrl}
      cues={cues}
      activeCueIndex={activeCueIdx}
      onActiveCueIndexChange={setActiveCueIdx}
      recordingFileName={(r) => `lessonforge-glassboard-${r || "recording"}.webm`}
      headerStart={
        <Link
          href="/"
          className="gb-btn"
          style={{ color: "#e2e8f0", border: "1px solid #334155" }}
          title="Back to LessonForge"
        >
          <ArrowLeftIcon className="h-4 w-4" />
        </Link>
      }
      sidePanel={
        <LessonCueDrawer
          lessons={lessons}
          selectedLessonId={selectedLessonId}
          onSelectLesson={setSelectedLessonId}
          cues={cues}
          activeCueIndex={activeCueIdx}
          onSelectCue={setActiveCueIdx}
        />
      }
    />
  );
}

export default function StudioPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-300">Loading studio…</div>}>
      <StudioInner />
    </Suspense>
  );
}
