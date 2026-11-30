"use client";

import React, { useState } from "react";
import {
  generateLesson,
  getMe,
  login,
  register,
  type GenerateResponse,
  type LessonRequest,
  type UserProfile,
} from "@/lib/api";
import { BookOpenIcon, ClockIcon, SparklesIcon, UsersIcon } from "./Icons";

interface Props {
  token?: string | null;
  onAutoAuth?: (token: string, user: UserProfile) => void;
  onStarted: (token: string, response: GenerateResponse) => void;
}

interface Preset {
  title: string;
  tag: string;
  grade: string;
  subject: string;
  topic: string;
  duration: number;
  standards: string;
  strategy: string;
  profiles: string;
  assessmentType: string;
}

const PRESETS: Preset[] = [
  {
    title: "Earth Systems & Water Cycle",
    tag: "Grade 5 · Science",
    grade: "5",
    subject: "Science",
    topic: "Earth Systems & Water Cycle",
    duration: 60,
    standards: "NGSS 5-ESS2-1",
    strategy: "Inquiry-based 5E Model",
    profiles: "ELL, Gifted",
    assessmentType: "Formative + Exit Ticket",
  },
  {
    title: "Linear Equations & Slope",
    tag: "Grade 8 · Math",
    grade: "8",
    subject: "Mathematics",
    topic: "Linear Equations & Slope",
    duration: 45,
    standards: "CCSS.MATH.8.EE.B.5",
    strategy: "Worked Examples & Peer Problem Solving",
    profiles: "IEP (Visual Learner), General",
    assessmentType: "Diagnostic Warm-up + Mid-check Quiz",
  },
  {
    title: "Rhetorical Devices & Persuasion",
    tag: "Grade 10 · ELA",
    grade: "10",
    subject: "English Language Arts",
    topic: "Rhetorical Devices & Persuasive Writing",
    duration: 60,
    standards: "CCSS.ELA-LITERACY.RI.9-10.6",
    strategy: "Socratic Seminar & Textual Annotation",
    profiles: "ELL, Gifted",
    assessmentType: "Peer Feedback Rubric",
  },
];

const QUICK_DURATIONS = [30, 45, 60, 90];
const PROFILE_SUGGESTIONS = ["ELL", "IEP", "Gifted", "Visual Learner", "Early Finishers"];

const FIELD =
  "w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 transition focus:border-forge-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-forge-500/15";
const LABEL = "block text-[11px] font-bold text-slate-600 mb-1.5 uppercase tracking-wider";

export default function LessonForm({ token, onAutoAuth, onStarted }: Props) {
  const [grade, setGrade] = useState("5");
  const [subject, setSubject] = useState("Science");
  const [topic, setTopic] = useState("Earth Systems & Water Cycle");
  const [duration, setDuration] = useState(60);
  const [standards, setStandards] = useState("NGSS 5-ESS2-1");
  const [strategy, setStrategy] = useState("Inquiry-based 5E Model");
  const [profiles, setProfiles] = useState("ELL, Gifted");
  const [assessmentType, setAssessmentType] = useState("Formative + Exit Ticket");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyPreset = (p: Preset) => {
    setGrade(p.grade);
    setSubject(p.subject);
    setTopic(p.topic);
    setDuration(p.duration);
    setStandards(p.standards);
    setStrategy(p.strategy);
    setProfiles(p.profiles);
    setAssessmentType(p.assessmentType);
  };

  const csv = (s: string) =>
    s.split(",").map((x) => x.trim()).filter(Boolean);

  const toggleProfileChip = (chip: string) => {
    const current = csv(profiles);
    const exists = current.some((p) => p.toLowerCase() === chip.toLowerCase());
    if (exists) {
      setProfiles(
        current.filter((p) => p.toLowerCase() !== chip.toLowerCase()).join(", "),
      );
    } else {
      setProfiles([...current, chip].join(", "));
    }
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      let activeToken = token;
      if (!activeToken) {
        const demoEmail = "teacher@example.com";
        const demoPass = "changeme-please";
        await register(demoEmail, demoPass, "Demo Educator");
        activeToken = await login(demoEmail, demoPass);
        const profile = await getMe(activeToken);
        onAutoAuth?.(activeToken, profile);
      }

      const req: LessonRequest = {
        grade,
        subject,
        topic,
        duration_minutes: Number(duration),
        standards: csv(standards),
        instructional_strategy: strategy || null,
        learner_profiles: csv(profiles),
        assessment_type: assessmentType || null,
      };

      const resp = await generateLesson(activeToken, req);
      onStarted(activeToken, resp);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  const standardsList = csv(standards);
  const profilesList = csv(profiles);

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      {/* Left: Guided Brief Composer */}
      <form onSubmit={onSubmit} className="lg:col-span-8 space-y-6">
        {/* Preset Cards */}
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <SparklesIcon className="h-3.5 w-3.5 text-forge-600" />
              Quick Curriculum Templates
            </span>
            <span className="text-[11px] text-slate-400">1-click prefill</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {PRESETS.map((p, i) => {
              const selected = topic === p.topic && grade === p.grade;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className={`rounded-xl border p-3 text-left transition ${
                    selected
                      ? "border-forge-400 bg-forge-50/70 ring-1 ring-forge-400/30"
                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70"
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-forge-600">
                    {p.tag}
                  </div>
                  <div className="mt-0.5 text-xs font-bold text-slate-900 line-clamp-1">
                    {p.title}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Section 1: Core Scope */}
        <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="text-sm font-bold text-slate-900">1. Core Curriculum Scope</h3>
            <span className="text-[11px] font-mono text-slate-400">Required</span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={LABEL}>Grade Level</label>
              <input
                className={FIELD}
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                placeholder="e.g. 5, 8th Grade, High School"
                required
              />
            </div>
            <div>
              <label className={LABEL}>Subject / Discipline</label>
              <input
                className={FIELD}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Science, Mathematics, World History"
                required
              />
            </div>
            <div className="sm:col-span-2">
              <label className={LABEL}>Lesson Topic & Focus</label>
              <input
                className={FIELD}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Earth Systems, Photosynthesis, Quadratic Equations"
                required
              />
            </div>

            <div>
              <label className={LABEL}>Duration (Minutes)</label>
              <div className="flex items-center gap-2">
                <input
                  className={FIELD}
                  type="number"
                  min={15}
                  max={360}
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  required
                />
                <div className="flex gap-1 shrink-0">
                  {QUICK_DURATIONS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDuration(d)}
                      className={`rounded-lg border px-2 py-2 text-xs font-semibold transition ${
                        duration === d
                          ? "border-forge-500 bg-forge-50 text-forge-700"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {d}m
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className={LABEL}>Target Standards (Codes)</label>
              <input
                className={FIELD}
                value={standards}
                onChange={(e) => setStandards(e.target.value)}
                placeholder="e.g. NGSS 5-ESS2-1, CCSS.MATH.8.EE.B.5"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Pedagogy & Inclusion */}
        <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="text-sm font-bold text-slate-900">2. Pedagogy & Inclusion</h3>
            <span className="text-[11px] font-mono text-slate-400">Adaptive</span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={LABEL}>Instructional Strategy</label>
              <input
                className={FIELD}
                value={strategy}
                onChange={(e) => setStrategy(e.target.value)}
                placeholder="e.g. Inquiry-based 5E Model, Socratic"
              />
            </div>
            <div>
              <label className={LABEL}>Assessment Measures</label>
              <input
                className={FIELD}
                value={assessmentType}
                onChange={(e) => setAssessmentType(e.target.value)}
                placeholder="e.g. Formative + Exit Ticket, Rubric"
              />
            </div>

            <div className="sm:col-span-2 space-y-2">
              <label className={LABEL}>Learner Profiles & Accommodations</label>
              <div className="flex flex-wrap gap-1.5">
                {PROFILE_SUGGESTIONS.map((chip) => {
                  const active = profilesList.some(
                    (p) => p.toLowerCase() === chip.toLowerCase(),
                  );
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => toggleProfileChip(chip)}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                        active
                          ? "border-emerald-400 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {active ? "✓ " : "+ "}
                      {chip}
                    </button>
                  );
                })}
              </div>
              <input
                className={FIELD}
                value={profiles}
                onChange={(e) => setProfiles(e.target.value)}
                placeholder="Comma-separated profiles (e.g. ELL, IEP, Gifted)"
              />
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            <span className="font-bold">Error: </span>
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-forge-600 via-forge-700 to-indigo-700 py-3.5 px-6 text-sm font-semibold text-white shadow-md shadow-forge-500/20 transition hover:from-forge-700 hover:to-indigo-800 hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-60"
        >
          <SparklesIcon className="h-5 w-5" />
          {busy ? "Queuing LangGraph Pipeline…" : "Forge Standards-Aligned Lesson Plan"}
        </button>
      </form>

      {/* Right: Live Blueprint Preview */}
      <aside className="lg:col-span-4">
        <div className="sticky top-20 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Live Blueprint
            </span>
            <span className="rounded-full bg-forge-50 border border-forge-200 px-2.5 py-0.5 text-[10px] font-bold text-forge-700">
              Sequential CPU Harness
            </span>
          </div>

          <div>
            <div className="flex flex-wrap gap-1.5 mb-2.5">
              <span className="rounded-full bg-forge-50 border border-forge-200 px-2.5 py-0.5 text-[11px] font-semibold text-forge-700">
                Grade {grade || "—"}
              </span>
              <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                {subject || "Subject"}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                <ClockIcon className="h-3 w-3" />
                {duration || 0}m
              </span>
            </div>
            <h4 className="text-base font-extrabold text-slate-900 leading-snug">
              {topic || "Untitled Lesson Topic"}
            </h4>
            {strategy && (
              <p className="mt-1.5 text-xs text-slate-600">
                Strategy: <span className="font-semibold text-slate-800">{strategy}</span>
              </p>
            )}
          </div>

          {/* Estimated 5E Pacing Split */}
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              5E Pacing Estimate
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100 gap-0.5">
              <div className="bg-forge-500 w-[15%]" title="Engage" />
              <div className="bg-amber-400 w-[25%]" title="Explore" />
              <div className="bg-indigo-700 w-[25%]" title="Explain" />
              <div className="bg-emerald-500 w-[20%]" title="Elaborate" />
              <div className="bg-slate-400 w-[15%]" title="Evaluate" />
            </div>
            <div className="flex justify-between text-[10px] font-mono text-slate-400">
              <span>Engage</span>
              <span>Explore</span>
              <span>Explain</span>
              <span>Elaborate</span>
              <span>Evaluate</span>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <BookOpenIcon className="h-3.5 w-3.5 text-forge-600" />
              Standards ({standardsList.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {standardsList.length > 0 ? (
                standardsList.map((s, idx) => (
                  <span
                    key={idx}
                    className="rounded-md bg-slate-50 border border-slate-200 px-2 py-0.5 font-mono text-[11px] text-slate-700"
                  >
                    {s}
                  </span>
                ))
              ) : (
                <span className="text-xs text-slate-400 italic">None specified</span>
              )}
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <UsersIcon className="h-3.5 w-3.5 text-emerald-600" />
              Learner Profiles ({profilesList.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {profilesList.length > 0 ? (
                profilesList.map((p, idx) => (
                  <span
                    key={idx}
                    className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800"
                  >
                    {p}
                  </span>
                ))
              ) : (
                <span className="text-xs text-slate-400 italic">General classroom</span>
              )}
            </div>
          </div>

          {assessmentType && (
            <div className="border-t border-slate-100 pt-3 text-xs text-slate-600">
              <span className="font-semibold text-slate-700">Assessment: </span>
              {assessmentType}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
