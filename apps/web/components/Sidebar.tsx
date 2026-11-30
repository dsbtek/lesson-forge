"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import type { LessonSummary, UserProfile } from "@/lib/api";
import {
  BookOpenIcon,
  ClockIcon,
  DevicePhoneMobileIcon,
  SparklesIcon,
  VideoCameraIcon,
} from "./Icons";

interface Props {
  open: boolean;
  onClose: () => void;
  lessons: LessonSummary[];
  loadingLessons: boolean;
  activeLessonId: string | null;
  user: UserProfile | null;
  onNewLesson: () => void;
  onSelectLesson: (lessonId: string) => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
}

export default function Sidebar({
  open,
  onClose,
  lessons,
  loadingLessons,
  activeLessonId,
  user,
  onNewLesson,
  onSelectLesson,
  onOpenAuth,
  onSignOut,
}: Props) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return lessons;
    return lessons.filter(
      (l) =>
        (l.title || "").toLowerCase().includes(q) ||
        (l.subject || "").toLowerCase().includes(q) ||
        (l.grade || "").toLowerCase().includes(q),
    );
  }, [lessons, query]);

  const content = (
    <aside className="flex h-full w-72 flex-col border-r border-slate-200/90 bg-white">
      {/* Brand */}
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-4">
        <div
          onClick={() => {
            onNewLesson();
            onClose();
          }}
          className="flex items-center gap-2.5 cursor-pointer select-none"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-forge-600 via-forge-700 to-indigo-900 text-white shadow-sm shadow-forge-500/25">
            <SparklesIcon className="h-4 w-4" />
          </div>
          <div>
            <span className="font-extrabold tracking-tight text-slate-900 text-base">
              Lesson<span className="text-forge-600">Forge</span>
            </span>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
              Educator Studio
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 lg:hidden"
          aria-label="Close sidebar"
        >
          ✕
        </button>
      </div>

      {/* Primary CTA & Studio Shortcuts */}
      <div className="p-3 space-y-2 border-b border-slate-100">
        <button
          type="button"
          onClick={() => {
            onNewLesson();
            onClose();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-forge-700"
        >
          <SparklesIcon className="h-3.5 w-3.5" />
          New Lesson Plan
        </button>

        <div className="grid grid-cols-2 gap-1.5">
          <Link
            href={activeLessonId ? `/studio?lessonId=${activeLessonId}` : "/studio"}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2 text-[11px] font-semibold text-slate-700 transition hover:border-forge-300 hover:bg-forge-50 hover:text-forge-800"
          >
            <VideoCameraIcon className="h-3.5 w-3.5 text-forge-600" />
            Glass Board
          </Link>
          <Link
            href="/pad"
            className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2 text-[11px] font-semibold text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
          >
            <DevicePhoneMobileIcon className="h-3.5 w-3.5 text-emerald-600" />
            Mobile Pad
          </Link>
        </div>
      </div>

      {/* Search & Lessons List */}
      <div className="flex-1 overflow-hidden flex flex-col px-3 pt-3">
        <div className="mb-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search lessons, grades, subjects…"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:border-forge-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between px-1 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          <span>Lesson Library</span>
          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
            {lessons.length}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1.5 pb-4">
          {!user ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center">
              <BookOpenIcon className="mx-auto h-6 w-6 text-slate-400" />
              <p className="mt-2 text-xs text-slate-600">
                Sign in to save lessons and launch them on the Glass Board.
              </p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="mt-2.5 text-xs font-semibold text-forge-600 hover:underline"
              >
                Sign In / Register →
              </button>
            </div>
          ) : loadingLessons ? (
            <div className="space-y-2 p-1">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-16 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <p className="px-2 py-4 text-xs text-slate-400 italic">
              {lessons.length === 0 ? "No lessons created yet." : "No matching lessons."}
            </p>
          ) : (
            filtered.map((lesson) => {
              const active = lesson.id === activeLessonId;
              return (
                <div
                  key={lesson.id}
                  className={`group relative rounded-xl border p-2.5 transition ${
                    active
                      ? "border-forge-300 bg-forge-50/80 shadow-2xs"
                      : "border-transparent hover:border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectLesson(lesson.id);
                      onClose();
                    }}
                    className="w-full text-left"
                  >
                    <div className="line-clamp-2 pr-6 text-xs font-semibold text-slate-900">
                      {lesson.title || "Untitled Lesson"}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                      {lesson.grade && (
                        <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 font-medium text-slate-700">
                          Gr {lesson.grade}
                        </span>
                      )}
                      {lesson.subject && (
                        <span className="rounded bg-amber-50 border border-amber-200/60 px-1.5 py-0.5 font-medium text-amber-800">
                          {lesson.subject}
                        </span>
                      )}
                      {lesson.duration_minutes && (
                        <span className="inline-flex items-center gap-0.5 text-slate-500">
                          <ClockIcon className="h-2.5 w-2.5" />
                          {lesson.duration_minutes}m
                        </span>
                      )}
                    </div>
                  </button>

                  <Link
                    href={`/studio?lessonId=${lesson.id}`}
                    title="Teach on Glass Board"
                    className="absolute right-2 top-2 rounded-md border border-slate-200 bg-white p-1 text-slate-400 opacity-0 shadow-2xs transition group-hover:opacity-100 hover:border-forge-300 hover:text-forge-600"
                  >
                    <VideoCameraIcon className="h-3.5 w-3.5" />
                  </Link>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Teacher Profile Footer */}
      <div className="border-t border-slate-200 bg-slate-50/80 p-3">
        {user ? (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-slate-900">
                {user.full_name || "Teacher"}
              </p>
              <p className="truncate text-[11px] text-slate-500">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
            >
              Sign Out
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="w-full rounded-xl border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50"
          >
            Teacher Sign In / Register
          </button>
        )}
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block lg:shrink-0 no-print">{content}</div>

      {open && (
        <div className="fixed inset-0 z-40 flex lg:hidden no-print">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={onClose}
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
