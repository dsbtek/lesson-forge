"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AgentPipelineTracker from "@/components/AgentPipelineTracker";
import AuthModal from "@/components/AuthModal";
import HealthBadge from "@/components/HealthBadge";
import {
  DevicePhoneMobileIcon,
  SparklesIcon,
  VideoCameraIcon,
} from "@/components/Icons";
import LessonForm from "@/components/LessonForm";
import LessonViewer from "@/components/LessonViewer";
import Sidebar from "@/components/Sidebar";
import {
  getApiBase,
  getLessonVersions,
  getMe,
  listLessons,
  type GenerateResponse,
  type LessonSummary,
  type LessonVersion,
  type UserProfile,
} from "@/lib/api";

const TOKEN_STORAGE_KEY = "lessonforge_token";

export default function Home() {
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [lessons, setLessons] = useState<LessonSummary[]>([]);
  const [loadingLessons, setLoadingLessons] = useState(false);

  const [currentGen, setCurrentGen] = useState<GenerateResponse | null>(null);
  const [activeLesson, setActiveLesson] = useState<LessonVersion | null>(null);
  const [activeVersions, setActiveVersions] = useState<LessonVersion[]>([]);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshLessons = useCallback(async (token: string) => {
    setLoadingLessons(true);
    try {
      const list = await listLessons(token);
      setLessons(list);
    } catch {
      // Non-fatal
    } finally {
      setLoadingLessons(false);
    }
  }, []);

  useEffect(() => {
    const saved = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!saved) return;
    getMe(saved)
      .then((profile) => {
        setSessionToken(saved);
        setUser(profile);
        refreshLessons(saved);
      })
      .catch(() => {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      });
  }, [refreshLessons]);

  const handleAuthenticated = (token: string, profile: UserProfile) => {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    setSessionToken(token);
    setUser(profile);
    refreshLessons(token);
  };

  const handleSignOut = () => {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setSessionToken(null);
    setUser(null);
    setLessons([]);
    setActiveLesson(null);
    setActiveVersions([]);
    setActiveLessonId(null);
    setCurrentGen(null);
  };

  const handleStarted = (token: string, res: GenerateResponse) => {
    setSessionToken(token);
    setCurrentGen(res);
    setActiveLesson(null);
    setActiveVersions([]);
    setActiveLessonId(res.lesson_id);
    setError(null);
    refreshLessons(token);
  };

  const handleCompleted = async (version: LessonVersion) => {
    setActiveLesson(version);
    setCurrentGen(null);
    setError(null);
    if (sessionToken && activeLessonId) {
      try {
        const all = await getLessonVersions(sessionToken, activeLessonId);
        setActiveVersions(all);
      } catch {
        setActiveVersions([version]);
      }
      refreshLessons(sessionToken);
    }
  };

  const handlePipelineError = (err: string) => {
    setError(err);
    setCurrentGen(null);
  };

  const handleReset = () => {
    setCurrentGen(null);
    setActiveLesson(null);
    setActiveVersions([]);
    setActiveLessonId(null);
    setError(null);
  };

  const loadPastLesson = async (lessonId: string) => {
    if (!sessionToken) return;
    setError(null);
    try {
      const versions = await getLessonVersions(sessionToken, lessonId);
      if (versions.length > 0) {
        setActiveVersions(versions);
        setActiveLesson(versions[0]);
        setActiveLessonId(lessonId);
        setCurrentGen(null);
      } else {
        setError("This lesson has no completed version yet.");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 selection:bg-forge-100 selection:text-forge-900">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        lessons={lessons}
        loadingLessons={loadingLessons}
        activeLessonId={activeLessonId}
        user={user}
        onNewLesson={handleReset}
        onSelectLesson={loadPastLesson}
        onOpenAuth={() => setAuthModalOpen(true)}
        onSignOut={handleSignOut}
      />

      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md no-print">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6 gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
                aria-label="Open menu"
              >
                ☰
              </button>

              {/* Mode Switcher */}
              <nav className="hidden md:flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-1">
                <span className="rounded-lg bg-white px-3 py-1 text-xs font-bold text-slate-900 shadow-2xs">
                  Lesson Studio
                </span>
                <Link
                  href={activeLessonId ? `/studio?lessonId=${activeLessonId}` : "/studio"}
                  className="flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  <VideoCameraIcon className="h-3.5 w-3.5 text-forge-600" />
                  Glass Board
                </Link>
                <Link
                  href="/pad"
                  className="flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  <DevicePhoneMobileIcon className="h-3.5 w-3.5 text-emerald-600" />
                  Mobile Pad
                </Link>
              </nav>

              <span className="text-sm font-semibold text-slate-700 truncate md:hidden">
                {activeLesson
                  ? activeLesson.content.title
                  : currentGen
                  ? "Forging Lesson Plan…"
                  : "Lesson Studio"}
              </span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <HealthBadge />
              {!user && (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="rounded-xl border border-forge-200 bg-forge-50 px-3 py-1.5 text-xs font-semibold text-forge-700 hover:bg-forge-100"
                >
                  Sign In
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
          {currentGen && sessionToken && (
            <AgentPipelineTracker
              token={sessionToken}
              generationId={currentGen.generation_id}
              lessonId={currentGen.lesson_id}
              onCompleted={handleCompleted}
              onError={handlePipelineError}
            />
          )}

          {activeLesson && (
            <LessonViewer
              version={activeLesson}
              versions={activeVersions}
              lessonId={activeLessonId || undefined}
              token={sessionToken || undefined}
              onSelectVersion={(v) => setActiveLesson(v)}
              onRegenerated={(resp) => {
                setCurrentGen(resp);
                setActiveLesson(null);
              }}
              onLessonUpdated={() => sessionToken && refreshLessons(sessionToken)}
              onReset={handleReset}
            />
          )}

          {!currentGen && !activeLesson && (
            <div className="space-y-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="max-w-2xl">
                  <div className="inline-flex items-center gap-2 rounded-full bg-forge-50 border border-forge-200/80 px-3 py-1 text-xs font-semibold text-forge-800 mb-3">
                    <SparklesIcon className="h-3.5 w-3.5 text-forge-600" />
                    Multi-Agent LangGraph + Virtual Glass Board
                  </div>
                  <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
                    Design Standards-Aligned Lessons, Teach on Glass
                  </h1>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Generate structured 5E lesson plans with Hybrid RAG & automated quality
                    critique, then present them live using your phone as a glass-board tablet.
                  </p>
                </div>

                <Link
                  href="/studio"
                  className="inline-flex items-center gap-2 self-start md:self-auto rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 shadow-2xs transition hover:border-forge-300 hover:bg-forge-50"
                >
                  <VideoCameraIcon className="h-4 w-4 text-forge-600" />
                  Open Glass Board Studio →
                </Link>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
                  <p className="font-bold">Generation Error:</p>
                  <p className="mt-1">{error}</p>
                </div>
              )}

              <LessonForm
                token={sessionToken}
                onAutoAuth={handleAuthenticated}
                onStarted={handleStarted}
              />
            </div>
          )}
        </main>

        {/* Footer */}
        <footer className="border-t border-slate-200 py-5 text-center text-xs text-slate-400 no-print">
          LessonForge Studio •{" "}
          <Link href="/studio" className="underline hover:text-slate-600 font-medium">
            Glass Board Studio
          </Link>{" "}
          •{" "}
          <Link href="/pad" className="underline hover:text-slate-600 font-medium">
            Mobile Pad
          </Link>{" "}
          •{" "}
          <a
            className="underline hover:text-slate-600 font-medium"
            href={`${getApiBase()}/docs`}
            target="_blank"
            rel="noreferrer"
          >
            API Docs
          </a>
        </footer>
      </div>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
