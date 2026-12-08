# WebIntentOS — Intent-Native Enterprise Operations Console

**WebIntentOS** is an intent-native web application kernel where users express a goal and the platform dynamically constructs and executes the shortest valid interaction workflow—directly manipulating live React state and SQLite persistence, never acting as a superficial chatbot overlay.

## Architecture

```mermaid
flowchart LR
    U["User Goal (⌘K Command Bar)"] --> II["Contextual Intent Interpreter"]
    II -->|"Goal Spec + Ambiguities"| WP["State-Aware Shortest-Path DAG Planner"]
    CR["Declarative Capability Registry"] --> WP
    WP -->|"Candidate DAG + Pruned Steps"| PG["RBAC + ABAC Policy Gate"]
    PG -->|"Denied (403)"| UI["Policy Block & Audit Log"]
    PG -->|"Amount ≥ Threshold"| HITL["Native <dialog> HITL Approval"]
    PG -->|"Allowed"| EX["Parallel DAG Executor (SSE + Dry-Run)"]
    HITL -->|"Approved"| EX
    EX -->|"Mutate"| AS["Live Zustand App State"]
    EX -->|"Persist"| DB["SQLite Ledger (node:sqlite)"]
    EX -->|"Verify Invariants"| SV["Post-Condition Verifier"]
    SV -->|"Pass"| AL["SHA-256 Hash-Chained Audit Trail"]
    SV -->|"Fail"| REC["Self-Healing (Retry / Fallback / Rollback)"]
```

## Challenge Requirement Matrix

| Required Capability | Implementation |
| :--- | :--- |
| **Intent interpretation** | [interpreter.ts](src/kernel/intent/interpreter.ts) — Extracts entities, constraints, ambiguities, and contextual follow-ups (`"retry it"`, `"export as json"`). |
| **Workflow generation** | [dag-planner.ts](src/kernel/planner/dag-planner.ts) — Synthesizes minimal single-domain, cross-domain, and parallel fan-out DAGs while pruning already-satisfied steps. |
| **Permission validation** | [rbac.ts](src/kernel/rbac.ts) — Pre-flight RBAC + live ABAC amount thresholds (`$1k / $5k / $20k`) and native `<dialog>` HITL approval gates. |
| **Application/API execution** | [registry.ts](src/kernel/capabilities/registry.ts) & [runtime.ts](src/kernel/executor/runtime.ts) — Streams live SSE step execution, mutating Zustand UI state & SQLite (`node:sqlite`), with Shadow Dry-Run support. |
| **State verification** | [registry.ts](src/kernel/capabilities/registry.ts) — Every capability declares a `verify(before, after, input, output)` post-condition assertion and emits RFC 6902 JSON-Patch diffs. |
| **Failure handling** | [runtime.ts](src/kernel/executor/runtime.ts) — Auto-retry with backoff, fallback routing (`payments.inspectWebhookArchive`), structured clarification prompts, and reverse-order compensating rollbacks. |
| **Action history** | [audit.ts](src/kernel/db/audit.ts) & [AuditView.tsx](src/components/views/AuditView.tsx) — SHA-256 hash-chained audit ledger with **Replay Trace** and live **Tamper Test** verification. |

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000` and click **Guided Tour** or **How It Works** in the header.

## Verification

```bash
npm run typecheck
npm test
npm run build
```
