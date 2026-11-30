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
  agentHint: string;
}

const STEPS: PipelineStep[] = [
  { id: "researcher", name: "Retrieving standards & resources", agentHint: "Hybrid RAG + json-extractor" },
  { id: "designer", name: "Designing lesson structure", agentHint: "qwen2.5-1.5b" },
  { id: "differentiation", name: "Adding differentiation strategies", agentHint: "json-extractor" },
  { id: "assessment", name: "Creating assessments", agentHint: "json-extractor" },
  { id: "critic", name: "Reviewing quality", agentHint: "json-extractor" },
  { id: "validator", name: "Final validation", agentHint: "Deterministic rules" },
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
  const [liveMessage, setLiveMessage] = useState<string>("Connecting to LangGraph worker…");
  const [logs, setLogs] = useState<string[]>([]);
  const [revisions, setRevisions] = useState<number>(0);
  const [isFinishing, setIsFinishing] = useState(false);

  const appendLog = (msg: string) => {
    setLogs((prev) => [msg, ...prev.slice(0, 18)]);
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
    appendLog(`generation.started (${generationId.slice(0, 8)}…)`);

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
        const ts = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });

        if (ev.agent) setActiveAgent(ev.agent);
        if (ev.progress !== null && ev.progress !== undefined) setProgress(ev.progress);
        if (ev.message) setLiveMessage(ev.message);

        switch (ev.event) {
          case "agent.started":
            appendLog(`${ts} · ▸ ${ev.agent || "agent"} started`);
            break;
          case "agent.completed":
            if (ev.agent) {
              setCompletedSteps((prev) => new Set([...prev, ev.agent!]));
              const matched = STEPS.find((s) => ev.agent!.toLowerCase().includes(s.id));
              if (matched && ev.data) {
                const model = typeof ev.data.model === "string" ? ev.data.model : undefined;
                const ctx =
                  typeof ev.data.context_tokens === "number"
                    ? ev.data.context_tokens
                    : undefined;
                if (model || ctx) {
                  setStepMeta((prev) => ({ ...prev, [matched.id]: { model, ctx } }));
                }
              }
            }
            appendLog(`${ts} · ✓ ${ev.message || `${ev.agent} completed`}`);
            break;
          case "retrieval.started":
            appendLog(`${ts} · Querying hybrid RAG standards store…`);
            break;
          case "retrieval.completed":
            appendLog(`${ts} · ${ev.message || "RAG evidence retrieved"}`);
            break;
          case "repair.started":
            setRevisions((r) => r + 1);
            appendLog(`${ts} · Reflection loop: initiating revision…`);
            break;
          case "generation.completed":
            setProgress(100);
            appendLog(`${ts} · generation.completed`);
            fetchAndComplete();
            break;
          case "generation.failed": {
            const detail =
              (ev.data && typeof ev.data.error === "string" && ev.data.error) ||
              ev.message ||
              "Generation pipeline failed.";
            onError(detail);
            break;
          }
          default:
            if (ev.message) appendLog(`${ts} · ${ev.message}`);
        }
      },
      (err: Error) => {
        appendLog(`Stream note: ${err.message}. Polling active.`);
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
    const activeIndex = STEPS.findIndex((s) => activeAgent.toLowerCase().includes(s.id));
    if (activeIndex > index) return "done";
    return "pending";
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#5140e8]">
            Agent workflow
          </div>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-[#111536]">
            Generating your lesson plan
          </h1>
          <p className="mt-1 text-[15px] text-[#65708f]">
            Watch the specialist agents collaborate in real time over SSE.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {revisions > 0 && (
            <span className="rounded-full bg-[#fff1d6] px-3 py-1 text-[11px] font-bold text-[#946000]">
              Revision #{revisions}
            </span>
          )}
          <span className="rounded-full bg-[#fff1d6] px-3 py-1 text-[11px] font-bold text-[#946000]">
            In progress
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-[18px] lg:grid-cols-[1.7fr_0.8fr]">
        {/* Left: Progress + Stepper */}
        <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-5 shadow-[0_8px_24px_rgba(42,42,108,0.06)]">
          <div className="flex items-center justify-between">
            <h2 className="text-[19px] font-bold text-[#111536]">Generation progress</h2>
            <b className="font-mono text-sm text-[#111536]">{progress}%</b>
          </div>

          <div className="my-3 h-[7px] w-full overflow-hidden rounded-full bg-[#ecebfa]">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${Math.max(progress, 8)}%`,
                background: "linear-gradient(90deg, #5140e8, #9d90ff)",
              }}
            />
          </div>

          <div className="mt-4 grid gap-3">
            {STEPS.map((step, idx) => {
              const status = stepStatus(step.id, idx);
              const meta = stepMeta[step.id];
              return (
                <div
                  key={step.id}
                  className="grid grid-cols-[30px_1fr_auto] items-center gap-2.5 rounded-[12px] border border-[#e4e7f7] p-3"
                >
                  <div
                    className={`grid h-7 w-7 place-items-center rounded-full text-xs font-extrabold ${
                      status === "done"
                        ? "bg-[#ddf6e8] text-[#169b62]"
                        : "bg-[#eeebff] text-[#5140e8]"
                    }`}
                  >
                    {status === "done" ? "✓" : idx + 1}
                  </div>

                  <div>
                    <b className="text-sm text-[#111536]">{step.name}</b>
                    <small className="block text-xs text-[#65708f]">
                      {meta?.model || step.agentHint}
                      {meta?.ctx ? ` · ${meta.ctx}/2048 tok` : ""}
                    </small>
                  </div>

                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                      status === "done"
                        ? "bg-[#e0f6e9] text-[#087c4c]"
                        : status === "active"
                        ? "bg-[#eeebff] text-[#4c3bd3]"
                        : "bg-[#eef0f8] text-[#65708f]"
                    }`}
                  >
                    {status === "done"
                      ? "Complete"
                      : status === "active"
                      ? "Active"
                      : "Pending"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: What's happening now + Log */}
        <div className="space-y-[18px]">
          <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-5 shadow-[0_8px_24px_rgba(42,42,108,0.06)]">
            <h2 className="text-[19px] font-bold text-[#111536]">What’s happening now?</h2>
            <p className="mt-2 text-sm text-[#65708f]">{liveMessage}</p>
            <div
              className="mt-3 grid min-h-[150px] place-items-center rounded-[18px] text-[52px]"
              style={{
                background:
                  "radial-gradient(circle at 55% 40%, #d5d0ff, transparent 50%), linear-gradient(135deg, #e5e2ff, #f7f6ff)",
              }}
            >
              ✦ 🧠
            </div>
          </div>

          <div className="rounded-[17px] border border-[#e4e7f7] bg-white p-5 shadow-[0_8px_24px_rgba(42,42,108,0.06)]">
            <h2 className="text-[19px] font-bold text-[#111536] mb-3">Generation log</h2>
            <div className="max-h-56 overflow-y-auto space-y-2 text-xs text-[#65708f] font-mono">
              {logs.length === 0 ? (
                <p className="italic">Waiting for events…</p>
              ) : (
                logs.map((log, i) => <div key={i}>• {log}</div>)
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
