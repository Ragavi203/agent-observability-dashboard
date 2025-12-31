import React, { useEffect, useMemo, useState } from "react";
import { AlertRead, RunTaskRequest, SpanRead, TraceDetail, TraceSummary, getTrace, listTraces, runTask } from "./api";

type ViewState =
  | { kind: "list" }
  | { kind: "detail"; traceId: string };

export const App: React.FC = () => {
  const [view, setView] = useState<ViewState>({ kind: "list" });
  const [traces, setTraces] = useState<TraceSummary[]>([]);
  const [selectedTrace, setSelectedTrace] = useState<TraceDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [taskInput, setTaskInput] = useState("Research LangGraph vs LangChain and summarize the tradeoffs.");
  const [emailInput, setEmailInput] = useState("");
  const [estimateOnly, setEstimateOnly] = useState(false);

  useEffect(() => {
    void refreshTraces();
  }, []);

  async function refreshTraces() {
    try {
      setError(null);
      const data = await listTraces();
      setTraces(data);
    } catch (e) {
      setError("Failed to load traces");
      // eslint-disable-next-line no-console
      console.error(e);
    }
  }

  async function openTraceDetail(traceId: string) {
    setView({ kind: "detail", traceId });
    setLoading(true);
    setSelectedTrace(null);
    setError(null);
    try {
      const data = await getTrace(traceId);
      setSelectedTrace(data);
    } catch (e) {
      setError("Failed to load trace detail");
      // eslint-disable-next-line no-console
      console.error(e);
    } finally {
      setLoading(false);
    }
  }

  async function onRunTask(e: React.FormEvent) {
    e.preventDefault();
    const payload: RunTaskRequest = {
      task: taskInput,
      email: emailInput || null,
      estimate_only: estimateOnly,
    };
    setLoading(true);
    setError(null);
    try {
      const res = await runTask(payload);
      await refreshTraces();
      setView({ kind: "detail", traceId: res.trace_id });
      const detail = await getTrace(res.trace_id);
      setSelectedTrace(detail);
    } catch (err) {
      setError("Failed to run task");
      // eslint-disable-next-line no-console
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        padding: "1.5rem 2rem 2rem",
        background: "linear-gradient(to bottom right, #eef2ff, #f9fafb)",
        display: "flex",
        justifyContent: "center",
      }}
    >
      <div style={{ width: "100%", maxWidth: 1280 }}>
        <header
          style={{
            marginBottom: "1.25rem",
            display: "flex",
            justifyContent: "space-between",
            gap: "1rem",
            alignItems: "flex-end",
          }}
        >
          <div>
            <h2 style={{ fontSize: "1.7rem", fontWeight: 650, color: "#111827" }}>Agent Observability Dashboard</h2>
            <p style={{ color: "#6b7280", marginTop: "0.15rem" }}>
              The project that shows you can debug AI systems at 2 AM.
            </p>
          </div>
          <div style={{ textAlign: "right", color: "#6b7280", fontSize: "0.875rem" }}>
            <div>Multi-agent: research → summarize → email</div>
            <div>Full trace, tokens, latency, anomalies</div>
          </div>
        </header>

        <main
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.1fr) minmax(0, 1.7fr)",
            gap: "1.5rem",
            alignItems: "stretch",
          }}
        >
        <section
          style={{
            backgroundColor: "#ffffff",
            borderRadius: "0.75rem",
            border: "1px solid #e5e7eb",
            boxShadow: "0 18px 45px rgba(15,23,42,0.08)",
            padding: "1rem 1.25rem",
            display: "flex",
            flexDirection: "column",
            gap: "1rem",
          }}
        >
          <h3 style={{ fontWeight: 600, fontSize: "1.1rem" }}>Run task</h3>
          <form onSubmit={onRunTask} style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.85rem", marginBottom: "0.25rem", color: "#374151" }}>
                Task
              </label>
              <textarea
                value={taskInput}
                onChange={(e) => setTaskInput(e.target.value)}
                rows={3}
                style={{
                  width: "100%",
                  borderRadius: "0.5rem",
                  border: "1px solid #d1d5db",
                  background: "#ffffff",
                  padding: "0.5rem 0.75rem",
                  color: "#111827",
                  resize: "vertical",
                }}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.85rem", marginBottom: "0.25rem", color: "#374151" }}>
                Email (optional)
              </label>
              <input
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="founder@company.com"
                style={{
                  width: "100%",
                  borderRadius: "0.5rem",
                  border: "1px solid #d1d5db",
                  background: "#ffffff",
                  padding: "0.4rem 0.75rem",
                  color: "#111827",
                }}
              />
            </div>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
                fontSize: "0.85rem",
                color: "#374151",
              }}
            >
              <input
                type="checkbox"
                checked={estimateOnly}
                onChange={(e) => setEstimateOnly(e.target.checked)}
              />
              Estimate tokens/cost only (don&apos;t actually run)
            </label>
            <button
              type="submit"
              disabled={loading || !taskInput.trim()}
              style={{
                marginTop: "0.25rem",
                background: loading ? "#9ca3af" : "linear-gradient(to right, #2563eb, #22c55e)",
                borderRadius: "9999px",
                border: "none",
                padding: "0.5rem 1rem",
                fontWeight: 600,
                fontSize: "0.95rem",
                cursor: loading ? "default" : "pointer",
                color: "#ffffff",
              }}
            >
              {estimateOnly ? "Estimate run" : "Run multi-agent task"}
            </button>
            {error && <p style={{ color: "#b91c1c", fontSize: "0.85rem" }}>{error}</p>}
          </form>

          <div style={{ height: "1px", background: "#e5e7eb", margin: "0.75rem 0 0.5rem" }} />

          <h3 style={{ fontWeight: 600, fontSize: "1.1rem" }}>Recent traces</h3>
          <div
            style={{
              maxHeight: "340px",
              overflow: "auto",
              borderRadius: "0.5rem",
              border: "1px solid #e5e7eb",
              background: "#ffffff",
            }}
          >
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
              <thead style={{ background: "#f9fafb", position: "sticky", top: 0, zIndex: 1 }}>
                <tr>
                  <th style={{ textAlign: "left", padding: "0.5rem 0.75rem" }}>Task</th>
                  <th style={{ textAlign: "left", padding: "0.5rem 0.75rem" }}>Status</th>
                  <th style={{ textAlign: "right", padding: "0.5rem 0.75rem" }}>Latency</th>
                  <th style={{ textAlign: "right", padding: "0.5rem 0.75rem" }}>Tokens</th>
                  <th style={{ textAlign: "right", padding: "0.5rem 0.75rem" }}>Cost</th>
                  <th style={{ textAlign: "center", padding: "0.5rem 0.75rem" }}>Alerts</th>
                </tr>
              </thead>
              <tbody>
                {traces.map((t) => (
                  <tr
                    key={t.trace_id}
                    onClick={() => void openTraceDetail(t.trace_id)}
                    style={{
                      cursor: "pointer",
                      borderTop: "1px solid #e5e7eb",
                      background:
                        view.kind === "detail" && view.traceId === t.trace_id
                          ? "rgba(37,99,235,0.08)"
                          : "transparent",
                    }}
                  >
                    <td style={{ padding: "0.5rem 0.75rem", maxWidth: "12rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {t.task}
                    </td>
                    <td style={{ padding: "0.5rem 0.75rem" }}>
                      <StatusPill status={t.status} />
                    </td>
                    <td style={{ padding: "0.5rem 0.75rem", textAlign: "right" }}>
                      {t.total_latency_ms != null ? `${t.total_latency_ms.toFixed(0)} ms` : "—"}
                    </td>
                    <td style={{ padding: "0.5rem 0.75rem", textAlign: "right" }}>
                      {t.total_tokens ?? "—"}
                    </td>
                    <td style={{ padding: "0.5rem 0.75rem", textAlign: "right" }}>
                      {t.estimated_cost_usd != null ? `$${t.estimated_cost_usd.toFixed(4)}` : "—"}
                    </td>
                    <td style={{ padding: "0.5rem 0.75rem", textAlign: "center" }}>
                      {t.alert_count > 0 ? (
                        <span
                          style={{
                            padding: "0.1rem 0.45rem",
                            borderRadius: "9999px",
                            background: "#f97316",
                            color: "#111827",
                            fontWeight: 600,
                          }}
                        >
                          {t.alert_count}
                        </span>
                      ) : (
                        <span style={{ color: "#9ca3af" }}>0</span>
                      )}
                    </td>
                  </tr>
                ))}
                {traces.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ padding: "0.75rem", color: "#9ca3af", textAlign: "center" }}>
                      No traces yet. Run your first multi-agent task.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section
          style={{
            backgroundColor: "#ffffff",
            borderRadius: "0.75rem",
            border: "1px solid #e5e7eb",
            boxShadow: "0 18px 45px rgba(15,23,42,0.08)",
            padding: "1rem 1.25rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.75rem",
            maxHeight: "calc(100vh - 140px)",
            overflow: "auto",
          }}
        >
          <h3 style={{ fontWeight: 600, fontSize: "1.1rem", color: "#111827" }}>
            {view.kind === "detail" ? "Trace detail" : "Trace detail"}
          </h3>
          {loading && <p style={{ fontSize: "0.9rem", color: "#6b7280" }}>Loading…</p>}
          {!loading && view.kind === "detail" && selectedTrace && (
            <TraceDetailView detail={selectedTrace} />
          )}
          {!loading && view.kind === "detail" && !selectedTrace && (
            <p style={{ fontSize: "0.9rem", color: "#6b7280" }}>Select a trace to inspect it.</p>
          )}
          {!loading && view.kind === "list" && (
            <p style={{ fontSize: "0.9rem", color: "#6b7280" }}>
              Select a trace from the table on the left to see a full agent graph, step-by-step logs,
              and anomalies.
            </p>
          )}
        </section>
        </main>
      </div>
    </div>
  );
};

const StatusPill: React.FC<{ status: string }> = ({ status }) => {
  const color =
    status === "completed"
      ? "#22c55e"
      : status === "failed"
      ? "#b91c1c"
      : status === "estimated"
      ? "#0ea5e9"
      : "#6b7280";

  return (
    <span
      style={{
        padding: "0.1rem 0.5rem",
        borderRadius: "9999px",
        border: `1px solid ${color}`,
        color,
        fontSize: "0.75rem",
        textTransform: "uppercase",
        letterSpacing: "0.04em",
      }}
    >
      {status}
    </span>
  );
};

const TraceDetailView: React.FC<{ detail: TraceDetail }> = ({ detail }) => {
  const { summary, spans, alerts } = detail;

  const summaryText = useMemo(() => {
    const span = spans.find((s) => s.name === "summarize");
    const out = span?.output as { summary?: string } | undefined;
    return out?.summary;
  }, [spans]);

  const emailBodyText = useMemo(() => {
    const span = spans.find((s) => s.name === "draft_email");
    const out = span?.output as { email_body?: string } | undefined;
    return out?.email_body;
  }, [spans]);

  const anomalies = alerts;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", height: "100%" }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: "0.75rem",
          fontSize: "0.8rem",
        }}
      >
        <MetricCard label="Status" value={summary.status} />
        <MetricCard
          label="Latency"
          value={summary.total_latency_ms != null ? `${summary.total_latency_ms.toFixed(0)} ms` : "—"}
        />
        <MetricCard label="Tokens" value={summary.total_tokens != null ? summary.total_tokens : "—"} />
        <MetricCard
          label="Cost (est.)"
          value={summary.estimated_cost_usd != null ? `$${summary.estimated_cost_usd.toFixed(4)}` : "—"}
        />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.35fr) minmax(0, 1fr)", gap: "0.75rem" }}>
        <AgentTimeline spans={spans} />

        <div style={{ borderRadius: "0.75rem", border: "1px solid #e5e7eb", overflow: "hidden", background: "#ffffff" }}>
          <div
            style={{
              padding: "0.4rem 0.6rem",
              borderBottom: "1px solid #e5e7eb",
              fontSize: "0.8rem",
              display: "flex",
              justifyContent: "space-between",
            }}
          >
            <span>Alerts</span>
            <span style={{ color: "#6b7280" }}>{anomalies.length} issues</span>
          </div>
          <div style={{ maxHeight: 280, overflow: "auto" }}>
            {anomalies.length === 0 && (
              <p style={{ padding: "0.6rem", fontSize: "0.8rem", color: "#9ca3af" }}>
                No anomalies detected. Path looks healthy.
              </p>
            )}
            {anomalies.map((a) => (
              <div
                key={a.id}
                style={{
                  padding: "0.5rem 0.6rem",
                  borderBottom: "1px solid #e5e7eb",
                  fontSize: "0.8rem",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.2rem" }}>
                  <span style={{ textTransform: "uppercase", letterSpacing: "0.08em", fontSize: "0.7rem" }}>
                    {a.alert_type}
                  </span>
                  <span style={{ color: "#9ca3af" }}>{new Date(a.created_at).toLocaleTimeString()}</span>
                </div>
                <p style={{ color: "#111827" }}>{a.message}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div style={{ borderRadius: "0.75rem", border: "1px solid #e5e7eb", overflow: "hidden", flex: 1, background: "#ffffff" }}>
        <div
          style={{
            padding: "0.4rem 0.6rem",
            borderBottom: "1px solid #e5e7eb",
            fontSize: "0.8rem",
            display: "flex",
            justifyContent: "space-between",
          }}
        >
          <span>Execution log</span>
          <span style={{ color: "#6b7280" }}>{spans.length} steps</span>
        </div>
        <div style={{ maxHeight: 260, overflow: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem" }}>
            <thead style={{ background: "#f9fafb", position: "sticky", top: 0 }}>
              <tr>
                <th style={{ textAlign: "left", padding: "0.4rem 0.6rem" }}>Agent</th>
                <th style={{ textAlign: "left", padding: "0.4rem 0.6rem" }}>Step</th>
                <th style={{ textAlign: "right", padding: "0.4rem 0.6rem" }}>Latency</th>
                <th style={{ textAlign: "right", padding: "0.4rem 0.6rem" }}>Tokens</th>
                <th style={{ textAlign: "left", padding: "0.4rem 0.6rem" }}>Error</th>
              </tr>
            </thead>
            <tbody>
              {spans.map((s) => (
                <tr key={s.span_id} style={{ borderTop: "1px solid #e5e7eb" }}>
                  <td style={{ padding: "0.4rem 0.6rem" }}>{s.agent_name}</td>
                  <td style={{ padding: "0.4rem 0.6rem" }}>{s.name}</td>
                  <td style={{ padding: "0.4rem 0.6rem", textAlign: "right" }}>
                    {s.latency_ms != null ? `${s.latency_ms.toFixed(0)} ms` : "—"}
                  </td>
                  <td style={{ padding: "0.4rem 0.6rem", textAlign: "right" }}>
                    {s.token_usage?.total_tokens ?? "—"}
                  </td>
                  <td style={{ padding: "0.4rem 0.6rem", color: s.error ? "#b91c1c" : "#9ca3af" }}>
                    {s.error ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.2fr) minmax(0, 1fr)",
          gap: "0.75rem",
          marginTop: "0.25rem",
        }}
      >
        <div
          style={{
            borderRadius: "0.75rem",
            border: "1px solid #e5e7eb",
            padding: "0.6rem 0.7rem",
            backgroundColor: "#ffffff",
            minHeight: 120,
          }}
        >
          <div
            style={{
              fontSize: "0.8rem",
              color: "#6b7280",
              marginBottom: "0.25rem",
              display: "flex",
              justifyContent: "space-between",
            }}
          >
            <span>Final summary</span>
            <span style={{ color: "#6b7280" }}>summarizer</span>
          </div>
          <div
            style={{
              fontSize: "0.85rem",
              whiteSpace: "pre-wrap",
              maxHeight: 160,
              overflow: "auto",
            }}
          >
            {summaryText ?? <span style={{ color: "#6b7280" }}>No summary captured for this trace.</span>}
          </div>
        </div>

        <div
          style={{
            borderRadius: "0.75rem",
            border: "1px solid #e5e7eb",
            padding: "0.6rem 0.7rem",
            backgroundColor: "#ffffff",
            minHeight: 120,
          }}
        >
          <div
            style={{
              fontSize: "0.8rem",
              color: "#6b7280",
              marginBottom: "0.25rem",
              display: "flex",
              justifyContent: "space-between",
            }}
          >
            <span>Draft email</span>
            <span style={{ color: "#6b7280" }}>emailer</span>
          </div>
          <div
            style={{
              fontSize: "0.85rem",
              whiteSpace: "pre-wrap",
              maxHeight: 160,
              overflow: "auto",
            }}
          >
            {emailBodyText ?? (
              <span style={{ color: "#6b7280" }}>
                No email draft captured. Provide an email address and re‑run the task to see the composed message.
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const MetricCard: React.FC<{ label: string; value: string | number }> = ({ label, value }) => (
  <div
    style={{
      borderRadius: "0.75rem",
      border: "1px solid #e5e7eb",
      padding: "0.5rem 0.6rem",
      backgroundColor: "#ffffff",
    }}
  >
    <div style={{ fontSize: "0.75rem", color: "#6b7280" }}>{label}</div>
    <div style={{ fontSize: "0.95rem", fontWeight: 600, color: "#111827" }}>{value}</div>
  </div>
);

const AgentTimeline: React.FC<{ spans: SpanRead[] }> = ({ spans }) => {
  const agentOrder = ["planner", "researcher", "summarizer", "emailer"];

  const perAgent = useMemo(() => {
    const grouped: Record<string, { latencyMs: number; tokens: number }> = {};
    for (const s of spans) {
      const key = s.agent_name;
      if (!grouped[key]) grouped[key] = { latencyMs: 0, tokens: 0 };
      grouped[key].latencyMs += s.latency_ms ?? 0;
      grouped[key].tokens += s.token_usage?.total_tokens ?? 0;
    }
    return grouped;
  }, [spans]);

  const maxLatency = Math.max(
    ...agentOrder.map((a) => perAgent[a]?.latencyMs ?? 0),
    1,
  );

  return (
    <div
      style={{
        borderRadius: "0.75rem",
        border: "1px solid #e5e7eb",
        background: "#ffffff",
        padding: "0.6rem 0.8rem 0.9rem",
        display: "flex",
        flexDirection: "column",
        gap: "0.6rem",
      }}
    >
      <div
        style={{
          fontSize: "0.8rem",
          display: "flex",
          justifyContent: "space-between",
          marginBottom: "0.2rem",
        }}
      >
        <span>Agent flow</span>
        <span style={{ color: "#6b7280", fontSize: "0.75rem" }}>
          planner → researcher → summarizer → emailer
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
        {agentOrder.map((agent, idx) => {
          const stats = perAgent[agent];
          const latency = stats?.latencyMs ?? 0;
          const tokens = stats?.tokens ?? 0;
          const widthPct = Math.max(12, Math.min(100, (latency / maxLatency) * 100));

          const label =
            agent === "planner"
              ? "Planner"
              : agent === "researcher"
              ? "Researcher"
              : agent === "summarizer"
              ? "Summarizer"
              : "Emailer";

          return (
            <div key={agent} style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <div
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: "9999px",
                  border: "1px solid #d1d5db",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 11,
                  color: "#374151",
                  background: "#f9fafb",
                }}
              >
                {idx + 1}
              </div>
              <div style={{ flex: 1 }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "0.8rem",
                    marginBottom: 2,
                  }}
                >
                  <span style={{ fontWeight: 500 }}>{label}</span>
                  <span style={{ color: "#6b7280" }}>
                    {latency.toFixed(0)} ms · {tokens} tokens
                  </span>
                </div>
                <div
                  style={{
                    height: 10,
                    borderRadius: 9999,
                    background: "#e5e7eb",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${widthPct}%`,
                      height: "100%",
                      borderRadius: 9999,
                      background:
                        agent === "planner"
                          ? "#bfdbfe"
                          : agent === "researcher"
                          ? "#a5b4fc"
                          : agent === "summarizer"
                          ? "#6ee7b7"
                          : "#fde68a",
                    }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

