"use client";

import React from "react";
import Link from "next/link";
import type { UserProfile } from "@/lib/api";

export type WorkspaceView =
  | "dashboard"
  | "lessons"
  | "create"
  | "generation"
  | "viewer"
  | "templates"
  | "curriculum"
  | "activity"
  | "settings";

interface Props {
  open: boolean;
  onClose: () => void;
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  activeLessonId: string | null;
  user: UserProfile | null;
  onOpenAuth: () => void;
  onSignOut: () => void;
}

const NAV_ITEMS: { id: WorkspaceView; label: string; icon: string }[] = [
  { id: "dashboard", label: "Overview", icon: "⌂" },
  { id: "lessons", label: "My Lessons", icon: "▤" },
  { id: "create", label: "Create Lesson", icon: "＋" },
  { id: "templates", label: "Templates", icon: "▧" },
  { id: "curriculum", label: "Curriculum Library", icon: "◎" },
  { id: "activity", label: "AI Activity", icon: "⌁" },
  { id: "settings", label: "Settings", icon: "⚙" },
];

export default function Sidebar({
  open,
  onClose,
  activeView,
  onSelectView,
  activeLessonId,
  user,
  onOpenAuth,
  onSignOut,
}: Props) {
  const isNavActive = (id: WorkspaceView) => {
    if (activeView === id) return true;
    if (id === "activity" && activeView === "generation") return true;
    if (id === "lessons" && activeView === "viewer") return true;
    return false;
  };

  const initials = (user?.full_name || user?.email || "LF")
    .split(/[\s@]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  const aside = (
    <aside
      className="flex h-full w-[236px] flex-col text-white px-[15px] py-6 gap-6"
      style={{ background: "linear-gradient(180deg, #171b45, #111633)" }}
    >
      {/* Brand */}
      <div className="flex items-center justify-between px-2 pb-2.5">
        <button
          type="button"
          onClick={() => {
            onSelectView("dashboard");
            onClose();
          }}
          className="flex items-center gap-2.5 font-extrabold text-[20px] tracking-tight text-white text-left"
        >
          <span className="text-[#8175ff] text-2xl leading-none">◈</span>
          <span>LessonForge</span>
        </button>

        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-indigo-200 hover:bg-white/10 lg:hidden"
          aria-label="Close navigation"
        >
          ✕
        </button>
      </div>

      {/* Primary Navigation */}
      <nav className="grid gap-1.5" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const active = isNavActive(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onClose();
              }}
              className={`flex items-center gap-3 rounded-[12px] px-[13px] py-3 text-left text-sm transition ${
                active
                  ? "text-white font-semibold shadow-sm"
                  : "text-[#dce0ff] hover:text-white hover:bg-white/10"
              }`}
              style={
                active
                  ? { background: "linear-gradient(100deg, #5746e8, #4536bd)" }
                  : undefined
              }
            >
              <span className="w-5 text-center text-[17px] leading-none">
                {item.icon}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}

        {/* Virtual Glass Board Links */}
        <div className="mt-3 pt-3 border-t border-[#3b406a]/70 grid gap-1.5">
          <div className="px-3 text-[10px] font-bold uppercase tracking-widest text-[#9aa1d8]">
            Live Teaching
          </div>
          <Link
            href={activeLessonId ? `/studio?lessonId=${activeLessonId}` : "/studio"}
            className="flex items-center gap-3 rounded-[12px] px-[13px] py-2.5 text-sm text-[#dce0ff] hover:text-white hover:bg-white/10 transition"
          >
            <span className="w-5 text-center text-[15px]">🎥</span>
            <span>Glass Board</span>
          </Link>
          <Link
            href="/pad"
            className="flex items-center gap-3 rounded-[12px] px-[13px] py-2.5 text-sm text-[#dce0ff] hover:text-white hover:bg-white/10 transition"
          >
            <span className="w-5 text-center text-[15px]">📱</span>
            <span>Mobile Pad</span>
          </Link>
        </div>
      </nav>

      {/* Teacher Profile Footer */}
      <div className="mt-auto border-t border-[#3b406a] pt-[18px] px-[7px]">
        {user ? (
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#dedaff] text-xs font-extrabold text-[#4536bd]">
              {initials || "T"}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold text-white">
                {user.full_name || "Educator"}
              </div>
              <small className="block truncate text-[11px] text-[#c5c9eb]">
                {user.email}
              </small>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              title="Sign Out"
              className="rounded-lg border border-[#3b406a] px-2 py-1 text-[10px] font-semibold text-[#dce0ff] hover:bg-white/10"
            >
              Out
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="w-full rounded-[11px] bg-[#5746e8] py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#6a5af5] transition"
          >
            Sign In / Register
          </button>
        )}
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block lg:sticky lg:top-0 lg:h-screen lg:shrink-0 no-print">
        {aside}
      </div>

      {open && (
        <div className="fixed inset-0 z-40 flex lg:hidden no-print">
          <div
            className="fixed inset-0 bg-[#111536]/50 backdrop-blur-xs"
            onClick={onClose}
          />
          <div className="relative z-10 h-full">{aside}</div>
        </div>
      )}
    </>
  );
}
