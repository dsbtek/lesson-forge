"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AgentPipelineTracker from "@/components/AgentPipelineTracker";
import AuthModal from "@/components/AuthModal";
import HealthBadge from "@/components/HealthBadge";
import LessonForm from "@/components/LessonForm";
import LessonViewer from "@/components/LessonViewer";
import Sidebar, { type WorkspaceView } from "@/components/Sidebar";
import {
  getCurriculumSummary,
  getDashboardStats,
  getHealth,
  getLessonVersions,
  getMe,
  listGenerations,
  listLessons,
  type CurriculumSummary,
  type DashboardStats,
  type GenerateResponse,
  type GenerationStatus,
  type HealthInfo,
  type LessonSummary,
  type LessonVersion,
  type UserProfile,
} from "@/lib/api";

const TOKEN_STORAGE_KEY = "lessonforge_token";

const VIEW_LABELS: Record<WorkspaceView, string> = {
  dashboard: "Overview",
  lessons: "My Lessons",
  create: "Create Lesson",
  generation: "AI Activity",
  viewer: "Lesson Editor",
  templates: "Templates",
  curriculum: "Curriculum Library",
  activity: "AI Activity",
  settings: "Settings",
};

const AI_TEAM = [
  { name: "Curriculum Researcher", desc: "Retrieves standards and curriculum evidence" },
  { name: "Instructional Designer", desc: "Builds objectives, activities, and timing" },
  { name: "Differentiation Agent", desc: "Adapts the plan for learner needs" },
  { name: "Assessment Specialist", desc: "Creates checks for understanding" },
  { name: "Critic & Validator", desc: "Reviews quality and validates structure" },
];

const TEMPLATES = [
  {
    emoji: "🔬",
    title: "Inquiry science",
    desc: "Question, investigation, evidence, reflection.",
    prompt:
      "Create an inquiry-based science lesson with a driving question, hands-on investigation, evidence discussion, and exit ticket.",
  },
  {
    emoji: "➗",
    title: "Maths workshop",
    desc: "Mini lesson, guided practice, independent task.",
    prompt:
      "Create a mathematics workshop with explicit modelling, guided practice, differentiated independent tasks, and an exit ticket.",
  },
  {
    emoji: "📖",
    title: "Reading & writing",
    desc: "Model, practise, discuss, demonstrate.",
    prompt:
      "Create a literacy lesson with a model text, vocabulary support, collaborative practice, independent writing, and assessment.",
  },
];

function subjectEmoji(subject?: string | null): string {
  const s = (subject || "").toLowerCase();
  if (s.includes("math")) return "➗";
  if (s.includes("english") || s.includes("lit") || s.includes("read")) return "📖";
  if (s.includes("history") || s.includes("social")) return "🏛️";
  return "🌍";
}

export default function Home() {
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [view, setView] = useState<WorkspaceView>("dashboard");
  const [templatePrompt, setTemplatePrompt] = useState<string | undefined>(undefined);

  const [lessons, setLessons] = useState<LessonSummary[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [generations, setGenerations] = useState<GenerationStatus[]>([]);
  const [curriculum, setCurriculum] = useState<CurriculumSummary | null>(null);
  const [loadingLessons, setLoadingLessons] = useState(false);
  const [lessonSearch, setLessonSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("All");

  const [currentGen, setCurrentGen] = useState<GenerateResponse | null>(null);
  const [activeLesson, setActiveLesson] = useState<LessonVersion | null>(null);
  const [activeVersions, setActiveVersions] = useState<LessonVersion[]>([]);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2800);
  };

  const refreshLessons = useCallback(async (token: string) => {
    setLoadingLessons(true);
    try {
      const [list, dashStats, genList] = await Promise.all([
        listLessons(token),
        getDashboardStats(token).catch(() => null),
        listGenerations(token).catch(() => []),
      ]);
      setLessons(list);
      if (dashStats) setStats(dashStats);
      setGenerations(genList);
    } catch {
      // Non-fatal
    } finally {
      setLoadingLessons(false);
    }
  }, []);

  useEffect(() => {
    getHealth().then(setHealth);
    getCurriculumSummary().then(setCurriculum).catch(() => {});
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
    notify(`Signed in as ${profile.full_name || profile.email}`);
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
    setView("dashboard");
    notify("Signed out.");
  };

  const handleStarted = (token: string, res: GenerateResponse) => {
    setSessionToken(token);
    setCurrentGen(res);
    setActiveLesson(null);
    setActiveVersions([]);
    setActiveLessonId(res.lesson_id);
    setError(null);
    setView("generation");
    refreshLessons(token);
  };

  const handleCompleted = async (version: LessonVersion) => {
    setActiveLesson(version);
    setCurrentGen(null);
    setError(null);
    setView("viewer");
    if (sessionToken && activeLessonId) {
      try {
        const all = await getLessonVersions(sessionToken, activeLessonId);
        setActiveVersions(all);
      } catch {
        setActiveVersions([version]);
      }
      refreshLessons(sessionToken);
    }
    notify("Lesson plan generated and validated!");
  };

  const handlePipelineError = (err: string) => {
    setError(err);
    setCurrentGen(null);
    setView("create");
  };

  const loadPastLesson = async (lessonId: string) => {
    if (!sessionToken) {
      setAuthModalOpen(true);
      return;
    }
    setError(null);
    try {
      const versions = await getLessonVersions(sessionToken, lessonId);
      if (versions.length > 0) {
        setActiveVersions(versions);
        setActiveLesson(versions[0]);
        setActiveLessonId(lessonId);
        setCurrentGen(null);
        setView("viewer");
      } else {
        notify("This lesson has no completed version yet.");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const filteredLessons = useMemo(() => {
    const q = lessonSearch.trim().toLowerCase();
    return lessons.filter((l) => {
      const matchesQ =
        !q ||
        `${l.title} ${l.subject || ""} ${l.grade || ""}`.toLowerCase().includes(q);
      const matchesSub =
        subjectFilter === "All" ||
        (l.subject || "").toLowerCase().includes(subjectFilter.toLowerCase());
      return matchesQ && matchesSub;
    });
  }, [lessons, lessonSearch, subjectFilter]);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[236px_minmax(0,1fr)] bg-[#f7f8ff] text-[#111536]">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        activeView={view}
        onSelectView={(v) => setView(v)}
        activeLessonId={activeLessonId}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onSignOut={handleSignOut}
      />

      <main className="min-w-0 flex flex-col">
        {/* Sticky 62px White Topbar matching template */}
        <header className="sticky top-0 z-20 flex h-[62px] items-center justify-between border-b border-[#e4e7f7] bg-white px-4 sm:px-7 no-print">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-[10px] border border-[#e4e7f7] bg-white px-2.5 py-1.5 text-sm text-[#111536] lg:hidden"
              aria-label="Open navigation"
            >
              ☰
            </button>
            <span className="text-sm text-[#65708f]">
              Workspace / <strong className="text-[#111536]">{VIEW_LABELS[view]}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <HealthBadge />
            <Link
              href={activeLessonId ? `/studio?lessonId=${activeLessonId}` : "/studio"}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-[10px] border border-[#d9d5ff] bg-[#f7f6ff] px-3 py-1.5 text-xs font-bold text-[#5140e8] hover:bg-[#eeebff]"
            >
              🎥 Glass Board
            </Link>
            {user ? (
              <button
                type="button"
                onClick={() => setView("settings")}
                className="rounded-[10px] border border-[#e4e7f7] bg-white px-3 py-1.5 text-xs font-bold text-[#111536] hover:bg-slate-50"
              >
                {user.full_name || user.email}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="rounded-[10px] bg-[#5140e8] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#3e30c8]"
              >
                Sign In
              </button>
            )}
          </div>
        </header>

        {/* Main Content Container */}
        <div className="mx-auto w-full max-w-[1500px] flex-1 p-4 sm:p-7">
          {error && (
            <div className="mb-5 rounded-[12px] border border-[#ffd0d9] bg-[#ffe7ec] px-4 py-3 text-xs font-semibold text-[#b62745]">
              {error}
            </div>
          )}

          {/* ── VIEW 1: OVERVIEW (DASHBOARD) ───────────────────────── */}
          {view === "dashboard" && (
            <div>
              {/* Hero Banner */}
              <div
                className="mb-[22px] grid grid-cols-1 md:grid-cols-[1.4fr_0.8fr] items-center gap-6 rounded-[22px] border border-[#e4e7f7] p-6 sm:p-7"
                style={{ background: "linear-gradient(115deg, #fff, #eeedff)" }}
              >
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#5140e8]">
                    Your AI teaching workspace
                  </div>
                  <h1 className="mt-2 text-3xl sm:text-[38px] font-extrabold leading-[1.12] text-[#111536]">
                    Plan smarter.
                    <br />
                    <span className="text-[#5140e8]">Teach better.</span>
                  </h1>
                  <p className="mt-2 text-[15px] text-[#65708f]">
                    Create standards-aligned, differentiated, and assessable lesson plans with your AI teaching team—then teach live on the Virtual Glass Board.
                  </p>
                  <div className="mt-5 flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() => setView("create")}
                      className="rounded-[11px] bg-[#5140e8] px-4 py-2.5 text-sm font-bold text-white shadow-[0_5px_12px_rgba(81,64,232,0.18)] hover:bg-[#3e30c8]"
                    >
                      ＋ Create a lesson →
                    </button>
                    <button
                      type="button"
                      onClick={() => setView("templates")}
                      className="rounded-[11px] border border-[#d9d5ff] bg-white px-4 py-2.5 text-sm font-bold text-[#5140e8] hover:bg-[#f7f6ff]"
                    >
                      Browse templates
                    </button>
                  </div>
                </div>
                <div
                  className="grid min-h-[150px] place-items-center rounded-[18px] text-[72px]"
                  style={{
                    background:
                      "radial-gradient(circle at 55% 40%, #d5d0ff, transparent 50%), linear-gradient(135deg, #e5e2ff, #f7f6ff)",
                  }}
                >
                  📚🤖
                </div>
              </div>

              {/* 4 Stat Cards */}
              <div className="mb-[22px] grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="flex items-center gap-3 rounded-[17px] border border-[#e4e7f7] bg-white p-[18px] shadow-[0_8px_24px_rgba(42,42,108,0.06)]">
                  <div className="grid h-[42px] w-[42px] place-items-center rounded-[13px] bg-[#eeebff] text-xl text-[#5140e8]">
                    ▤
                  </div>
                  <div>
                    <strong className="block text-[25px] leading-tight text-[#111536]">
                      {stats?.total_lessons ?? lessons.length}
                    </strong>
                    <span className="text-xs text-[#65708f]">Lessons created</span>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-[17px] border border-[#e4e7f7] bg-white p-[18px] shadow-[0_8px_24px_rgba(42,42,108,0.06)]">
                  <div className="grid h-[42px] w-[42px] place-items-center rounded-[13px] bg-[#e0f6e9] text-xl text-[#169b62]">
                    ✓
                  </div>
                  <div>
                    <strong className="block text-[25px] leading-tight text-[#111536]">
                      {stats?.ready_lessons ?? lessons.filter((l) => l.latest_status === "Ready").length}
                    </strong>
                    <span className="text-xs text-[#65708f]">Ready to teach</span>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-[17px] border border-[#e4e7f7] bg-white p-[18px] shadow-[0_8px_24px_rgba(42,42,108,0.06)]">
                  <div className="grid h-[42px] w-[42px] place-items-center rounded-[13px] bg-[#fff1d6] text-xl text-[#c18200]">
                    ★
                  </div>
                  <div>
                    <strong className="block text-[25px] leading-tight text-[#111536]">
                      {stats?.avg_quality_score != null
                        ? `${Math.round(stats.avg_quality_score * 100)}%`
                        : "—"}
                    </strong>
                    <span className="text-xs text-[#65708f]">Average quality score</span>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-[17px] border border-[#e4e7f7] bg-white p-[18px] shadow-[0_8px_24px_rgba(42,42,108,0.06)]">
                  <div className="grid h-[42px] w-[42px] place-items-center rounded-[13px] bg-[#e5f1ff] text-xl text-[#2372cf]">
                    ⇩
                  </div>
                  <div>
                    <strong className="block text-[25px] leading-tight text-[#111536]">
                      {stats?.total_exports ?? 0}
                    </strong>
                    <span className="text-xs text-[#65708f]">Exports generated</span>
                  </div>
                </div>
              </div>

              {/* 2-Column Main Layout */}
              <div className="grid grid-cols-1 lg:grid-cols-[1.7fr_0.8fr] gap-[18px]">
                <div className="space-y-[18px]">
                  {/* Recent Lessons Table */}
                  <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-5 shadow-[0_8px_24px_rgba(42,42,108,0.06)]">
                    <div className="flex items-center justify-between mb-3.5">
                      <h2 className="text-[19px] font-bold text-[#111536]">Recent lessons</h2>
                      <button
                        type="button"
                        onClick={() => setView("lessons")}
                        className="rounded-[9px] border border-[#d9d5ff] bg-white px-2.5 py-1.5 text-xs font-bold text-[#5140e8] hover:bg-[#f7f6ff]"
                      >
                        View all →
                      </button>
                    </div>

                    {!user ? (
                      <div className="py-8 text-center text-sm text-[#65708f]">
                        <p>Sign in to view and manage your saved lesson library.</p>
                        <button
                          type="button"
                          onClick={() => setAuthModalOpen(true)}
                          className="mt-3 rounded-[10px] bg-[#5140e8] px-4 py-2 text-xs font-bold text-white"
                        >
                          Sign In / Demo Teacher
                        </button>
                      </div>
                    ) : loadingLessons ? (
                      <p className="py-6 text-xs text-[#65708f] italic">Loading lessons…</p>
                    ) : lessons.length === 0 ? (
                      <div className="py-8 text-center text-sm text-[#65708f]">
                        No lessons yet. Click <strong>Create a lesson</strong> to start!
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse min-w-[520px]">
                          <thead>
                            <tr className="border-b border-[#edf0fa] text-xs font-bold text-[#65708f]">
                              <th className="py-3 px-2 text-left">Lesson</th>
                              <th className="py-3 px-2 text-left">Subject</th>
                              <th className="py-3 px-2 text-left">Grade</th>
                              <th className="py-3 px-2 text-left">Duration</th>
                              <th className="py-3 px-2 text-right"></th>
                            </tr>
                          </thead>
                          <tbody>
                            {lessons.slice(0, 5).map((l) => (
                              <tr key={l.id} className="border-b border-[#edf0fa] text-[13px]">
                                <td className="py-3 px-2">
                                  <div className="flex items-center gap-2.5 font-bold text-[#111536]">
                                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-[#e9edff] text-lg">
                                      {subjectEmoji(l.subject)}
                                    </span>
                                    <span className="line-clamp-1">{l.title}</span>
                                  </div>
                                </td>
                                <td className="py-3 px-2 text-[#3d4667]">{l.subject || "—"}</td>
                                <td className="py-3 px-2 text-[#3d4667]">Gr {l.grade || "—"}</td>
                                <td className="py-3 px-2 text-[#3d4667]">
                                  {l.duration_minutes || 60} min
                                </td>
                                <td className="py-3 px-2 text-right">
                                  <button
                                    type="button"
                                    onClick={() => loadPastLesson(l.id)}
                                    className="rounded-[9px] border border-[#e4e7f7] px-2.5 py-1 text-xs font-semibold text-[#111536] hover:bg-[#f7f8ff]"
                                  >
                                    Open
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Curriculum Alignment Card */}
                  <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-5 shadow-[0_8px_24px_rgba(42,42,108,0.06)]">
                    <div className="flex items-center justify-between mb-3.5">
                      <h2 className="text-[19px] font-bold text-[#111536]">Curriculum alignment</h2>
                      <span className="rounded-full bg-[#e0f6e9] px-2.5 py-1 text-[11px] font-bold text-[#087c4c]">
                        ✓ Evidence-backed
                      </span>
                    </div>
                    <div className="flex items-center gap-3.5">
                      <div className="grid h-[54px] w-[54px] shrink-0 place-items-center rounded-[13px] bg-[#eeebff] text-2xl text-[#5140e8]">
                        ◎
                      </div>
                      <div className="flex-1">
                        <b className="text-[#111536]">NERDC, NGSS & Common Core</b>
                        <div className="text-xs text-[#65708f]">
                          Standards are grounded via Hybrid RAG (pgvector + PostgreSQL FTS).
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setView("curriculum")}
                        className="rounded-[9px] border border-[#d9d5ff] bg-white px-3 py-1.5 text-xs font-bold text-[#5140e8] hover:bg-[#f7f6ff]"
                      >
                        View library →
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right Column */}
                <div className="space-y-[18px]">
                  <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-5 shadow-[0_8px_24px_rgba(42,42,108,0.06)]">
                    <h2 className="text-[19px] font-bold text-[#111536] mb-1">Your AI team</h2>
                    <p className="text-xs text-[#65708f] mb-4">
                      Specialists collaborate sequentially on CPU to build and validate lessons.
                    </p>
                    <div className="grid gap-3">
                      {AI_TEAM.map((a) => (
                        <div
                          key={a.name}
                          className="grid grid-cols-[24px_1fr_auto] items-start gap-2.5"
                        >
                          <div className="grid h-[22px] w-[22px] place-items-center rounded-full bg-[#e0f6e9] text-xs font-extrabold text-[#169b62]">
                            ✓
                          </div>
                          <div>
                            <b className="text-xs text-[#111536]">{a.name}</b>
                            <small className="block text-[11px] text-[#65708f]">{a.desc}</small>
                          </div>
                          <span className="rounded-full bg-[#eeebff] px-2 py-0.5 text-[10px] font-bold text-[#4c3bd3]">
                            Ready
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div
                    className="rounded-[17px] p-5 text-white shadow-[0_8px_24px_rgba(42,42,108,0.14)]"
                    style={{ background: "linear-gradient(135deg, #3529a5, #7464ff)" }}
                  >
                    <h2 className="text-[19px] font-bold text-white">Teach on Glass Board</h2>
                    <p className="mt-1.5 text-xs text-[#e4e0ff]">
                      Use your phone as an infinite-scroll paper pad while your laptop overlays strokes on your webcam.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <span className="rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-bold">
                        Phone Pad
                      </span>
                      <span className="rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-bold">
                        Webcam Overlay
                      </span>
                      <span className="rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-bold">
                        WebM Export
                      </span>
                    </div>
                    <Link
                      href="/studio"
                      className="mt-4 inline-block rounded-[11px] bg-white px-4 py-2.5 text-xs font-bold text-[#4032c6] hover:bg-[#f7f6ff]"
                    >
                      Open Glass Board Studio →
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── VIEW 2: MY LESSONS ─────────────────────────────────── */}
          {view === "lessons" && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#5140e8]">
                    Your library
                  </div>
                  <h1 className="mt-1 text-3xl font-extrabold text-[#111536]">My lessons</h1>
                  <p className="mt-1 text-[15px] text-[#65708f]">
                    Find, review, export, or teach your generated lesson plans.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setView("create")}
                  className="rounded-[11px] bg-[#5140e8] px-4 py-2.5 text-sm font-bold text-white shadow-[0_5px_12px_rgba(81,64,232,0.18)] hover:bg-[#3e30c8]"
                >
                  ＋ Create lesson
                </button>
              </div>

              <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-5 shadow-[0_8px_24px_rgba(42,42,108,0.06)]">
                <div className="flex flex-wrap gap-2.5 mb-4">
                  <input
                    value={lessonSearch}
                    onChange={(e) => setLessonSearch(e.target.value)}
                    placeholder="Search lessons…"
                    className="flex-1 min-w-[200px] rounded-[10px] border border-[#e4e7f7] px-3 py-2 text-sm outline-none focus:border-[#5140e8]"
                  />
                  <select
                    value={subjectFilter}
                    onChange={(e) => setSubjectFilter(e.target.value)}
                    className="rounded-[10px] border border-[#e4e7f7] px-3 py-2 text-sm outline-none focus:border-[#5140e8]"
                  >
                    <option value="All">All subjects</option>
                    <option value="Science">Science</option>
                    <option value="Mathematics">Mathematics</option>
                    <option value="English">English</option>
                  </select>
                </div>

                {!user ? (
                  <div className="py-10 text-center text-sm text-[#65708f]">
                    <p>Sign in to view your saved lessons.</p>
                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(true)}
                      className="mt-3 rounded-[10px] bg-[#5140e8] px-4 py-2 text-xs font-bold text-white"
                    >
                      Sign In
                    </button>
                  </div>
                ) : filteredLessons.length === 0 ? (
                  <div className="py-10 text-center text-sm text-[#65708f]">
                    No lessons match your search.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse min-w-[580px]">
                      <thead>
                        <tr className="border-b border-[#edf0fa] text-xs font-bold text-[#65708f]">
                          <th className="py-3 px-2 text-left">Lesson title</th>
                          <th className="py-3 px-2 text-left">Subject</th>
                          <th className="py-3 px-2 text-left">Grade</th>
                          <th className="py-3 px-2 text-left">Duration</th>
                          <th className="py-3 px-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredLessons.map((l) => (
                          <tr key={l.id} className="border-b border-[#edf0fa] text-[13px]">
                            <td className="py-3 px-2">
                              <div className="flex items-center gap-2.5 font-bold text-[#111536]">
                                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-[#e9edff] text-lg">
                                  {subjectEmoji(l.subject)}
                                </span>
                                <span>{l.title}</span>
                              </div>
                            </td>
                            <td className="py-3 px-2 text-[#3d4667]">{l.subject || "—"}</td>
                            <td className="py-3 px-2 text-[#3d4667]">Gr {l.grade || "—"}</td>
                            <td className="py-3 px-2 text-[#3d4667]">
                              {l.duration_minutes || 60} min
                            </td>
                            <td className="py-3 px-2 text-right">
                              <div className="inline-flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => loadPastLesson(l.id)}
                                  className="rounded-[9px] border border-[#d9d5ff] bg-white px-2.5 py-1 text-xs font-bold text-[#5140e8] hover:bg-[#f7f6ff]"
                                >
                                  Open
                                </button>
                                <Link
                                  href={`/studio?lessonId=${l.id}`}
                                  className="rounded-[9px] border border-[#e4e7f7] px-2.5 py-1 text-xs font-semibold text-[#111536] hover:bg-[#f7f8ff]"
                                >
                                  Teach
                                </Link>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── VIEW 3: CREATE LESSON ──────────────────────────────── */}
          {view === "create" && (
            <LessonForm
              token={sessionToken}
              initialPrompt={templatePrompt}
              onAutoAuth={handleAuthenticated}
              onStarted={handleStarted}
              onCancel={() => setView("dashboard")}
            />
          )}

          {/* ── VIEW 4: GENERATION PROGRESS ────────────────────────── */}
          {view === "generation" && currentGen && sessionToken && (
            <AgentPipelineTracker
              token={sessionToken}
              generationId={currentGen.generation_id}
              lessonId={currentGen.lesson_id}
              onCompleted={handleCompleted}
              onError={handlePipelineError}
            />
          )}

          {/* ── VIEW 5: LESSON WORKSPACE (EDITOR / PREVIEW) ────────── */}
          {view === "viewer" && activeLesson && (
            <LessonViewer
              version={activeLesson}
              versions={activeVersions}
              lessonId={activeLessonId || undefined}
              token={sessionToken || undefined}
              onSelectVersion={(v) => setActiveLesson(v)}
              onVersionCreated={(v) => {
                setActiveLesson(v);
                setActiveVersions((prev) => [v, ...prev]);
                notify(`Updated section saved as v${v.version}!`);
              }}
              onRegenerated={(resp) => {
                setCurrentGen(resp);
                setActiveLesson(null);
                setView("generation");
              }}
              onLessonUpdated={() => sessionToken && refreshLessons(sessionToken)}
              onReset={() => {
                setActiveLesson(null);
                setView("create");
              }}
            />
          )}

          {/* ── VIEW 6: TEMPLATES ──────────────────────────────────── */}
          {view === "templates" && (
            <div className="space-y-5">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#5140e8]">
                  Reusable starting points
                </div>
                <h1 className="mt-1 text-3xl font-extrabold text-[#111536]">Lesson templates</h1>
                <p className="mt-1 text-[15px] text-[#65708f]">
                  Choose a structure and customise it for your learners.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {TEMPLATES.map((tpl) => (
                  <div
                    key={tpl.title}
                    className="rounded-[17px] border border-[#e4e7f7] bg-white p-5 shadow-[0_8px_24px_rgba(42,42,108,0.06)] flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="grid h-10 w-10 place-items-center rounded-[10px] bg-[#e9edff] text-xl">
                        {tpl.emoji}
                      </div>
                      <h3 className="mt-3 text-base font-bold text-[#111536]">{tpl.title}</h3>
                      <p className="mt-1 text-xs text-[#65708f]">{tpl.desc}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTemplatePrompt(tpl.prompt);
                        setView("create");
                        notify(`Loaded "${tpl.title}" template.`);
                      }}
                      className="self-start rounded-[9px] border border-[#d9d5ff] bg-white px-3 py-1.5 text-xs font-bold text-[#5140e8] hover:bg-[#f7f6ff]"
                    >
                      Use template →
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── VIEW 7: CURRICULUM LIBRARY ─────────────────────────── */}
          {view === "curriculum" && (
            <div className="space-y-5">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#5140e8]">
                  Evidence library
                </div>
                <h1 className="mt-1 text-3xl font-extrabold text-[#111536]">
                  Curriculum library
                </h1>
                <p className="mt-1 text-[15px] text-[#65708f]">
                  Configured standards frameworks and hybrid RAG grounding.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-[1.7fr_0.8fr] gap-[18px]">
                <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-5 shadow-[0_8px_24px_rgba(42,42,108,0.06)] divide-y divide-[#edf0fa]">
                  <div className="flex items-center justify-between pb-3">
                    <h2 className="text-[19px] font-bold text-[#111536]">
                      Ingested knowledge sources
                    </h2>
                    <span className="rounded-full bg-[#eeebff] px-2.5 py-1 text-[11px] font-bold text-[#4c3bd3]">
                      {curriculum?.total_chunks ?? 0} chunks
                    </span>
                  </div>
                  {curriculum?.sources?.length ? (
                    curriculum.sources.map((src) => (
                      <div key={src.source} className="py-3.5 flex items-center justify-between">
                        <div>
                          <b className="text-sm text-[#111536]">{src.source}</b>
                          <p className="text-xs text-[#65708f]">Indexed in PostgreSQL + pgvector</p>
                        </div>
                        <span className="rounded-full bg-[#e0f6e9] px-2.5 py-1 text-[11px] font-bold text-[#087c4c]">
                          {src.chunks} chunks
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="py-6 text-xs text-[#65708f]">
                      No curriculum chunks ingested yet. Run <code className="font-mono">make ingest</code> to index NERDC & seed standards.
                    </div>
                  )}
                </div>

                <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-5 shadow-[0_8px_24px_rgba(42,42,108,0.06)] h-fit">
                  <h2 className="text-[19px] font-bold text-[#111536] mb-3">Evidence quality</h2>
                  <div className="divide-y divide-[#edf0fa] text-xs">
                    <div className="flex justify-between py-2.5">
                      <span className="text-[#65708f]">Embedding model</span>
                      <b>{curriculum?.embedding_model || "all-minilm-l6-v2"}</b>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <span className="text-[#65708f]">Hybrid RAG</span>
                      <b>{curriculum?.rag_enabled ? "Enabled" : "Disabled"}</b>
                    </div>
                    <div className="flex justify-between py-2.5">
                      <span className="text-[#65708f]">Retrieval mode</span>
                      <b>Dense + FTS (RRF)</b>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── VIEW 8: AI ACTIVITY ────────────────────────────────── */}
          {view === "activity" && (
            <div className="space-y-5">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#5140e8]">
                  Transparency & observability
                </div>
                <h1 className="mt-1 text-3xl font-extrabold text-[#111536]">AI activity</h1>
                <p className="mt-1 text-[15px] text-[#65708f]">
                  Inspect agent pipeline configuration and active generation runs.
                </p>
              </div>
              <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-5 shadow-[0_8px_24px_rgba(42,42,108,0.06)] flex items-center justify-between flex-wrap gap-3">
                <div>
                  <h2 className="text-[19px] font-bold text-[#111536]">
                    {currentGen ? "Active generation running" : "Ready for next generation"}
                  </h2>
                  <p className="text-xs text-[#65708f] mt-1">
                    Provider: {health?.llmProvider || "openai_compat"} · Model:{" "}
                    {health?.llmModel || "qwen2.5-1.5b"} (CPU sequential harness)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setView(currentGen ? "generation" : "create")}
                  className="rounded-[11px] bg-[#5140e8] px-4 py-2 text-xs font-bold text-white"
                >
                  {currentGen ? "Open live workflow →" : "＋ Start new generation"}
                </button>
              </div>

              {generations.length > 0 && (
                <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-5 shadow-[0_8px_24px_rgba(42,42,108,0.06)]">
                  <h2 className="text-[19px] font-bold text-[#111536] mb-3">Recent generation runs</h2>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse min-w-[540px]">
                      <thead>
                        <tr className="border-b border-[#edf0fa] text-xs font-bold text-[#65708f]">
                          <th className="py-2.5 px-2 text-left">Lesson</th>
                          <th className="py-2.5 px-2 text-left">Status</th>
                          <th className="py-2.5 px-2 text-left">Revisions</th>
                          <th className="py-2.5 px-2 text-left">Score</th>
                        </tr>
                      </thead>
                      <tbody>
                        {generations.map((g) => (
                          <tr key={g.id} className="border-b border-[#edf0fa] text-xs">
                            <td className="py-2.5 px-2 font-semibold text-[#111536]">
                              {g.lesson_title || g.lesson_id.slice(0, 8)}
                            </td>
                            <td className="py-2.5 px-2">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                  g.status === "completed"
                                    ? "bg-[#e0f6e9] text-[#087c4c]"
                                    : g.status === "failed"
                                    ? "bg-[#ffe7ec] text-[#b62745]"
                                    : "bg-[#fff1d6] text-[#946000]"
                                }`}
                              >
                                {g.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-2 font-mono">{g.revision}</td>
                            <td className="py-2.5 px-2 font-mono">
                              {g.quality_score != null ? `${Math.round(g.quality_score * 100)}%` : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── VIEW 9: SETTINGS ───────────────────────────────────── */}
          {view === "settings" && (
            <div className="space-y-5">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#5140e8]">
                  Workspace preferences
                </div>
                <h1 className="mt-1 text-3xl font-extrabold text-[#111536]">Settings</h1>
                <p className="mt-1 text-[15px] text-[#65708f]">
                  Your educator profile and local AI engine status.
                </p>
              </div>
              <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-5 shadow-[0_8px_24px_rgba(42,42,108,0.06)] max-w-xl space-y-3 text-sm">
                <div>
                  <span className="text-xs font-bold text-[#65708f]">Name</span>
                  <div className="font-bold text-[#111536]">
                    {user?.full_name || "Not signed in"}
                  </div>
                </div>
                <div>
                  <span className="text-xs font-bold text-[#65708f]">Email</span>
                  <div className="font-bold text-[#111536]">{user?.email || "—"}</div>
                </div>
                <div>
                  <span className="text-xs font-bold text-[#65708f]">LLM Backend</span>
                  <div className="font-mono text-xs text-[#5140e8]">
                    {health?.llmEnabled
                      ? `${health.llmProvider} · ${health.llmModel}`
                      : "Deterministic fallback mode"}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Toast */}
      <div
        role="status"
        aria-live="polite"
        className={`fixed right-5 bottom-5 z-50 rounded-[12px] bg-[#171b45] px-4 py-3 text-xs font-semibold text-white shadow-lg transition-all duration-200 ${
          toast ? "opacity-100 translate-y-0" : "opacity-0 translate-y-2 pointer-events-none"
        }`}
      >
        {toast}
      </div>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
