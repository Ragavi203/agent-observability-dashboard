from __future__ import annotations

import logging
import random
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List

from langgraph.graph import END, StateGraph
from openai import OpenAI
from sqlalchemy.orm import Session

from .config import settings
from .models import Trace
from .observability import traced_step

logger = logging.getLogger("agent_obs.agents")


@dataclass
class AgentState:
    task: str
    email: str | None = None
    research_notes: List[str] = field(default_factory=list)
    summary: str | None = None
    email_body: str | None = None
    tool_calls: List[Dict[str, Any]] = field(default_factory=list)
    total_tokens: int = 0


def _fake_llm_call(prompt: str) -> tuple[str, dict[str, int]]:
    """Deterministic, offline-safe fake LLM call with token accounting."""
    time.sleep(0.1 + random.random() * 0.2)
    output = f"[FAKE LLM OUTPUT] {prompt[:200]}"
    prompt_tokens = max(1, len(prompt.split()) // 0.75)
    completion_tokens = max(1, len(output.split()) // 0.75)
    return output, {
        "prompt_tokens": int(prompt_tokens),
        "completion_tokens": int(completion_tokens),
        "total_tokens": int(prompt_tokens + completion_tokens),
    }


def _llm_call(prompt: str) -> tuple[str, dict[str, int]]:
    """
    Call a real OpenAI model when an API key is configured, otherwise
    fall back to the offline fake LLM.
    """
    api_key = settings.openai_api_key
    if not api_key:
        return _fake_llm_call(prompt)

    try:
        client = OpenAI(api_key=api_key)
        resp = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{"role": "user", "content": prompt}],
            temperature=0.3,
        )
        content = resp.choices[0].message.content or ""
        usage = resp.usage
        if usage is None:
            return content, {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0}
        prompt_tokens = int(usage.prompt_tokens or 0)
        completion_tokens = int(usage.completion_tokens or 0)
        total_tokens = int(usage.total_tokens or (prompt_tokens + completion_tokens))
        return content, {
            "prompt_tokens": prompt_tokens,
            "completion_tokens": completion_tokens,
            "total_tokens": total_tokens,
        }
    except Exception:  # noqa: BLE001
        logger.exception("OpenAI call failed, falling back to fake LLM")
        return _fake_llm_call(prompt)


def planner_node(state: AgentState, *, db: Session, trace_rec: Trace) -> AgentState:
    with traced_step(
        db,
        trace_rec=trace_rec,
        agent_name="planner",
        step_type="decision",
        name="plan_task",
        input_payload={"task": state.task},
    ) as finish:
        plan, token_usage = _llm_call(f"Plan how to solve this task as agents:\n{state.task}")
        state.tool_calls.append({"agent": "planner", "plan": plan})
        state.total_tokens += token_usage["total_tokens"]
        finish({"plan": plan}, token_usage, None)
        return state


def research_node(state: AgentState, *, db: Session, trace_rec: Trace) -> AgentState:
    with traced_step(
        db,
        trace_rec=trace_rec,
        agent_name="researcher",
        step_type="tool_call",
        name="research",
        input_payload={"task": state.task},
    ) as finish:
        notes, token_usage = _llm_call(
            f"Research background information for this task:\n{state.task}"
        )
        state.research_notes.append(notes)
        state.tool_calls.append({"agent": "researcher", "notes": notes})
        state.total_tokens += token_usage["total_tokens"]
        finish({"notes": notes}, token_usage, None)
        return state


def summarize_node(state: AgentState, *, db: Session, trace_rec: Trace) -> AgentState:
    with traced_step(
        db,
        trace_rec=trace_rec,
        agent_name="summarizer",
        step_type="llm_call",
        name="summarize",
        input_payload={"notes": state.research_notes},
    ) as finish:
        joined_notes = "\n".join(state.research_notes)
        summary, token_usage = _llm_call(
            f"Summarize these notes into a concise brief:\n{joined_notes}"
        )
        state.summary = summary
        state.total_tokens += token_usage["total_tokens"]
        finish({"summary": summary}, token_usage, None)
        return state


def email_node(state: AgentState, *, db: Session, trace_rec: Trace) -> AgentState:
    with traced_step(
        db,
        trace_rec=trace_rec,
        agent_name="emailer",
        step_type="llm_call",
        name="draft_email",
        input_payload={"summary": state.summary, "email": state.email},
    ) as finish:
        if not state.email:
            body = "[NO EMAIL PROVIDED] Skipping email send."
            token_usage = {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0}
        else:
            prompt = f"Write a short, clear email to {state.email} summarizing:\n{state.summary}"
            body, token_usage = _llm_call(prompt)
        state.email_body = body
        state.total_tokens += token_usage["total_tokens"]
        finish({"email_body": body}, token_usage, None)
        return state


def build_agent_graph(db: Session, trace_rec: Trace) -> StateGraph:
    graph = StateGraph(AgentState)

    graph.add_node("planner", lambda s: planner_node(s, db=db, trace_rec=trace_rec))
    graph.add_node("research", lambda s: research_node(s, db=db, trace_rec=trace_rec))
    graph.add_node("summarize", lambda s: summarize_node(s, db=db, trace_rec=trace_rec))
    # Node id must not clash with state keys (e.g. `email` in AgentState), so use a distinct id.
    graph.add_node("send_email", lambda s: email_node(s, db=db, trace_rec=trace_rec))

    graph.set_entry_point("planner")
    graph.add_edge("planner", "research")
    graph.add_edge("research", "summarize")
    graph.add_edge("summarize", "send_email")
    graph.add_edge("send_email", END)

    compiled = graph.compile()
    return compiled


