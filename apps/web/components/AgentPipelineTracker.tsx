"use client";

import React, { useEffect, useState } from "react";
import {
  getGenerationStatus,
  getLessonVersions,
  streamGenerationEvents,
  type GenerationStatus,
  type LessonVersion,
  type StreamEvent,
} from "@/lib/api";
import { CheckCircleIcon, RefreshIcon, SparklesIcon } from "./Icons";

interface Props {
  token: string;
  generationId: string;
  lessonId: string;
  onCompleted: (lesson: LessonVersion) => void;
  onError: (err: string) => void;
}

interface PipelineStep {
  id: string;
  name: string;
  role: string;
  agentHint: string;
  description: string;
}

const STEPS: PipelineStep[] = [
  {
    id: "researcher",
    name: "Curriculum Researcher",
    role: "Hybrid RAG",
    agentHint: "json-extractor",
    description: "Aligns standards & retrieves curriculum evidence",
  },
  {
    id: "designer",
    name: "Lesson Designer",
    role: "5E Architecture",
    agentHint: "qwen2.5-1.5b",
    description: "Builds pacing, teacher facilitation & student tasks",
  },
  {
    id: "differentiation",
    name: "Differentiation",
    role: "Inclusion",
    agentHint: "json-extractor",
    description: "Generates ELL, IEP & Gifted adaptations",
  },
  {
    id: "assessment",
    name: "Assessment",
    role: "Rubrics",
    agentHint: "json-extractor",
    description: "Creates aligned checks & mastery criteria",
  },
  {
    id: "critic",
    name: "Critic & Validator",
    role: "Quality Gate",
    agentHint: "deterministic",
    description: "Audits alignment & enforces duration rules",
  },
];

export default function AgentPipelineTracker({
  token,
  generationId,
  lessonId,
  onCompleted,
  onError,
}: Props) {
  const [activeAgent, setActiveAgent] = useState<string>("researcher");
  const [completedSteps, setCompletedSteps] = useState<Set<string>>(new Set());
  const [stepMeta, setStepMeta] = useState<Record<string, { model?: string; ctx?: number }>>({});
  const [progress, setProgress] = useState<number>(10);
  const [logs, setLogs] = useState<string[]>([]);
  const [revisions, setRevisions] = useState<number>(0);
  const [isFinishing, setIsFinishing] = useState(false);

  const appendLog = (msg: string) => {
    setLogs((prev) => [msg, ...prev.slice(0, 24)]);
  };

  const fetchAndComplete = async () => {
    if (isFinishing) return;
    setIsFinishing(true);
    try {
      const versions = await getLessonVersions(token, lessonId);
      if (versions.length > 0) {
        onCompleted(versions[0]);
      } else {
        setTimeout(async () => {
          const retried = await getLessonVersions(token, lessonId);
          if (retried.length > 0) {
            onCompleted(retried[0]);
          } else {
            onError("Lesson generated, but could not load version content.");
          }
        }, 1500);
      }
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    let unmounted = false;
    appendLog(`Generation started (ID: ${generationId.slice(0, 8)}…)`);

    const pollInterval = setInterval(async () => {
      if (unmounted) return;
      try {
        const st: GenerationStatus = await getGenerationStatus(token, generationId);
        if (st.revision) setRevisions(st.revision);
        if (st.status === "completed") {
          clearInterval(pollInterval);
          setProgress(100);
          fetchAndComplete();
        } else if (st.status === "failed") {
          clearInterval(pollInterval);
          onError(st.error || "Generation reported failure.");
        }
      } catch {
        // Non-fatal poll error
      }
    }, 4000);

    const cleanupSSE = streamGenerationEvents(
      token,
      generationId,
      (ev: StreamEvent) => {
        if (unmounted) return;

        const timestamp = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });

        if (ev.agent) {
          setActiveAgent(ev.agent);
        }
        if (ev.progress !== null && ev.progress !== undefined) {
          setProgress(ev.progress);
        }

        switch (ev.event) {
          case "agent.started":
            appendLog(`[${timestamp}] ▸ ${ev.agent || "Agent"} started`);
            break;
          case "agent.completed":
            if (ev.agent) {
              setCompletedSteps((prev) => new Set([...prev, ev.agent!]));
              const matchedStep = STEPS.find((s) =>
                ev.agent!.toLowerCase().includes(s.id),
              );
              if (matchedStep && ev.data) {
                const model =
                  typeof ev.data.model === "string" ? ev.data.model : undefined;
                const ctx =
                  typeof ev.data.context_tokens === "number"
                    ? ev.data.context_tokens
                    : undefined;
                if (model || ctx) {
                  setStepMeta((prev) => ({
                    ...prev,
                    [matchedStep.id]: { model, ctx },
                  }));
                }
              }
            }
            appendLog(
              `[${timestamp}] ✓ ${ev.message || `${ev.agent || "Agent"} completed`}`,
            );
            break;
          case "retrieval.started":
            appendLog(`[${timestamp}] 📚 Querying hybrid RAG knowledge base…`);
            break;
          case "retrieval.completed":
            appendLog(`[${timestamp}] 🎯 ${ev.message || "RAG evidence retrieved"}`);
            break;
          case "repair.started":
            setRevisions((r) => r + 1);
            appendLog(`[${timestamp}] 🔄 Quality reflection: initiating revision loop…`);
            break;
          case "generation.completed":
            setProgress(100);
            appendLog(`[${timestamp}] ✨ LessonForge completed generation!`);
            fetchAndComplete();
            break;
          case "generation.failed": {
            const errorDetail =
              (ev.data && typeof ev.data.error === "string" && ev.data.error) ||
              ev.message ||
              "Generation pipeline failed.";
            onError(errorDetail);
            break;
          }
          default:
            if (ev.message) {
              appendLog(`[${timestamp}] ${ev.message}`);
            }
        }
      },
      (err: Error) => {
        appendLog(`⚠️ Stream sync note: ${err.message}. Polling active.`);
      },
    );

    return () => {
      unmounted = true;
      clearInterval(pollInterval);
      cleanupSSE();
    };
  }, [generationId, lessonId, token]);

  const stepStatus = (stepId: string, index: number) => {
    for (const c of completedSteps) {
      if (c.toLowerCase().includes(stepId)) return "done";
    }
    if (activeAgent.toLowerCase().includes(stepId)) return "active";
    const activeIndex = STEPS.findIndex((s) =>
      activeAgent.toLowerCase().includes(s.id),
    );
    if (activeIndex > index) return "done";
    return "pending";
  };

  return (
    <div className="space-y-6 py-2">
      {/* Header & Progress */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-forge-600 to-indigo-800 text-white shadow-md shadow-forge-500/20">
              <SparklesIcon className="h-5 w-5 animate-pulse" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Forging Your Lesson Plan
              </h2>
              <p className="text-xs text-slate-500">
                Sequential CPU-optimized LangGraph harness · 2048-token window
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {revisions > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                <RefreshIcon className="h-3.5 w-3.5 animate-spin" />
                Revision #{revisions}
              </span>
            )}
            <span className="rounded-full bg-slate-100 px-3 py-1 font-mono text-xs font-bold text-slate-700">
              {progress}%
            </span>
          </div>
        </div>

        <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-gradient-to-r from-forge-600 via-indigo-500 to-emerald-500 transition-all duration-500 ease-out"
            style={{ width: `${Math.max(progress, 8)}%` }}
          />
        </div>
      </div>

      {/* Pipeline Nodes */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
        {STEPS.map((step, idx) => {
          const status = stepStatus(step.id, idx);
          const meta = stepMeta[step.id];
          return (
            <div
              key={step.id}
              className={`relative flex flex-col justify-between rounded-2xl border p-4 transition-all duration-300 ${
                status === "active"
                  ? "border-forge-500 bg-white shadow-md ring-2 ring-forge-500/15"
                  : status === "done"
                  ? "border-emerald-200 bg-emerald-50/40"
                  : "border-slate-200/80 bg-white/60 opacity-65"
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    0{idx + 1} · {step.role}
                  </span>
                  {status === "done" ? (
                    <CheckCircleIcon className="h-4 w-4 text-emerald-600" />
                  ) : status === "active" ? (
                    <span className="relative flex h-2.5 w-2.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-forge-400 opacity-75" />
                      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-forge-600" />
                    </span>
                  ) : null}
                </div>

                <h3 className="mt-2 text-sm font-bold text-slate-900 leading-snug">
                  {step.name}
                </h3>
                <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
                  {step.description}
                </p>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                  {meta?.model || step.agentHint}
                </span>
                {meta?.ctx ? (
                  <span className="rounded bg-forge-50 px-1.5 py-0.5 font-mono text-[10px] text-forge-700">
                    {meta.ctx} tok
                  </span>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Event Console */}
      <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4 text-slate-200 shadow-sm">
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-800">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-400">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            Live Agent Telemetry
          </div>
          <span className="text-[11px] text-slate-500 font-mono">
            SSE · {generationId.slice(0, 8)}
          </span>
        </div>
        <div className="mt-3 h-36 overflow-y-auto space-y-1.5 font-mono text-xs text-slate-300">
          {logs.length === 0 ? (
            <p className="text-slate-500 italic">Connecting to event stream…</p>
          ) : (
            logs.map((log, i) => (
              <div key={i} className="leading-relaxed">
                {log}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
