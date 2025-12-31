import axios from "axios";

const baseURL = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";

export const api = axios.create({
  baseURL,
});

export interface TraceSummary {
  id: number;
  trace_id: string;
  task: string;
  status: string;
  total_latency_ms?: number | null;
  total_tokens?: number | null;
  estimated_cost_usd?: number | null;
  created_at: string;
  updated_at: string;
  alert_count: number;
}

export interface SpanRead {
  span_id: string;
  parent_span_id?: string | null;
  agent_name: string;
  step_type: string;
  name: string;
  input?: unknown;
  output?: unknown;
  latency_ms?: number | null;
  token_usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  } | null;
  error?: string | null;
  created_at: string;
}

export interface AlertRead {
  id: number;
  alert_type: string;
  severity: string;
  message: string;
  created_at: string;
}

export interface TraceDetail {
  summary: TraceSummary;
  spans: SpanRead[];
  alerts: AlertRead[];
}

export interface RunTaskRequest {
  task: string;
  email?: string | null;
  estimate_only?: boolean;
}

export async function runTask(payload: RunTaskRequest): Promise<TraceSummary> {
  const { data } = await api.post<TraceSummary>("/run", payload);
  return data;
}

export async function listTraces(): Promise<TraceSummary[]> {
  const { data } = await api.get<TraceSummary[]>("/traces");
  return data;
}

export async function getTrace(traceId: string): Promise<TraceDetail> {
  const { data } = await api.get<TraceDetail>(`/traces/${traceId}`);
  return data;
}


