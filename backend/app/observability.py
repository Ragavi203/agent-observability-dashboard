from __future__ import annotations

import logging
import time
import uuid
from contextlib import contextmanager
from typing import Any, Callable, Generator

from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor, ConsoleSpanExporter
from opentelemetry.trace import SpanKind
from sqlalchemy.orm import Session

from .config import settings
from .models import Alert, Span, Trace

logger = logging.getLogger("agent_obs")


def setup_tracing(service_name: str = "agent-observability-backend") -> None:
    resource = Resource.create({"service.name": service_name})
    provider = TracerProvider(resource=resource)

    provider.add_span_processor(BatchSpanProcessor(ConsoleSpanExporter()))

    if settings.otel_exporter_otlp_endpoint:
        provider.add_span_processor(
            BatchSpanProcessor(
                OTLPSpanExporter(endpoint=settings.otel_exporter_otlp_endpoint, insecure=True)
            )
        )

    trace.set_tracer_provider(provider)


tracer = trace.get_tracer(__name__)


def create_trace_record(db: Session, task: str) -> Trace:
    trace_id = uuid.uuid4().hex
    trace_rec = Trace(trace_id=trace_id, task=task, status="running")
    db.add(trace_rec)
    db.commit()
    db.refresh(trace_rec)
    return trace_rec


def complete_trace_record(
    db: Session,
    trace_rec: Trace,
    *,
    status: str,
    total_latency_ms: float,
    total_tokens: int | None,
    estimated_cost_usd: float | None,
) -> None:
    trace_rec.status = status
    trace_rec.total_latency_ms = total_latency_ms
    trace_rec.total_tokens = total_tokens
    trace_rec.estimated_cost_usd = estimated_cost_usd
    db.add(trace_rec)
    db.commit()


@contextmanager
def traced_step(
    db: Session,
    *,
    trace_rec: Trace,
    agent_name: str,
    step_type: str,
    name: str,
    input_payload: Any | None = None,
) -> Generator[Callable[[Any | None, dict[str, Any] | None, str | None], None], None, None]:
    """
    Context manager that:
    - Opens an OpenTelemetry span
    - Writes a `Span` row to the database on completion
    - Returns a callback to record output, token usage, and error
    """

    start = time.perf_counter()
    span_id = uuid.uuid4().hex

    parent_span = trace.get_current_span()
    parent_span_id = (
        format(parent_span.get_span_context().span_id, "x")
        if parent_span and parent_span.get_span_context().is_valid
        else None
    )

    otel_span = tracer.start_span(
        name,
        kind=SpanKind.INTERNAL,
    )

    def _finish(output: Any | None, token_usage: dict[str, Any] | None, error: str | None) -> None:
        elapsed_ms = (time.perf_counter() - start) * 1000
        span_row = Span(
            trace_id_fk=trace_rec.id,
            span_id=span_id,
            parent_span_id=parent_span_id,
            agent_name=agent_name,
            step_type=step_type,
            name=name,
            input=input_payload,
            output=output,
            latency_ms=elapsed_ms,
            token_usage=token_usage,
            error=error,
        )
        db.add(span_row)
        db.commit()

        otel_span.set_attribute("agent.name", agent_name)
        otel_span.set_attribute("agent.step_type", step_type)
        otel_span.set_attribute("agent.latency_ms", elapsed_ms)
        if token_usage:
            otel_span.set_attribute("llm.total_tokens", token_usage.get("total_tokens", 0))
        if error:
            otel_span.record_exception(Exception(error))
            otel_span.set_attribute("error", True)
        otel_span.end()

    try:
        yield _finish
    except Exception as exc:  # noqa: BLE001
        _finish(None, None, str(exc))

        alert = Alert(
            trace_id_fk=trace_rec.id,
            span_id_fk=None,
            alert_type="exception",
            severity="error",
            message=f"Unhandled exception in step {name}: {exc}",
        )
        db.add(alert)
        db.commit()
        logger.exception("Error in traced step %s", name)
        raise


def simple_cost_estimate(token_count: int, price_per_1k: float = 0.002) -> float:
    """
    Very rough cost estimate based on token count and per-1k price.
    """
    return (token_count / 1000.0) * price_per_1k


def detect_anomalies_for_trace(db: Session, trace_rec: Trace) -> None:
    """
    Simple rule-based anomaly detection:
    - Path length too long
    - Any span with > 30s latency
    - Any tool error
    """
    spans = trace_rec.spans
    if len(spans) > 30:
        db.add(
            Alert(
                trace_id_fk=trace_rec.id,
                span_id_fk=None,
                alert_type="path_length",
                severity="warning",
                message=f"Trace has unusually long path with {len(spans)} steps.",
            )
        )

    for span in spans:
        if span.latency_ms and span.latency_ms > 30_000:
            db.add(
                Alert(
                    trace_id_fk=trace_rec.id,
                    span_id_fk=span.id,
                    alert_type="slow_step",
                    severity="warning",
                    message=f"Step {span.name} took {span.latency_ms:.0f}ms.",
                )
            )
        if span.error:
            db.add(
                Alert(
                    trace_id_fk=trace_rec.id,
                    span_id_fk=span.id,
                    alert_type="error_step",
                    severity="error",
                    message=f"Step {span.name} had error: {span.error}",
                )
            )

    db.commit()


