# Raising AlgoVerse to the 2026 interview bar

## The bar

A senior system design interview today sounds like this: _design a distributed system that
processes 10 million requests a second, stays consistent during network partitions, survives a
region failure, and explain why your AI agent architecture won't take down production._

Four demands sit in that one sentence:

1. **Scale with numbers:** size every tier for 10M req/s, with headroom, hot keys and cost.
2. **Correctness under partitions:** say which operations stay consistent, which stay available,
   and prove it (quorums, leases, fencing, clocks, conflict resolution).
3. **Survive losing a whole region:** routing, replication lag, data-loss budget, failover
   capacity, and a rehearsed runbook.
4. **AI that can't break production:** bounded blast radius, budgets, kill switches, staged
   rollout, traceable and replayable behaviour.

## Review: where AlgoVerse stands

| Demand | Today | Gap |
|---|---|---|
| Scale with numbers | Napkin-math lesson; most examples run at 300–13,000 req/s; one case mentions 8M req/s | No end-to-end sizing at 10M req/s: per-tier capacity, fan-out, connection counts, bandwidth, hot keys, cost, headroom |
| Partitions and consistency | CAP, replication, consensus and transactions lessons; quorums in 3 files, fencing in 2, one CRDT mention | No consistency-model spectrum (linearizable → causal → eventual), no PACELC, no quorum maths, no clocks (skew, hybrid logical clocks), no split-brain lesson, no conflict resolution |
| Region failure | Redundancy lesson; "multi-region reads" and "DR drill" cases; RPO/RTO in a few places | No active-active design, no global traffic routing (GeoDNS, anycast), no failover capacity maths, no cells or blast radius, no region-evacuation runbook |
| AI in production | Gateway, RAG, agents (tools, step limits, approval), guardrails, evals; two agent cases | No fleet-level budgets and circuit breakers, kill switch, shadow and canary rollout for agents, sandboxed tool execution, scoped short-lived credentials, tool-supply-chain (MCP) risks, tracing and replay, agent SLOs, multi-agent failure modes |
| Interview practice | 15 Design Lab problems marked on graph properties; hints; own problems with AI review | One round per problem: no estimates to check, no follow-up curveballs, no regions on the canvas, no level rubric |

The fundamentals are solid. What's missing is **depth at scale and under failure**, and an
**interview format** that escalates the way real interviews do.

## The plan

Five pieces, each shippable on its own, in this order.

### A. Module 12 · Planet-scale systems (6 lessons)

| id | Lesson | Key ideas |
|---|---|---|
| capacity-planning | 10 million requests a second | Sizing each tier from the edge to storage; per-node throughput; fan-out and amplification; connection and port limits; bandwidth; hot keys at scale; headroom for failover; cost per million requests |
| consistency-models | Consistency, precisely | Linearizable, sequential, causal, read-your-writes, monotonic reads, eventual; PACELC; choosing per operation (balance check versus like count) |
| quorums-clocks | Quorums, leases and clocks | R + W > N; sloppy quorums, hinted handoff, read repair; clock skew; hybrid logical clocks; leases and fencing tokens; split brain and how to prevent it |
| conflict-resolution | When two regions disagree | Last-writer-wins and lost updates; version vectors; CRDTs (counters, sets, text); application-level merge |
| multi-region | Surviving a region failure | Active-passive versus active-active; global routing (GeoDNS, anycast, health-based failover); replication lag as a data-loss budget (RPO); recovery time (RTO); N+1 region capacity; static stability; data residency; evacuation runbooks |
| cells-blast-radius | Cells, blast radius and load shedding | Cell-based architecture; shuffle sharding; backpressure; load shedding and brownouts; graceful degradation; retry budgets at 10M req/s |

### B. AI systems upgrades (2 new lessons, 2 upgraded)

- **New: agents-in-production, "AI that can't take down production":** per-task scoped,
  short-lived credentials; sandboxed tool execution with egress limits; fleet-wide budgets and
  circuit breakers on tokens, tool calls and downstream writes; a kill switch; shadow, then canary,
  then staged rollout for prompt or model changes; tracing (each step a span) and deterministic
  replay; agent SLOs; protecting downstream systems from agent-driven retry storms.
- **New: multi-agent-systems:** orchestrator and workers, shared state and memory consistency,
  loops and deadlocks between agents, cost explosion, consensus between agents, when one agent is
  better.
- **Upgrade guardrails:** tool-supply-chain risks (poisoned tool descriptions, untrusted MCP
  servers), data exfiltration through tools, allow-listed egress.
- **Upgrade llm-calls:** multi-provider and multi-region failover for model calls; capacity
  reservations; graceful degradation when every model is down.

### C. Five interview-grade capstone case studies

Each states its numbers up front, decides consistency per operation, includes a partition step and
a region-loss step, and ends with interview follow-ups.

| id | Case | Covers |
|---|---|---|
| global-payments | Payments at 10M req/s that survive a region loss | capacity, idempotency, linearizable ledger writes, active-passive per shard, RPO 0 with synchronous replicas, region failover runbook |
| global-rate-limiter | A global API gateway and rate limiter at 10M req/s | cells, local counters with global reconciliation, accuracy versus availability under partition, shuffle sharding |
| ride-dispatch-partition | Ride dispatch through a network partition | geo-sharding, leases and fencing for driver assignment, split-brain prevention, degrading gracefully |
| collaborative-docs-global | A global collaborative editor, active-active | CRDTs, causal consistency, offline edits, region failure with no data loss |
| agent-platform | An AI agent platform for 50,000 companies that can't take down production | everything in B, plus tenant isolation, per-tenant cells, kill switch drill |

All existing case studies also gain an **"Interview follow-ups"** list of three curveballs (scale
×100, a partition, a region loss, or an AI twist), shown under the recap.

### D. Interview mode in the Design Lab

- **Regions on the canvas:** draw region frames (Region A, Region B); boxes inside belong to that
  region. New checks become possible: every stateful store exists in two regions; global traffic
  enters through a global load balancer or DNS; no synchronous call crosses regions on the hot path.
- **New boxes:** global load balancer / GeoDNS, cell, sandbox (agent tool runtime), policy engine,
  kill switch.
- **Multi-round problems**, scored per round and in total:
  1. **Requirements and estimates:** numeric answers (peak requests a second, storage per day,
     servers needed) marked within a tolerance, with the working shown after.
  2. **Base design:** today's graph checks.
  3. **Curveballs, one at a time:** "Traffic is now 10M req/s", "The link between regions is cut",
     "Region A is gone", "An agent now acts on this system". Each adds checks; the learner changes
     the design to pass them.
- **Level rubric:** the final report shows what a mid-level, senior and staff answer would add.
- **Five interview problems at launch**, matching the case studies in C.

### E. Refresh existing lessons

- **napkin-math:** add a worked 10M req/s example.
- **cap:** add PACELC and per-operation choices.
- **redundancy:** add region-level redundancy and point to the new module.
- **timeouts-retries:** add retry budgets at fleet scale.

## Size and order

| Piece | Size | Depends on |
|---|---|---|
| A. Planet-scale module | 6 lessons | — |
| B. AI upgrades | 2 new + 2 upgraded lessons | — |
| C. Capstone cases + follow-ups on all cases | 5 cases + ~110 short follow-up lists | A, B |
| D. Interview mode | editor work (regions, rounds, numeric answers) + 5 problems | A, C |
| E. Lesson refresh | 4 lessons edited | A |

Recommended order: **A + E** first (the theory everything else uses), then **B**, then **C**, then
**D**. Each ships as one pull request.

## Constraints

- Same rules as before: our own words, invented organisations, no references to outside sources;
  every number shown with its working.
- Every new lesson, case and problem passes the existing content tests (steps, quizzes, recap,
  concepts used) and accessibility checks.
- The site stays static; nothing needs a server.
