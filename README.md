## Agent Observability Dashboard

“The project that shows you can debug AI systems at 2 AM.”

This repo contains a small multi-agent system (research → summarize → email) with **full observability**:

- **Trace every agent decision**
- **Log every tool call with inputs/outputs**
- **Track latency per step**
- **Show token usage + cost**
- **Visualize agent flow as a graph**

The stack:

- **Backend**: Python, FastAPI, LangChain/LangGraph, OpenTelemetry
- **Frontend**: React + TypeScript (Vite)
- **Storage**: PostgreSQL for structured traces
- **Infra**: Docker + Docker Compose

You can run a task, inspect the end-to-end trace in the dashboard, replay failures, and experiment with basic anomaly detection and cost estimation.


