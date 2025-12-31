from __future__ import annotations

import logging
import time
from typing import Annotated, List

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .agents import AgentState, build_agent_graph
from .database import Base, engine, get_db
from .models import Alert, Span, Trace
from .observability import (
    complete_trace_record,
    create_trace_record,
    detect_anomalies_for_trace,
    setup_tracing,
    simple_cost_estimate,
)
from .schemas import RunTaskRequest, TraceDetail, TraceSummary

logger = logging.getLogger("agent_obs.main")
logging.basicConfig(level=logging.INFO)

setup_tracing()

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Agent Observability Dashboard API")

FastAPIInstrumentor.instrument_app(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


DbDep = Annotated[Session, Depends(get_db)]


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/run", response_model=TraceSummary)
def run_task(payload: RunTaskRequest, db: DbDep) -> TraceSummary:
    trace_rec = create_trace_record(db, payload.task)

    # Rough static estimate if estimate_only is set
    if payload.estimate_only:
        # assume 4 simple LLM calls
        est_tokens = 4 * 800
        est_cost = simple_cost_estimate(est_tokens)
        trace_rec.status = "estimated"
        trace_rec.total_tokens = est_tokens
        trace_rec.estimated_cost_usd = est_cost
        db.add(trace_rec)
        db.commit()
        db.refresh(trace_rec)
    else:
        start = time.perf_counter()
        try:
            graph = build_agent_graph(db, trace_rec)
            initial_state = AgentState(task=payload.task, email=payload.email)
            # LangGraph returns a mapping-like state; convert back into AgentState explicitly.
            result_state = graph.invoke(initial_state)
            if isinstance(result_state, AgentState):
                final_state = result_state
            else:
                # result_state behaves like a dict; construct AgentState from its fields.
                data = dict(result_state)
                final_state = AgentState(**data)

            total_latency_ms = (time.perf_counter() - start) * 1000
            cost = simple_cost_estimate(final_state.total_tokens)
            complete_trace_record(
                db,
                trace_rec,
                status="completed",
                total_latency_ms=total_latency_ms,
                total_tokens=final_state.total_tokens,
                estimated_cost_usd=cost,
            )

            detect_anomalies_for_trace(db, trace_rec)
        except Exception as exc:  # noqa: BLE001
            logger.exception("Failed to run task")
            total_latency_ms = (time.perf_counter() - start) * 1000
            complete_trace_record(
                db,
                trace_rec,
                status="failed",
                total_latency_ms=total_latency_ms,
                total_tokens=None,
                estimated_cost_usd=None,
            )
            detect_anomalies_for_trace(db, trace_rec)
            raise HTTPException(status_code=500, detail=str(exc)) from exc

    alert_count = db.scalar(
        select(func.count()).select_from(Alert).where(Alert.trace_id_fk == trace_rec.id)
    )
    return TraceSummary(
        id=trace_rec.id,
        trace_id=trace_rec.trace_id,
        task=trace_rec.task,
        status=trace_rec.status,
        total_latency_ms=trace_rec.total_latency_ms,
        total_tokens=trace_rec.total_tokens,
        estimated_cost_usd=trace_rec.estimated_cost_usd,
        created_at=trace_rec.created_at,
        updated_at=trace_rec.updated_at,
        alert_count=alert_count or 0,
    )


@app.get("/traces", response_model=List[TraceSummary])
def list_traces(db: DbDep, limit: int = 50) -> List[TraceSummary]:
    traces = db.scalars(
        select(Trace).order_by(Trace.created_at.desc()).limit(limit)
    ).all()
    trace_ids = [t.id for t in traces]
    alert_counts_by_trace: dict[int, int] = dict(
        db.execute(
            select(Alert.trace_id_fk, func.count())
            .where(Alert.trace_id_fk.in_(trace_ids))
            .group_by(Alert.trace_id_fk)
        ).all()
    )
    return [
        TraceSummary(
            id=t.id,
            trace_id=t.trace_id,
            task=t.task,
            status=t.status,
            total_latency_ms=t.total_latency_ms,
            total_tokens=t.total_tokens,
            estimated_cost_usd=t.estimated_cost_usd,
            created_at=t.created_at,
            updated_at=t.updated_at,
            alert_count=alert_counts_by_trace.get(t.id, 0),
        )
        for t in traces
    ]


@app.get("/traces/{trace_id}", response_model=TraceDetail)
def get_trace(trace_id: str, db: DbDep) -> TraceDetail:
    trace_rec = db.scalar(select(Trace).where(Trace.trace_id == trace_id))
    if not trace_rec:
        raise HTTPException(status_code=404, detail="Trace not found")

    spans = db.scalars(
        select(Span)
        .where(Span.trace_id_fk == trace_rec.id)
        .order_by(Span.created_at.asc())
    ).all()
    alerts = db.scalars(
        select(Alert)
        .where(Alert.trace_id_fk == trace_rec.id)
        .order_by(Alert.created_at.asc())
    ).all()

    from .schemas import AlertRead, SpanRead  # avoid circular import

    spans_read = [
        SpanRead(
            span_id=s.span_id,
            parent_span_id=s.parent_span_id,
            agent_name=s.agent_name,
            step_type=s.step_type,
            name=s.name,
            input=s.input,
            output=s.output,
            latency_ms=s.latency_ms,
            token_usage=s.token_usage,
            error=s.error,
            created_at=s.created_at,
        )
        for s in spans
    ]
    alerts_read = [
        AlertRead(
            id=a.id,
            alert_type=a.alert_type,
            severity=a.severity,
            message=a.message,
            created_at=a.created_at,
        )
        for a in alerts
    ]

    alert_count = len(alerts_read)
    summary = TraceSummary(
        id=trace_rec.id,
        trace_id=trace_rec.trace_id,
        task=trace_rec.task,
        status=trace_rec.status,
        total_latency_ms=trace_rec.total_latency_ms,
        total_tokens=trace_rec.total_tokens,
        estimated_cost_usd=trace_rec.estimated_cost_usd,
        created_at=trace_rec.created_at,
        updated_at=trace_rec.updated_at,
        alert_count=alert_count,
    )

    return TraceDetail(summary=summary, spans=spans_read, alerts=alerts_read)


@app.post("/traces/{trace_id}/replay", response_model=TraceSummary)
def replay_trace(trace_id: str, db: DbDep) -> TraceSummary:
    orig = db.scalar(select(Trace).where(Trace.trace_id == trace_id))
    if not orig:
        raise HTTPException(status_code=404, detail="Trace not found")

    # For now, we just re-run with the same task; in a real system,
    # we might also replay specific tool outputs.
    payload = RunTaskRequest(task=orig.task, email=None, estimate_only=False)
    return run_task(payload, db)


