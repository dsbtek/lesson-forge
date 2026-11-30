"use client";

import React, { useEffect, useState } from "react";
import {
  generateLesson,
  getMe,
  login,
  register,
  type GenerateResponse,
  type LessonRequest,
  type UserProfile,
} from "@/lib/api";

interface Props {
  token?: string | null;
  initialPrompt?: string;
  onAutoAuth?: (token: string, user: UserProfile) => void;
  onStarted: (token: string, response: GenerateResponse) => void;
  onCancel?: () => void;
}

const ASSESSMENT_OPTIONS = [
  "Formative checks",
  "Exit ticket",
  "Performance task",
  "Rubric",
];

const PROFILE_OPTIONS = [
  { id: "ELL", label: "English language learners (ELL)" },
  { id: "IEP", label: "IEP / learning support" },
  { id: "Gifted", label: "Advanced / gifted extension" },
  { id: "Struggling", label: "Struggling learners" },
];

const INPUT_CLS =
  "w-full rounded-[10px] border border-[#dfe3f4] bg-white px-3 py-[11px] text-sm text-[#111536] outline-none transition focus:border-[#5140e8] focus:ring-3 focus:ring-[#5140e8]/10";

export default function LessonForm({
  token,
  initialPrompt,
  onAutoAuth,
  onStarted,
  onCancel,
}: Props) {
  const [requestText, setRequestText] = useState(
    initialPrompt ||
      "Create a 60-minute Grade 5 science lesson on Earth's systems using inquiry-based learning, aligned with NGSS, with support for ELL learners and an extension for gifted students.",
  );
  const [topic, setTopic] = useState("Investigating Earth's Systems");
  const [strategy, setStrategy] = useState("Inquiry-based learning");
  const [assessments, setAssessments] = useState<string[]>([
    "Formative checks",
    "Exit ticket",
  ]);
  const [grade, setGrade] = useState("5");
  const [subject, setSubject] = useState("Science");
  const [standards, setStandards] = useState("NGSS 5-ESS2-1");
  const [duration, setDuration] = useState(60);
  const [profiles, setProfiles] = useState<string[]>(["ELL", "Gifted"]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialPrompt) {
      setRequestText(initialPrompt);
    }
  }, [initialPrompt]);

  const toggleAssessment = (val: string) => {
    setAssessments((prev) =>
      prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val],
    );
  };

  const toggleProfile = (id: string) => {
    setProfiles((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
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

      const stdList = standards
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);

      const req: LessonRequest = {
        grade,
        subject,
        topic: topic.trim() || requestText.slice(0, 80),
        duration_minutes: Number(duration),
        standards: stdList,
        instructional_strategy: strategy || null,
        learner_profiles: profiles,
        assessment_type: assessments.join(" + ") || null,
      };

      const resp = await generateLesson(activeToken, req);
      onStarted(activeToken, resp);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      {/* Header matching lessonforge_ui_flows.html */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#5140e8]">
            Lesson builder
          </div>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-[#111536]">
            Create a new lesson
          </h1>
          <p className="mt-1 text-[15px] text-[#65708f]">
            Describe what you want to teach. Your AI agents will handle the research, design, and review.
          </p>
        </div>
        <span className="inline-flex items-center rounded-full bg-[#eeebff] px-3 py-1.5 text-[11px] font-bold text-[#4c3bd3]">
          Step 1 of 2 · Requirements
        </span>
      </div>

      <div className="grid grid-cols-1 gap-[18px] lg:grid-cols-[1.4fr_0.8fr]">
        {/* Left Card: Lesson request */}
        <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-5 shadow-[0_8px_24px_rgba(42,42,108,0.06)] space-y-4">
          <h2 className="text-[19px] font-bold text-[#111536]">Lesson request</h2>

          <div className="grid gap-1.5">
            <label htmlFor="request" className="text-xs font-bold text-[#111536]">
              What would you like to teach? *
            </label>
            <textarea
              id="request"
              required
              maxLength={1000}
              value={requestText}
              onChange={(e) => setRequestText(e.target.value)}
              className={`${INPUT_CLS} min-h-[140px] resize-y`}
            />
            <div className="flex items-center justify-between text-xs text-[#65708f]">
              <span>Natural language works best. Add any special teaching requirements.</span>
              <span className="font-mono">{requestText.length} / 1000</span>
            </div>
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="topic" className="text-xs font-bold text-[#111536]">
              Lesson title / topic
            </label>
            <input
              id="topic"
              required
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className={INPUT_CLS}
            />
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="strategy" className="text-xs font-bold text-[#111536]">
              Learning strategy
            </label>
            <select
              id="strategy"
              value={strategy}
              onChange={(e) => setStrategy(e.target.value)}
              className={INPUT_CLS}
            >
              <option>Inquiry-based learning</option>
              <option>Project-based learning</option>
              <option>Direct instruction</option>
              <option>Collaborative learning</option>
              <option>Flipped classroom</option>
            </select>
          </div>

          <div className="grid gap-2">
            <span className="text-xs font-bold text-[#111536]">Assessment types</span>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {ASSESSMENT_OPTIONS.map((opt) => (
                <label
                  key={opt}
                  className="flex items-center gap-2 text-[13px] text-[#111536] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={assessments.includes(opt)}
                    onChange={() => toggleAssessment(opt)}
                    className="accent-[#5140e8] h-4 w-4 rounded"
                  />
                  <span>{opt}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Right Card: Lesson settings */}
        <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-5 shadow-[0_8px_24px_rgba(42,42,108,0.06)] space-y-4 h-fit">
          <h2 className="text-[19px] font-bold text-[#111536]">Lesson settings</h2>

          <div className="grid gap-1.5">
            <label htmlFor="grade" className="text-xs font-bold text-[#111536]">
              Grade level
            </label>
            <select
              id="grade"
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              className={INPUT_CLS}
            >
              <option value="3">Grade 3</option>
              <option value="4">Grade 4</option>
              <option value="5">Grade 5</option>
              <option value="6">Grade 6</option>
              <option value="7">Grade 7</option>
              <option value="8">Grade 8</option>
              <option value="10">Grade 10</option>
              <option value="Secondary">Secondary</option>
            </select>
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="subject" className="text-xs font-bold text-[#111536]">
              Subject
            </label>
            <select
              id="subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className={INPUT_CLS}
            >
              <option>Science</option>
              <option>Mathematics</option>
              <option>English</option>
              <option>Social Studies</option>
              <option>Computer Science</option>
              <option>Arabic</option>
            </select>
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="standards" className="text-xs font-bold text-[#111536]">
              Standards / framework codes
            </label>
            <input
              id="standards"
              value={standards}
              onChange={(e) => setStandards(e.target.value)}
              placeholder="e.g. NGSS 5-ESS2-1, CCSS.MATH.8.EE.B.5"
              className={INPUT_CLS}
            />
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="duration" className="text-xs font-bold text-[#111536]">
              Duration
            </label>
            <select
              id="duration"
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className={INPUT_CLS}
            >
              <option value={30}>30 minutes</option>
              <option value={45}>45 minutes</option>
              <option value={50}>50 minutes</option>
              <option value={60}>60 minutes</option>
              <option value={75}>75 minutes</option>
              <option value={90}>90 minutes</option>
            </select>
          </div>

          <div className="grid gap-2">
            <span className="text-xs font-bold text-[#111536]">Learner profiles</span>
            <div className="grid gap-2">
              {PROFILE_OPTIONS.map((p) => (
                <label
                  key={p.id}
                  className="flex items-center gap-2 text-[13px] text-[#111536] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={profiles.includes(p.id)}
                    onChange={() => toggleProfile(p.id)}
                    className="accent-[#5140e8] h-4 w-4 rounded"
                  />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="rounded-[12px] bg-[#f0efff] px-3.5 py-3 text-xs text-[#4436c7]">
            Your selected standards will be checked against retrieved evidence. Unsupported standards are flagged, not invented.
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-[12px] border border-[#ffd0d9] bg-[#ffe7ec] px-4 py-3 text-xs font-semibold text-[#b62745]">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="submit"
          disabled={busy}
          className="rounded-[11px] bg-[#5140e8] px-5 py-3 text-sm font-bold text-white shadow-[0_5px_12px_rgba(81,64,232,0.18)] transition hover:bg-[#3e30c8] disabled:opacity-60"
        >
          {busy ? "Queuing LangGraph Pipeline…" : "✦ Generate lesson plan →"}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-[11px] border border-[#e4e7f7] bg-white px-4 py-3 text-sm font-semibold text-[#111536] hover:bg-slate-50"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
