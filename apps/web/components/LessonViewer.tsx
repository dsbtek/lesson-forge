"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  createExport,
  getApiBase,
  regenerateSection,
  updateLesson,
  type GenerateResponse,
  type LessonVersion,
} from "@/lib/api";

interface Props {
  version: LessonVersion;
  versions?: LessonVersion[];
  lessonId?: string;
  token?: string;
  onSelectVersion?: (v: LessonVersion) => void;
  onRegenerated?: (resp: GenerateResponse) => void;
  onVersionCreated?: (v: LessonVersion) => void;
  onLessonUpdated?: () => void;
  onReset: () => void;
}

const SECTION_NAV = [
  "Overview",
  "Learning Objectives",
  "Standards Alignment",
  "Instructional Plan",
  "Differentiation",
  "Assessment",
  "Critic Audit",
] as const;

type SectionKey = (typeof SECTION_NAV)[number];

const TIMELINE_COLORS = [
  "bg-[#5140e8] text-white",
  "bg-[#f3a51b] text-white",
  "bg-[#3529a5] text-white",
  "bg-[#169b62] text-white",
  "bg-[#65708f] text-white",
];

export default function LessonViewer({
  version,
  versions = [],
  lessonId,
  token,
  onSelectVersion,
  onRegenerated,
  onVersionCreated,
  onLessonUpdated,
  onReset,
}: Props) {
  const [mode, setMode] = useState<"editor" | "preview">("editor");
  const [activeSection, setActiveSection] = useState<SectionKey>("Instructional Plan");
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [regenSectionId, setRegenSectionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const content = version.content;
  const [editingTitle, setEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(content.title || "");
  const [savingTitle, setSavingTitle] = useState(false);

  const score = content.review?.score ?? 0;
  const passed = content.review?.review_passed ?? true;
  const totalSectionMins =
    content.sections?.reduce((acc, s) => acc + (s.duration_minutes || 0), 0) ||
    content.duration_minutes ||
    60;

  const copyMarkdown = () => {
    let md = `# ${content.title || "Lesson Plan"}\n\n`;
    md += `**Subject:** ${content.subject} | **Grade:** ${content.grade} | **Duration:** ${content.duration_minutes} mins\n\n`;
    if (content.objectives?.length) {
      md += `## Learning Objectives\n` + content.objectives.map((o) => `- ${o.text}`).join("\n") + "\n\n";
    }
    if (content.sections?.length) {
      md += `## Lesson Plan\n`;
      content.sections.forEach((s, i) => {
        md += `### ${i + 1}. ${s.title} (${s.duration_minutes} min)\n`;
        s.teacher_actions?.forEach((a) => (md += `- Teacher: ${a}\n`));
        s.student_actions?.forEach((a) => (md += `- Student: ${a}\n`));
      });
    }
    navigator.clipboard.writeText(md);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  const handleExport = async (format: "markdown" | "pdf" | "json") => {
    if (!token || !lessonId) {
      copyMarkdown();
      return;
    }
    setExporting(format);
    setActionError(null);
    try {
      const res = await createExport(token, lessonId, format, version.id);
      if (res.storage_url) {
        const resp = await fetch(`${getApiBase()}${res.storage_url}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!resp.ok) throw new Error(`Export download failed (${resp.status})`);
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `lesson_${format === "pdf" ? "printable.html" : format === "markdown" ? "plan.md" : "plan.json"}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setExporting(null);
    }
  };

  const handleSaveTitle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !lessonId || !draftTitle.trim()) return;
    setSavingTitle(true);
    setActionError(null);
    try {
      await updateLesson(token, lessonId, { title: draftTitle.trim() });
      content.title = draftTitle.trim();
      setEditingTitle(false);
      onLessonUpdated?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingTitle(false);
    }
  };

  const handleRegenerateSection = async (sectionId: string) => {
    if (!token || !lessonId) return;
    setRegenSectionId(sectionId);
    setActionError(null);
    try {
      const resp = await regenerateSection(token, lessonId, sectionId);
      if ("content" in resp) {
        onVersionCreated?.(resp);
      } else {
        onRegenerated?.(resp);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setRegenSectionId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header matching #view-editor */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#5140e8]">
            Lesson workspace
          </div>

          {editingTitle ? (
            <form onSubmit={handleSaveTitle} className="mt-1 flex items-center gap-2 no-print">
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                className="rounded-[10px] border border-[#5140e8] px-3 py-1.5 text-xl font-extrabold text-[#111536] outline-none"
                autoFocus
              />
              <button
                type="submit"
                disabled={savingTitle}
                className="rounded-[10px] bg-[#5140e8] px-3 py-1.5 text-xs font-bold text-white"
              >
                {savingTitle ? "Saving…" : "Save"}
              </button>
              <button
                type="button"
                onClick={() => setEditingTitle(false)}
                className="rounded-[10px] border border-[#e4e7f7] bg-white px-3 py-1.5 text-xs font-semibold text-[#65708f]"
              >
                Cancel
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-2.5">
              <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111536]">
                {content.title || "Curriculum Lesson Plan"}
              </h1>
              {token && lessonId && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftTitle(content.title || "");
                    setEditingTitle(true);
                  }}
                  className="no-print rounded-lg border border-[#e4e7f7] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#65708f] hover:text-[#111536]"
                >
                  Rename
                </button>
              )}
            </div>
          )}

          <p className="mt-1 text-[14px] text-[#65708f]">
            Grade {content.grade} · {content.subject} · {content.duration_minutes} minutes · v
            {version.version}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <span className="inline-flex items-center rounded-full bg-[#e0f6e9] px-3 py-1 text-[11px] font-bold text-[#087c4c]">
            ✓ Score {Math.round(score * 100)}%
          </span>

          {versions.length > 1 && onSelectVersion && (
            <select
              aria-label="Lesson version"
              value={version.id}
              onChange={(e) => {
                const found = versions.find((v) => v.id === e.target.value);
                if (found) onSelectVersion(found);
              }}
              className="rounded-[10px] border border-[#e4e7f7] bg-white px-2.5 py-2 text-xs font-semibold text-[#111536]"
            >
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.version} ({v.status})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setMode(mode === "editor" ? "preview" : "editor")}
            className="rounded-[11px] border border-[#d9d5ff] bg-white px-3.5 py-2 text-xs font-bold text-[#5140e8] hover:bg-[#f7f6ff]"
          >
            {mode === "editor" ? "Full Preview" : "← Section Editor"}
          </button>

          <Link
            href={lessonId ? `/studio?lessonId=${lessonId}` : "/studio"}
            className="rounded-[11px] bg-[#171b45] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#5140e8] transition"
          >
            🎥 Teach on Glass Board
          </Link>

          <button
            type="button"
            onClick={() => handleExport("markdown")}
            disabled={exporting !== null}
            className="rounded-[11px] bg-[#5140e8] px-3.5 py-2 text-xs font-bold text-white shadow-[0_5px_12px_rgba(81,64,232,0.18)] hover:bg-[#3e30c8]"
          >
            {exporting === "markdown" ? "Exporting…" : "↓ Export .md"}
          </button>

          <button
            type="button"
            onClick={onReset}
            className="rounded-[11px] border border-[#e4e7f7] bg-white px-3 py-2 text-xs font-semibold text-[#65708f] hover:text-[#111536]"
          >
            ＋ New
          </button>
        </div>
      </div>

      {actionError && (
        <div className="rounded-[12px] border border-[#ffd0d9] bg-[#ffe7ec] p-3 text-xs text-[#b62745] no-print">
          {actionError}
        </div>
      )}

      {mode === "editor" ? (
        /* 3-Column Editor Grid matching #view-editor */
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[190px_minmax(0,1fr)_240px]">
          {/* Left: Plan Sections Nav */}
          <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-4 shadow-[0_8px_24px_rgba(42,42,108,0.06)] h-fit no-print">
            <h3 className="text-[15px] font-bold text-[#111536] mb-2.5">Plan sections</h3>
            <div className="grid gap-1">
              {SECTION_NAV.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setActiveSection(sec)}
                  className={`rounded-[9px] px-2.5 py-2 text-left text-xs transition ${
                    activeSection === sec
                      ? "bg-[#eeebff] text-[#5140e8] font-bold"
                      : "text-[#65708f] hover:bg-slate-50"
                  }`}
                >
                  {sec}
                </button>
              ))}
            </div>
          </div>

          {/* Center: Section Content */}
          <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-5 shadow-[0_8px_24px_rgba(42,42,108,0.06)] space-y-4">
            <div className="flex items-center justify-between border-b border-[#edf0fa] pb-3">
              <h2 className="text-[19px] font-bold text-[#111536]">{activeSection}</h2>
              <button
                type="button"
                onClick={copyMarkdown}
                className="rounded-[9px] border border-[#d9d5ff] bg-white px-3 py-1.5 text-xs font-bold text-[#5140e8] hover:bg-[#f7f6ff]"
              >
                {copied ? "✓ Copied MD" : "Copy Markdown"}
              </button>
            </div>

            {activeSection === "Overview" && (
              <div className="space-y-4 text-sm text-[#3d4667]">
                <p>
                  <strong>{content.title}</strong> is a {content.duration_minutes}-minute Grade{" "}
                  {content.grade} {content.subject} lesson covering {content.sections?.length || 0}{" "}
                  instructional phases.
                </p>
                {content.materials?.length > 0 && (
                  <div>
                    <h4 className="font-bold text-[#111536] mb-1.5">Materials & Resources</h4>
                    <ul className="list-disc pl-5 space-y-1">
                      {content.materials.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {content.vocabulary?.length > 0 && (
                  <div>
                    <h4 className="font-bold text-[#111536] mb-1.5">Key Vocabulary</h4>
                    <div className="flex flex-wrap gap-1.5">
                      {content.vocabulary.map((v, i) => (
                        <span
                          key={i}
                          className="rounded-full bg-[#eeebff] px-2.5 py-0.5 text-xs font-semibold text-[#4c3bd3]"
                        >
                          {v}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeSection === "Learning Objectives" && (
              <ul className="space-y-3">
                {content.objectives?.map((obj, i) => (
                  <li
                    key={obj.id || i}
                    className="flex items-start gap-3 rounded-[12px] border border-[#edf0fa] p-3 text-sm text-[#111536]"
                  >
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#eeebff] text-xs font-extrabold text-[#5140e8]">
                      {i + 1}
                    </span>
                    <span>{obj.text}</span>
                  </li>
                ))}
              </ul>
            )}

            {activeSection === "Standards Alignment" && (
              <div className="space-y-3">
                {content.standards?.map((std, i) => (
                  <div key={i} className="rounded-[12px] border border-[#e4e7f7] bg-[#f7f8ff] p-4">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-sm font-bold text-[#111536]">{std.code}</span>
                      <span className="rounded-full bg-[#e0f6e9] px-2.5 py-0.5 text-[11px] font-bold text-[#087c4c]">
                        Grounded
                      </span>
                    </div>
                    {std.description && (
                      <p className="mt-1.5 text-xs text-[#3d4667]">{std.description}</p>
                    )}
                    {std.evidence?.length > 0 && (
                      <p className="mt-2 text-xs text-[#65708f]">
                        <strong>Evidence:</strong> {std.evidence.join("; ")}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {activeSection === "Instructional Plan" && (
              <div className="space-y-4">
                {/* Proportional 5E Pacing Bar */}
                {content.sections?.length > 0 && (
                  <div className="flex h-8 w-full overflow-hidden rounded-[10px] gap-1">
                    {content.sections.map((sec, idx) => {
                      const pct = Math.max(
                        10,
                        Math.round(((sec.duration_minutes || 0) / totalSectionMins) * 100),
                      );
                      return (
                        <div
                          key={sec.id || idx}
                          style={{ width: `${pct}%` }}
                          className={`${TIMELINE_COLORS[idx % TIMELINE_COLORS.length]} flex items-center justify-between px-2 text-[11px] font-bold truncate`}
                          title={`${sec.title} (${sec.duration_minutes}m)`}
                        >
                          <span className="truncate">{sec.title}</span>
                          <span className="ml-1 font-mono opacity-85">{sec.duration_minutes}m</span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {content.sections?.map((sec, idx) => {
                  const secKey = sec.id || `sec-${idx}`;
                  return (
                    <div
                      key={secKey}
                      className="rounded-[14px] border border-[#e4e7f7] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="grid h-6 w-6 place-items-center rounded-full bg-[#5140e8] text-xs font-bold text-white">
                            {idx + 1}
                          </span>
                          <h4 className="font-bold text-[#111536]">{sec.title}</h4>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-[#eeebff] px-2.5 py-0.5 font-mono text-xs font-bold text-[#4c3bd3]">
                            {sec.duration_minutes} min
                          </span>
                          {token && lessonId && onRegenerated && (
                            <button
                              type="button"
                              disabled={regenSectionId !== null}
                              onClick={() => handleRegenerateSection(secKey)}
                              className="rounded-lg border border-[#e4e7f7] px-2 py-1 text-[11px] font-semibold text-[#65708f] hover:text-[#5140e8]"
                            >
                              {regenSectionId === secKey ? "Regenerating…" : "↻ Regenerate"}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2 text-xs">
                        <div className="rounded-[10px] bg-[#f7f8ff] p-3">
                          <div className="font-bold text-[#5140e8] mb-1">Teacher Actions</div>
                          <ul className="space-y-1 text-[#3d4667]">
                            {sec.teacher_actions?.map((a, i) => (
                              <li key={i}>• {a}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="rounded-[10px] bg-[#f2fbf7] p-3">
                          <div className="font-bold text-[#169b62] mb-1">Student Actions</div>
                          <ul className="space-y-1 text-[#3d4667]">
                            {sec.student_actions?.map((a, i) => (
                              <li key={i}>• {a}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {activeSection === "Differentiation" && (
              <div className="grid gap-3">
                {[
                  { title: "ELL Supports", items: content.differentiation?.ell, bg: "bg-[#f0efff]" },
                  { title: "IEP / Accommodations", items: content.differentiation?.iep, bg: "bg-[#fff8eb]" },
                  { title: "Gifted Extensions", items: content.differentiation?.gifted, bg: "bg-[#e0f6e9]/50" },
                ].map((grp) => (
                  <div key={grp.title} className={`rounded-[12px] ${grp.bg} p-4`}>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#111536] mb-2">
                      {grp.title}
                    </h4>
                    <ul className="space-y-1 text-sm text-[#3d4667]">
                      {grp.items?.length ? (
                        grp.items.map((x, i) => <li key={i}>• {x}</li>)
                      ) : (
                        <li className="italic text-[#65708f]">None specified for this profile.</li>
                      )}
                    </ul>
                  </div>
                ))}
              </div>
            )}

            {activeSection === "Assessment" && (
              <div className="space-y-3">
                {content.assessments?.map((ass, i) => (
                  <div key={ass.id || i} className="rounded-[12px] border border-[#e4e7f7] p-4 space-y-2">
                    <span className="rounded-full bg-[#eeebff] px-2.5 py-0.5 text-[11px] font-bold uppercase text-[#4c3bd3]">
                      {ass.type}
                    </span>
                    <ul className="space-y-1 text-sm text-[#111536]">
                      {ass.questions?.map((q, idx) => (
                        <li key={idx}>
                          <strong>Q{idx + 1}:</strong> {q}
                        </li>
                      ))}
                    </ul>
                    {ass.success_criteria?.length > 0 && (
                      <div className="pt-1 text-xs text-[#169b62]">
                        <strong>Success Criteria:</strong> {ass.success_criteria.join(" · ")}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {activeSection === "Critic Audit" && (
              <div className="space-y-3">
                <div className="rounded-[12px] bg-[#f0efff] p-3 text-xs font-semibold text-[#4436c7]">
                  Critic Score: {Math.round(score * 100)}% ·{" "}
                  {passed ? "Passed quality gate" : "Needs review"}
                </div>
                {content.review?.issues?.length ? (
                  content.review.issues.map((iss, i) => (
                    <div key={i} className="rounded-[12px] border border-[#e4e7f7] p-3 text-xs">
                      <span className="font-bold uppercase text-[#b62745] mr-2">
                        [{iss.severity}]
                      </span>
                      <span className="text-[#111536] font-semibold">{iss.issue}</span>
                      {iss.recommendation && (
                        <p className="mt-1 text-[#65708f]">{iss.recommendation}</p>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-[#169b62] font-semibold">
                    ✓ No pedagogical or alignment issues detected.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Right: Quality Check & Exports */}
          <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-4 shadow-[0_8px_24px_rgba(42,42,108,0.06)] h-fit space-y-3 no-print">
            <h3 className="text-[15px] font-bold text-[#111536]">Quality check</h3>
            <div className="rounded-[12px] bg-[#e0f6e9] px-3 py-2.5 text-xs font-bold text-[#087c4c]">
              {passed ? "✓ Validation checks passed" : "⚠ Review recommended"}
            </div>
            <div className="divide-y divide-[#edf0fa] text-xs">
              <div className="flex justify-between py-2.5">
                <span className="text-[#65708f]">Duration</span>
                <b className="text-[#111536]">{content.duration_minutes} min</b>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-[#65708f]">Sections</span>
                <b className="text-[#111536]">{content.sections?.length || 0}</b>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-[#65708f]">Objectives</span>
                <b className="text-[#111536]">{content.objectives?.length || 0}</b>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-[#65708f]">Critic Score</span>
                <b className="text-[#111536]">{Math.round(score * 100)}%</b>
              </div>
            </div>

            <div className="pt-2 border-t border-[#edf0fa] grid gap-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#65708f]">
                Export Formats
              </div>
              <button
                type="button"
                onClick={() => handleExport("pdf")}
                disabled={exporting !== null}
                className="w-full rounded-[9px] border border-[#e4e7f7] py-2 text-xs font-semibold text-[#111536] hover:bg-[#f7f8ff]"
              >
                ↓ Printable HTML / PDF
              </button>
              <button
                type="button"
                onClick={() => handleExport("json")}
                disabled={exporting !== null}
                className="w-full rounded-[9px] border border-[#e4e7f7] py-2 text-xs font-semibold text-[#111536] hover:bg-[#f7f8ff]"
              >
                ↓ Structured JSON
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="w-full rounded-[9px] border border-[#d9d5ff] py-2 text-xs font-bold text-[#5140e8] hover:bg-[#f0efff]"
              >
                Print Lesson Plan
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Full Teacher-Ready Preview matching #view-preview */
        <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-6 shadow-[0_8px_24px_rgba(42,42,108,0.06)] space-y-6">
          <div className="flex items-start justify-between gap-4 border-b border-[#edf0fa] pb-4">
            <div>
              <span className="rounded-full bg-[#e0f6e9] px-3 py-1 text-[11px] font-bold text-[#087c4c]">
                Teacher-ready plan
              </span>
              <h2 className="mt-3 text-2xl font-extrabold text-[#111536]">{content.title}</h2>
              <p className="text-sm text-[#65708f]">
                Grade {content.grade} · {content.subject} · {content.duration_minutes} minutes
              </p>
            </div>
            <div className="grid h-16 w-16 place-items-center rounded-[14px] bg-[#e9edff] text-3xl">
              📚
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-[15px] font-bold text-[#111536]">Learning objectives</h3>
            <ul className="list-disc pl-5 space-y-1 text-sm text-[#3d4667]">
              {content.objectives?.map((o, i) => (
                <li key={i}>{o.text}</li>
              ))}
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="text-[15px] font-bold text-[#111536]">Lesson flow</h3>
            <div className="grid gap-3">
              {content.sections?.map((sec, i) => (
                <div key={sec.id || i} className="grid grid-cols-[54px_1fr] gap-3">
                  <div className="text-xs font-extrabold text-[#5140e8] pt-0.5">
                    {sec.duration_minutes}m
                  </div>
                  <div>
                    <b className="text-sm text-[#111536]">{sec.title}</b>
                    <p className="mt-1 text-xs text-[#65708f]">
                      {sec.teacher_actions?.join(" · ")}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-[15px] font-bold text-[#111536]">Differentiation</h3>
            <p className="text-sm text-[#3d4667]">
              ELL: {content.differentiation?.ell?.join("; ") || "—"} | IEP:{" "}
              {content.differentiation?.iep?.join("; ") || "—"} | Gifted:{" "}
              {content.differentiation?.gifted?.join("; ") || "—"}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
