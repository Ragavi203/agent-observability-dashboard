from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class RunTaskRequest(BaseModel):
    task: str = Field(..., description="High level user task to execute.")
    email: str | None = Field(
        default=None, description="Optional email address to send the final result to."
    )
    estimate_only: bool = Field(
        default=False,
        description="If true, only estimate tokens/cost/latency without actually running.",
    )


class TokenUsage(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


class SpanRead(BaseModel):
    span_id: str
    parent_span_id: str | None
    agent_name: str
    step_type: str
    name: str
    input: Any | None
    output: Any | None
    latency_ms: float | None
    token_usage: TokenUsage | None
    error: str | None
    created_at: datetime


class AlertRead(BaseModel):
    id: int
    alert_type: str
    severity: str
    message: str
    created_at: datetime


class TraceSummary(BaseModel):
    id: int
    trace_id: str
    task: str
    status: str
    total_latency_ms: float | None
    total_tokens: int | None
    estimated_cost_usd: float | None
    created_at: datetime
    updated_at: datetime
    alert_count: int = 0


class TraceDetail(BaseModel):
    summary: TraceSummary
    spans: list[SpanRead]
    alerts: list[AlertRead]


