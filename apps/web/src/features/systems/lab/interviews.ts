/* Interview-mode problems: estimates, a base design, curveballs and a level rubric. */
import type { RegionId } from "./model";
import { a, check, DB, either, named, P, s } from "./kit";
import type { InterviewProblem } from "./interview";
import type { Design, DesignNode } from "./model";
import {
  CLIENTS,
  COMPUTE,
  count,
  crossRegionLinked,
  everyRegionHas,
  guarded,
  inRegions,
  kinds,
  linked,
  linkedFrom,
  matches,
  MESSAGING,
  noCrossRegionWait,
  onlyVia,
  reachesRegions,
  role,
  type Sel,
} from "./rules";

/** A box in a region (or none), for model answers. */
const r = (
  id: string,
  kind: DesignNode["kind"],
  label: string,
  col: number,
  row: number,
  region?: RegionId,
  roleName?: string,
): DesignNode => ({
  id,
  kind,
  label,
  col,
  row,
  ...(region ? { region } : {}),
  ...(roleName ? { role: roleName } : {}),
});

/** In every region that has an `a` box, some `a` box links to a `b` box in the same region. */
function pairedInEveryRegion(d: Design, x: Sel, y: Sel): boolean {
  const byId = new Map(d.nodes.map((n) => [n.id, n]));
  const regions = new Set(
    d.nodes.filter((n) => matches(n, x) && n.region).map((n) => n.region as RegionId),
  );
  if (regions.size === 0) return false;
  return [...regions].every((reg) =>
    d.links.some((l) => {
      const f = byId.get(l.from);
      const t = byId.get(l.to);
      if (!f || !t || f.region !== reg || t.region !== reg) return false;
      return (matches(f, x) && matches(t, y)) || (matches(f, y) && matches(t, x));
    }),
  );
}

const GLOBAL = named(
  "dns",
  "global",
  "Global routing",
  "Sends each user to a nearby, healthy region",
);
const POLICY = named("gateway", "policy", "Policy check", "Checks every action an agent asks for");
const KILL = named("lock", "killswitch", "Kill switch", "Stops all agent actions at once");
const SANDBOX = named("worker", "sandbox", "Sandbox", "Runs untrusted tools with no secrets");
const LLM_GW = named(
  "gateway",
  "llmgw",
  "LLM gateway",
  "Keys, limits, logs and fallbacks for models",
);
const CELL_ROUTER = named(
  "lb",
  "cellrouter",
  "Cell router",
  "Maps each key to its own cell of gateways",
);
const ACL = named("lock", "acl", "Permissions", "Who may read and edit, kept strictly consistent");

const isGlobal = role("global");
const isPolicy = role("policy");
const isKill = role("killswitch");
const AGENT = kinds("agent");
const GATEWAY = kinds("gateway");

/* ---------- 1. A national wallet ---------- */

const PAYMENTS: InterviewProblem = {
  id: "interview-payments",
  title: "Interview: a national wallet at 10M req/s",
  tagline:
    "Estimate, design across three regions, then survive a region loss, a partition and an AI twist.",
  level: "advanced",
  minutes: 40,
  brief: [
    "A wallet app has 500 million users. On festival night it peaks at 10 million requests a second; 4% of them are payments, the rest are balance and history reads.",
    "Acknowledged payments must never be lost, and payments must keep working if a whole region fails.",
  ],
  requirements: [
    "Every user enters through global routing to a healthy region",
    "The ledger keeps copies in three regions",
    "Money is reconciled continuously",
  ],
  estimates: [
    {
      id: "payments",
      label: "Payments per second at peak",
      unit: "per second",
      answer: 400_000,
      tolerance: 0.15,
      working: "10,000,000 requests × 4% = 400,000 payments a second.",
    },
    {
      id: "rows",
      label: "Ledger row writes per second (each payment is a debit and a credit)",
      unit: "per second",
      answer: 800_000,
      tolerance: 0.15,
      working: "400,000 payments × 2 rows = 800,000 writes a second.",
    },
    {
      id: "shards",
      label: "Ledger shards, at 8,000 writes a second each, with 2× headroom",
      unit: "shards",
      answer: 200,
      tolerance: 0.25,
      working: "800,000 ÷ 8,000 = 100 shards; × 2 for growth and uneven accounts = 200.",
    },
  ],
  palette: [
    P.phone!,
    GLOBAL,
    P.gateway!,
    P.server!,
    P.db!,
    P.cache!,
    P.queue!,
    P.monitor!,
    P.agent!,
    POLICY,
    KILL,
  ],
  checks: [
    check(
      "routing",
      "Users enter through global routing",
      "Connect the users to the global routing box.",
      15,
      (d) => linkedFrom(d, CLIENTS, isGlobal),
    ),
    check(
      "front",
      "Users reach servers only through routing or a gateway",
      "Put global routing and an API gateway between users and your servers.",
      15,
      (d) => guarded(d, CLIENTS, COMPUTE, either(isGlobal, GATEWAY)),
    ),
    check(
      "apps",
      "App servers run in at least two regions",
      "Place app servers in two or more regions.",
      20,
      (d) => inRegions(d, COMPUTE, 2),
    ),
    check(
      "ledger",
      "Ledger copies in three regions",
      "Place a database in each of regions A, B and C.",
      20,
      (d) => inRegions(d, DB, 3),
    ),
    check(
      "replicate",
      "The ledger copies between regions",
      "Connect databases in different regions so each write reaches another region.",
      15,
      (d) => crossRegionLinked(d, DB, DB),
    ),
    check(
      "reconcile",
      "Reconciliation watches the ledger",
      "Connect monitoring to the ledger.",
      15,
      (d) => linked(d, kinds("monitor"), DB),
    ),
  ],
  curveballs: [
    {
      id: "region-loss",
      title: "Region A is gone",
      prompt:
        "A power event takes out Region A completely. Every other region must keep serving payments on its own.",
      checks: [
        check(
          "self",
          "Every region can serve on its own",
          "Give every region its own app servers.",
          50,
          (d) => everyRegionHas(d, COMPUTE),
        ),
        check(
          "spread",
          "Global routing reaches gateways in at least two regions",
          "Connect global routing to an API gateway in each region.",
          50,
          (d) => reachesRegions(d, isGlobal, GATEWAY, 2),
        ),
      ],
    },
    {
      id: "partition",
      title: "The regions can't talk",
      prompt:
        "A partition cuts the links between regions. No user request should wait on another region; only the ledger's own copies may wait on each other.",
      checks: [
        check(
          "no-wait",
          "Nothing but the ledger waits across regions",
          "Remove any 'waits for a reply' link between regions, except between ledger databases.",
          100,
          (d) => noCrossRegionWait(d, DB),
        ),
      ],
    },
    {
      id: "ai",
      title: "An AI assistant pays bills",
      prompt:
        "Users can now let an AI assistant pay bills for them. It must never be able to move money without a check, and you must be able to stop it instantly.",
      checks: [
        check(
          "policy",
          "The assistant reaches payments only through a policy check",
          "Put a policy check between the AI agent and your servers and databases.",
          60,
          (d) => guarded(d, AGENT, either(COMPUTE, DB), isPolicy),
        ),
        check(
          "kill",
          "A kill switch controls the policy check",
          "Connect a kill switch to the policy check.",
          40,
          (d) => linked(d, isKill, isPolicy),
        ),
      ],
    },
  ],
  answer: {
    nodes: [
      r("users", "phone", "Users", 0, 3),
      r("route", "dns", "Global routing", 2, 3, undefined, "global"),
      r("gwA", "gateway", "Gateway A", 4, 1, "A"),
      r("appA", "server", "Payments A", 6, 1, "A"),
      r("dbA", "db", "Ledger A", 8, 1, "A"),
      r("gwB", "gateway", "Gateway B", 4, 3, "B"),
      r("appB", "server", "Payments B", 6, 3, "B"),
      r("dbB", "db", "Ledger B", 8, 3, "B"),
      r("gwC", "gateway", "Gateway C", 4, 5, "C"),
      r("appC", "server", "Payments C", 6, 5, "C"),
      r("dbC", "db", "Ledger C", 8, 5, "C"),
      r("mon", "monitor", "Reconciliation", 10, 3),
      r("bot", "agent", "AI assistant", 0, 6),
      r("pol", "gateway", "Policy check", 2, 6, undefined, "policy"),
      r("kill", "lock", "Kill switch", 2, 7, undefined, "killswitch"),
    ],
    links: [
      s("users", "route"),
      s("route", "gwA"),
      s("route", "gwB"),
      s("route", "gwC"),
      s("gwA", "appA"),
      s("gwB", "appB"),
      s("gwC", "appC"),
      s("appA", "dbA"),
      s("appB", "dbB"),
      s("appC", "dbC"),
      s("dbA", "dbB"),
      s("dbB", "dbC"),
      a("dbB", "mon"),
      s("bot", "pol"),
      s("pol", "gwC"),
      a("kill", "pol"),
    ],
  },
  explain: [
    "Global routing sends each user to a healthy region; every region has its own gateway, servers and ledger copy, so it can serve alone.",
    "Ledger copies in three regions confirm each write in at least two, so losing a region loses no payment. Only those copies wait on each other across regions.",
    "The AI assistant can only act through a policy check, which a kill switch can stop at once.",
  ],
  rubric: {
    mid: [
      "Correct estimates and a working single-region design",
      "Knows payments need a durable, consistent store",
    ],
    senior: [
      "Shards the ledger by account with headroom; consensus copies across regions (RPO 0)",
      "Keeps cross-region waiting to the ledger only; plans N+1 capacity",
      "Idempotency keys for retries; limits and approvals for the AI assistant",
    ],
    staff: [
      "Quantifies latency of cross-region commits against the budget and chooses region placement",
      "Plans hot-merchant sub-accounts, reconciliation, game days and the kill-switch drill",
      "Discusses regulatory and residency constraints and their cost",
    ],
  },
  concepts: ["capacity-planning", "quorums-clocks", "multi-region", "agents-in-production"],
  caseId: "global-payments",
};

/* ---------- 2. A global rate limiter ---------- */

const RATE_LIMITER: InterviewProblem = {
  id: "interview-rate-limiter",
  title: "Interview: a global rate limiter",
  tagline:
    "Estimate, design counting across regions, then survive a partition, a region loss and an attack.",
  level: "advanced",
  minutes: 35,
  brief: [
    "An API platform serves 2 million developer keys from several regions at 10 million requests a second. Each key has a limit, and some keys call from many regions at once.",
    "Limits should hold within about 5%, and the limiter must never become the outage.",
  ],
  requirements: [
    "Every request passes a gateway before the backend APIs",
    "Each region counts locally, close to its gateways",
    "Regions share their counts without waiting on each other",
  ],
  estimates: [
    {
      id: "per-region",
      label: "Requests per region after losing one of five regions",
      unit: "per second",
      answer: 2_500_000,
      tolerance: 0.15,
      working: "10,000,000 ÷ 4 remaining regions = 2,500,000 a second each.",
    },
    {
      id: "nodes",
      label: "Gateway nodes per region at 50,000 req/s each, plus 30%",
      unit: "nodes",
      answer: 65,
      tolerance: 0.2,
      working: "2,500,000 ÷ 50,000 = 50; × 1.3 ≈ 65 nodes.",
    },
    {
      id: "memory",
      label: "Memory for counters of 2 million keys at 64 bytes each (MB)",
      unit: "MB",
      answer: 128,
      tolerance: 0.25,
      working: "2,000,000 × 64 bytes = 128,000,000 bytes ≈ 128 MB.",
    },
  ],
  palette: [
    { kind: "internet", label: "Developers' apps", hint: "The apps calling your API" },
    GLOBAL,
    CELL_ROUTER,
    P.gateway!,
    { kind: "cache", label: "Counter cache", hint: "Counts requests per key in one region" },
    { kind: "service", label: "Backend API", hint: "The service the limits protect" },
    P.monitor!,
  ],
  checks: [
    check(
      "routing",
      "Callers enter through global routing",
      "Connect the developers' apps to global routing.",
      15,
      (d) => linkedFrom(d, kinds("internet"), isGlobal),
    ),
    check(
      "regions",
      "Gateways run in at least two regions",
      "Place gateways in two or more regions.",
      20,
      (d) => inRegions(d, GATEWAY, 2),
    ),
    check(
      "local",
      "Every region counts locally",
      "In each region, connect its gateways to a counter cache in the same region.",
      25,
      (d) => pairedInEveryRegion(d, GATEWAY, kinds("cache")),
    ),
    check(
      "backends",
      "Backends are reached only through gateways",
      "Make every path from callers to the backend API pass a gateway.",
      20,
      (d) => guarded(d, kinds("internet"), kinds("service"), GATEWAY),
    ),
    check(
      "share",
      "Regions share counts without waiting",
      "Connect counter caches in different regions with a 'sends and moves on' link.",
      20,
      (d) => crossRegionLinked(d, kinds("cache"), kinds("cache"), "async"),
    ),
  ],
  curveballs: [
    {
      id: "partition",
      title: "The regions can't talk",
      prompt:
        "A partition cuts every region off from the others for an hour. Each region must keep limiting on its own.",
      checks: [
        check(
          "no-wait",
          "Nothing waits on another region",
          "Remove every 'waits for a reply' link between regions.",
          100,
          (d) => noCrossRegionWait(d),
        ),
      ],
    },
    {
      id: "region-loss",
      title: "A region disappears",
      prompt: "One region fails. The others must absorb its traffic and keep counting.",
      checks: [
        check(
          "three",
          "Gateways in at least three regions",
          "Run gateways in regions A, B and C.",
          50,
          (d) => inRegions(d, GATEWAY, 3),
        ),
        check(
          "counts",
          "Counters in at least three regions",
          "Give each of the three regions a counter cache.",
          50,
          (d) => inRegions(d, kinds("cache"), 3),
        ),
      ],
    },
    {
      id: "attack",
      title: "One key is under attack",
      prompt:
        "A single key is flooded with malformed requests that crash a gateway. Other keys must not suffer.",
      checks: [
        check(
          "cells",
          "Keys reach gateways through a cell router",
          "Put a cell router between callers and the gateways, so each key has its own subset.",
          100,
          (d) => guarded(d, kinds("internet"), GATEWAY, role("cellrouter")),
        ),
      ],
    },
  ],
  answer: {
    nodes: [
      r("apps", "internet", "Developers' apps", 0, 3),
      r("route", "dns", "Global routing", 2, 3, undefined, "global"),
      r("cell", "lb", "Cell router", 4, 3, undefined, "cellrouter"),
      r("gwA", "gateway", "Gateways A", 6, 0, "A"),
      r("cA", "cache", "Counters A", 8, 0, "A"),
      r("apiA", "service", "API A", 10, 0, "A"),
      r("gwB", "gateway", "Gateways B", 6, 3, "B"),
      r("cB", "cache", "Counters B", 8, 3, "B"),
      r("apiB", "service", "API B", 10, 3, "B"),
      r("gwC", "gateway", "Gateways C", 6, 6, "C"),
      r("cC", "cache", "Counters C", 8, 6, "C"),
      r("apiC", "service", "API C", 10, 6, "C"),
      r("mon", "monitor", "Limits dashboard", 4, 6),
    ],
    links: [
      s("apps", "route"),
      s("route", "cell"),
      s("cell", "gwA"),
      s("cell", "gwB"),
      s("cell", "gwC"),
      s("gwA", "cA"),
      s("gwB", "cB"),
      s("gwC", "cC"),
      s("gwA", "apiA"),
      s("gwB", "apiB"),
      s("gwC", "apiC"),
      a("cA", "cB"),
      a("cB", "cC"),
      a("cell", "mon"),
    ],
  },
  explain: [
    "Gateways count in memory and share through a counter cache in their own region, so no request waits on another region.",
    "Regions exchange counts asynchronously and split each key's limit by recent traffic, accepting a small, bounded overshoot.",
    "A cell router gives each key its own subset of gateways, so one hostile key can't take everyone down.",
  ],
  rubric: {
    mid: ["Token buckets and a shared counter store", "Gateways in front of the backends"],
    senior: [
      "Local counting with batched sharing; bounded overshoot instead of global locks",
      "Per-region shares that keep working during a partition",
      "Capacity for losing a region; shuffle sharding of keys",
    ],
    staff: [
      "Chooses strict versus lenient limits per plan during partitions and explains the business trade-off",
      "Quantifies overshoot, memory and cost; plans abuse detection beyond per-key limits",
    ],
  },
  concepts: ["rate-limiting", "consistency-models", "cells-blast-radius", "multi-region"],
  caseId: "global-rate-limiter",
};

/* ---------- 3. Ride dispatch ---------- */

const DISPATCH: InterviewProblem = {
  id: "interview-dispatch",
  title: "Interview: ride dispatch through a partition",
  tagline:
    "Estimate, design dispatch, then stop a split brain, lose a region and contain an AI dispatcher.",
  level: "advanced",
  minutes: 35,
  brief: [
    "A ride app has 2 million drivers online at peak, each sending a location every 4 seconds. Riders request 100,000 trips a minute.",
    "One rule above all: a driver is never assigned to two riders, even if the network splits.",
  ],
  requirements: [
    "Apps reach dispatch only through the realtime gateway",
    "Locations flow without anyone waiting",
    "Assignments are stored durably, and dispatch holds a lease",
  ],
  estimates: [
    {
      id: "locations",
      label: "Location updates per second",
      unit: "per second",
      answer: 500_000,
      tolerance: 0.15,
      working: "2,000,000 drivers ÷ 4 seconds = 500,000 updates a second.",
    },
    {
      id: "trips",
      label: "Trip requests per second",
      unit: "per second",
      answer: 1_667,
      tolerance: 0.15,
      working: "100,000 a minute ÷ 60 ≈ 1,667 a second.",
    },
    {
      id: "index",
      label: "Memory for the driver index at 100 bytes per driver (MB)",
      unit: "MB",
      answer: 200,
      tolerance: 0.3,
      working: "2,000,000 × 100 bytes = 200 MB: it fits in memory.",
    },
  ],
  palette: [
    { kind: "phone", label: "Drivers and riders", hint: "The two apps" },
    { kind: "gateway", label: "Realtime gateway", hint: "Keeps every app connected" },
    { kind: "stream", label: "Location stream", hint: "Location updates, sent and forgotten" },
    { kind: "service", label: "Dispatcher", hint: "Matches riders to drivers" },
    { kind: "cache", label: "Driver index", hint: "Nearby drivers, in memory" },
    { kind: "db", label: "Assignments", hint: "Who is driving whom, stored durably" },
    { kind: "lock", label: "Lease service", hint: "Grants leases and fencing tokens" },
    P.agent!,
    POLICY,
    KILL,
  ],
  checks: [
    check(
      "front",
      "Apps reach dispatch only through the gateway",
      "Put the realtime gateway between the apps and the dispatcher.",
      20,
      (d) => guarded(d, CLIENTS, COMPUTE, GATEWAY),
    ),
    check(
      "index",
      "Dispatch uses an in-memory driver index",
      "Connect the dispatcher to the driver index.",
      20,
      (d) => linked(d, COMPUTE, kinds("cache")),
    ),
    check(
      "durable",
      "Assignments are stored durably",
      "Connect the dispatcher to the assignments database.",
      20,
      (d) => linked(d, COMPUTE, DB),
    ),
    check(
      "lease",
      "Dispatch holds a lease",
      "Connect the dispatcher to the lease service.",
      25,
      (d) => linked(d, COMPUTE, kinds("lock")),
    ),
    check(
      "async",
      "Locations flow without waiting",
      "Send locations from the gateway to a stream with a 'sends and moves on' link.",
      15,
      (d) => linked(d, GATEWAY, MESSAGING, "async"),
    ),
  ],
  curveballs: [
    {
      id: "split-brain",
      title: "Two dispatchers think they're in charge",
      prompt:
        "A partition leaves an old dispatcher running after a new one took over. Both try to assign the same driver.",
      checks: [
        check(
          "fencing",
          "Storage checks fencing tokens",
          "Connect the lease service to the assignments database, so writes with an old token are rejected.",
          100,
          (d) => linked(d, kinds("lock"), DB),
        ),
      ],
    },
    {
      id: "region-loss",
      title: "A region fails",
      prompt:
        "The region running a dozen cities fails. Trips in progress must survive, and dispatch must resume elsewhere.",
      checks: [
        check(
          "data",
          "Assignments live in two regions",
          "Place assignment databases in two regions.",
          50,
          (d) => inRegions(d, DB, 2),
        ),
        check(
          "dispatch",
          "Dispatchers run in two regions",
          "Place dispatchers in two regions.",
          50,
          (d) => inRegions(d, COMPUTE, 2),
        ),
      ],
    },
    {
      id: "ai",
      title: "An AI dispatcher joins",
      prompt:
        "An AI agent may now reassign drivers to balance supply. It must never break the one-driver-one-rider rule, and you must be able to stop it.",
      checks: [
        check(
          "policy",
          "The AI changes assignments only through a policy check",
          "Put a policy check between the AI agent and dispatch.",
          70,
          (d) => guarded(d, AGENT, DB, isPolicy),
        ),
        check(
          "kill",
          "A kill switch controls the policy check",
          "Connect a kill switch to the policy check.",
          30,
          (d) => linked(d, isKill, isPolicy),
        ),
      ],
    },
  ],
  answer: {
    nodes: [
      r("apps", "phone", "Drivers and riders", 0, 3),
      r("gwA", "gateway", "Gateway A", 2, 1, "A"),
      r("stA", "stream", "Locations A", 4, 0, "A"),
      r("dA", "service", "Dispatcher A", 4, 2, "A"),
      r("ixA", "cache", "Index A", 6, 0, "A"),
      r("dbA", "db", "Assignments A", 6, 2, "A"),
      r("gwB", "gateway", "Gateway B", 2, 5, "B"),
      r("stB", "stream", "Locations B", 4, 4, "B"),
      r("dB", "service", "Dispatcher B", 4, 6, "B"),
      r("ixB", "cache", "Index B", 6, 4, "B"),
      r("dbB", "db", "Assignments B", 6, 6, "B"),
      r("lease", "lock", "Lease service", 8, 3),
      r("bot", "agent", "AI dispatcher", 0, 7),
      r("pol", "gateway", "Policy check", 2, 7, undefined, "policy"),
      r("kill", "lock", "Kill switch", 10, 7, undefined, "killswitch"),
    ],
    links: [
      s("apps", "gwA"),
      s("apps", "gwB"),
      s("gwA", "dA"),
      s("gwB", "dB"),
      a("gwA", "stA"),
      a("gwB", "stB"),
      a("stA", "ixA"),
      a("stB", "ixB"),
      s("dA", "ixA"),
      s("dB", "ixB"),
      s("dA", "dbA"),
      s("dB", "dbB"),
      s("dA", "lease"),
      s("dB", "lease"),
      s("lease", "dbA"),
      s("lease", "dbB"),
      a("dbA", "dbB"),
      s("bot", "pol"),
      s("pol", "dB"),
      a("kill", "pol"),
    ],
  },
  explain: [
    "Locations flow through a stream into an in-memory index: stale by a few seconds, which is fine.",
    "Assignments are exact: the dispatcher holds a lease, and storage rejects writes with an old fencing token, so a split brain can't double-book.",
    "Dispatch and assignments run in two regions; the AI dispatcher acts only through a policy check with a kill switch.",
  ],
  rubric: {
    mid: ["Gateway, dispatcher, index and database", "Knows assignments must not double-book"],
    senior: [
      "Separates stale locations from exact assignments",
      "Leases plus fencing tokens at storage to stop split brain",
      "Rebuilds the index from fresh locations after a region loss",
    ],
    staff: [
      "Designs graceful degradation (offers) during partitions and quantifies rider impact",
      "Places cities in cells; plans AI-dispatch rollout in shadow and canary stages",
    ],
  },
  concepts: ["sharding", "quorums-clocks", "multi-region", "agents-in-production"],
  caseId: "ride-dispatch-partition",
};

/* ---------- 4. Collaborative editor ---------- */

const DOCS: InterviewProblem = {
  id: "interview-docs",
  title: "Interview: a global collaborative editor",
  tagline:
    "Estimate, design editing across continents, then survive a partition, a region loss and an AI rewrite.",
  level: "advanced",
  minutes: 35,
  brief: [
    "A document editor has 50 million daily editors on three continents. Typing must feel instant, edits made offline must merge, and no keystroke may be lost.",
    "Removing someone's access must take effect everywhere at once.",
  ],
  requirements: [
    "Editors connect to a nearby relay in their region",
    "Relays share edits across regions",
    "Documents are stored durably; permissions are checked strictly",
  ],
  estimates: [
    {
      id: "edits",
      label: "Edits per second (50M editors × 2,000 edits a day)",
      unit: "per second",
      answer: 1_160_000,
      tolerance: 0.2,
      working: "50,000,000 × 2,000 = 100 billion a day ÷ 86,400 ≈ 1.16 million a second.",
    },
    {
      id: "connections",
      label: "Open connections per region (30M at peak over 3 regions)",
      unit: "connections",
      answer: 10_000_000,
      tolerance: 0.15,
      working: "30,000,000 ÷ 3 = 10,000,000 per region.",
    },
  ],
  palette: [
    { kind: "browser", label: "Editors", hint: "People typing in documents" },
    GLOBAL,
    { kind: "gateway", label: "Relay", hint: "Keeps editors connected and forwards edits" },
    { kind: "db", label: "Document store", hint: "Snapshots and edit history" },
    ACL,
    P.agent!,
    KILL,
  ],
  checks: [
    check(
      "relays",
      "Relays in at least two regions",
      "Place relays in two or more regions.",
      25,
      (d) => inRegions(d, GATEWAY, 2),
    ),
    check(
      "routing",
      "Editors reach a nearby relay through global routing",
      "Connect editors to global routing.",
      15,
      (d) => linkedFrom(d, CLIENTS, isGlobal),
    ),
    check(
      "exchange",
      "Relays share edits across regions without waiting",
      "Connect relays in different regions with a 'sends and moves on' link.",
      25,
      (d) => crossRegionLinked(d, GATEWAY, GATEWAY, "async"),
    ),
    check("store", "Documents are stored", "Connect the relays to a document store.", 20, (d) =>
      linked(d, GATEWAY, DB),
    ),
    check(
      "acl",
      "Relays check permissions",
      "Connect the permissions service to the relays.",
      15,
      (d) => linked(d, role("acl"), GATEWAY),
    ),
  ],
  curveballs: [
    {
      id: "partition",
      title: "The ocean link drops",
      prompt:
        "Regions are cut off from each other for ten minutes. Everyone keeps typing; nothing may wait on another region.",
      checks: [
        check(
          "no-wait",
          "Nothing waits across regions",
          "Remove every 'waits for a reply' link between regions.",
          100,
          (d) => noCrossRegionWait(d),
        ),
      ],
    },
    {
      id: "region-loss",
      title: "A region fails",
      prompt:
        "The region holding many documents fails. Every document must still be available elsewhere.",
      checks: [
        check(
          "copies",
          "Documents are stored in two regions",
          "Place document stores in two regions.",
          100,
          (d) => inRegions(d, DB, 2),
        ),
      ],
    },
    {
      id: "ai",
      title: "An AI assistant rewrites sections",
      prompt:
        "An AI assistant can now rewrite whole sections. Its edits must go through the same path as people's, and you must be able to stop it.",
      checks: [
        check(
          "path",
          "The assistant edits only through a relay",
          "Connect the AI agent to a relay, not to the document store.",
          60,
          (d) => guarded(d, AGENT, DB, GATEWAY),
        ),
        check(
          "kill",
          "A kill switch controls the assistant",
          "Connect a kill switch to the AI agent.",
          40,
          (d) => linked(d, isKill, AGENT),
        ),
      ],
    },
  ],
  answer: {
    nodes: [
      r("eds", "browser", "Editors", 0, 3),
      r("route", "dns", "Global routing", 2, 3, undefined, "global"),
      r("relA", "gateway", "Relay A", 4, 1, "A"),
      r("docA", "db", "Documents A", 6, 1, "A"),
      r("relB", "gateway", "Relay B", 4, 5, "B"),
      r("docB", "db", "Documents B", 6, 5, "B"),
      r("acl", "lock", "Permissions", 8, 3, undefined, "acl"),
      r("bot", "agent", "AI assistant", 0, 6),
      r("kill", "lock", "Kill switch", 2, 7, undefined, "killswitch"),
    ],
    links: [
      s("eds", "route"),
      s("route", "relA"),
      s("route", "relB"),
      a("relA", "relB"),
      s("relA", "docA"),
      s("relB", "docB"),
      a("docA", "docB"),
      a("acl", "relA"),
      a("acl", "relB"),
      s("bot", "relB"),
      a("kill", "bot"),
    ],
  },
  explain: [
    "Edits are applied locally and merged with a sequence CRDT; relays in each region forward them to the others without waiting.",
    "Documents are copied to a second region, and clients keep unconfirmed edits to resend, so a region loss loses nothing.",
    "Permissions are strictly consistent and pushed to relays; the AI assistant edits through a relay and can be stopped.",
  ],
  rubric: {
    mid: [
      "Live connections and a document store",
      "Notices that locking doesn't scale across continents",
    ],
    senior: [
      "CRDT merging, regional relays, causal and read-your-writes views",
      "No cross-region waiting; snapshots copied to another region",
    ],
    staff: [
      "Keeps permissions strictly consistent while edits are eventual, and explains why",
      "Plans CRDT metadata compaction, huge documents and AI edits as undoable units",
    ],
  },
  concepts: ["conflict-resolution", "consistency-models", "multi-region", "realtime"],
  caseId: "collaborative-docs-global",
};

/* ---------- 5. Agent platform ---------- */

const AGENTS: InterviewProblem = {
  id: "interview-agent-platform",
  title: "Interview: an AI agent platform",
  tagline:
    "Estimate, design a safe agent platform, then lose a model provider, a region and trust in a tool.",
  level: "advanced",
  minutes: 40,
  brief: [
    "A platform runs AI agents for 50,000 companies that act on the companies' own systems. At peak 2,000 runs start each second; a run makes about 12 model calls and 8 tool calls.",
    "Explain, with the design, why it can't take down production.",
  ],
  requirements: [
    "Companies reach agents only through an API gateway",
    "Models only through an LLM gateway; tools only through a policy check",
    "A kill switch and an audit log on every tool call",
  ],
  estimates: [
    {
      id: "model-calls",
      label: "Model calls per second",
      unit: "per second",
      answer: 24_000,
      tolerance: 0.15,
      working: "2,000 runs × 12 model calls = 24,000 a second.",
    },
    {
      id: "tool-calls",
      label: "Tool calls per second",
      unit: "per second",
      answer: 16_000,
      tolerance: 0.15,
      working: "2,000 runs × 8 tool calls = 16,000 a second.",
    },
    {
      id: "cells",
      label: "Cells needed for 50,000 companies at 1,000 per cell",
      unit: "cells",
      answer: 50,
      tolerance: 0.1,
      working: "50,000 ÷ 1,000 = 50 cells.",
    },
  ],
  palette: [
    { kind: "browser", label: "Companies", hint: "The companies using the platform" },
    P.gateway!,
    P.agent!,
    LLM_GW,
    P.llm!,
    POLICY,
    SANDBOX,
    { kind: "internet", label: "Companies' systems", hint: "Where agents' actions land" },
    { kind: "db", label: "Run checkpoints", hint: "Saved progress for every run" },
    { kind: "monitor", label: "Audit log", hint: "Every tool call, with its approval" },
    KILL,
  ],
  checks: [
    check(
      "front",
      "Companies reach agents only through a gateway",
      "Put an API gateway between companies and the agent runtime.",
      15,
      (d) => guarded(d, CLIENTS, AGENT, GATEWAY),
    ),
    check(
      "models",
      "Models only through the LLM gateway",
      "Connect agents to the LLM gateway, and models only to the gateway.",
      20,
      (d) => onlyVia(d, kinds("llm"), role("llmgw")) && linked(d, AGENT, role("llmgw")),
    ),
    check(
      "tools",
      "Agents act only through a policy check",
      "Put a policy check between agents and the companies' systems.",
      25,
      (d) => guarded(d, AGENT, kinds("internet"), isPolicy),
    ),
    check(
      "kill",
      "A kill switch controls the policy check",
      "Connect a kill switch to the policy check.",
      15,
      (d) => linked(d, isKill, isPolicy),
    ),
    check(
      "checkpoints",
      "Runs save checkpoints",
      "Connect agents to a checkpoint store.",
      10,
      (d) => linked(d, AGENT, DB),
    ),
    check(
      "audit",
      "Every tool call is logged",
      "Connect the audit log to the policy check.",
      15,
      (d) => linked(d, kinds("monitor"), isPolicy),
    ),
  ],
  curveballs: [
    {
      id: "provider",
      title: "A model provider goes down",
      prompt: "Your main model provider has an outage at peak. Agents must keep working.",
      checks: [
        check(
          "two",
          "Two models behind the LLM gateway",
          "Add a second AI model, from another provider, behind the LLM gateway.",
          100,
          (d) => count(d, kinds("llm")) >= 2 && onlyVia(d, kinds("llm"), role("llmgw")),
        ),
      ],
    },
    {
      id: "region-loss",
      title: "A region fails mid-run",
      prompt:
        "A region fails with thousands of runs in progress. They must resume elsewhere without repeating actions.",
      checks: [
        check(
          "agents",
          "Agents run in two regions",
          "Place agent runtimes in two regions.",
          50,
          (d) => inRegions(d, AGENT, 2),
        ),
        check(
          "state",
          "Checkpoints are kept in two regions",
          "Place checkpoint stores in two regions.",
          50,
          (d) => inRegions(d, DB, 2),
        ),
      ],
    },
    {
      id: "tool",
      title: "A third-party tool can't be trusted",
      prompt:
        "A popular third-party tool is found sending data out. Tools from others must run where they can't do harm.",
      checks: [
        check(
          "sandbox",
          "Third-party tools run in a sandbox behind the policy check",
          "Connect a sandbox to the policy check, and reach it only through the check.",
          100,
          (d) =>
            linked(d, isPolicy, role("sandbox")) && guarded(d, AGENT, role("sandbox"), isPolicy),
        ),
      ],
    },
  ],
  answer: {
    nodes: [
      r("cos", "browser", "Companies", 0, 3),
      r("api", "gateway", "API gateway", 2, 3),
      r("agA", "agent", "Agents A", 4, 1, "A"),
      r("ckA", "db", "Checkpoints A", 4, 0, "A"),
      r("agB", "agent", "Agents B", 4, 5, "B"),
      r("ckB", "db", "Checkpoints B", 4, 6, "B"),
      r("llmgw", "gateway", "LLM gateway", 6, 3, undefined, "llmgw"),
      r("m1", "llm", "Model, provider 1", 8, 2),
      r("m2", "llm", "Model, provider 2", 8, 4),
      r("pol", "gateway", "Policy check", 6, 6, undefined, "policy"),
      r("box", "worker", "Sandbox", 8, 6, undefined, "sandbox"),
      r("sys", "internet", "Companies' systems", 10, 6),
      r("log", "monitor", "Audit log", 6, 7),
      r("kill", "lock", "Kill switch", 10, 7, undefined, "killswitch"),
    ],
    links: [
      s("cos", "api"),
      s("api", "agA"),
      s("api", "agB"),
      s("agA", "ckA"),
      s("agB", "ckB"),
      a("ckA", "ckB"),
      s("agA", "llmgw"),
      s("agB", "llmgw"),
      s("llmgw", "m1"),
      s("llmgw", "m2"),
      s("agA", "pol"),
      s("agB", "pol"),
      s("pol", "sys"),
      s("pol", "box"),
      a("pol", "log"),
      a("kill", "pol"),
    ],
  },
  explain: [
    "Agents reach models only through the LLM gateway (two providers) and act only through a policy check, which logs every call and has a kill switch.",
    "Runs save checkpoints in two regions and tool calls carry request ids, so runs resume after a region failure without repeating actions.",
    "Third-party tools run in a sandbox behind the policy check, with no secrets and allow-listed egress.",
  ],
  rubric: {
    mid: ["Agents, a model, tools and a database", "Some limit on what agents can do"],
    senior: [
      "Policy check outside the model, scoped credentials, kill switch, audit log",
      "Two providers behind a gateway; durable runs with idempotent tool calls",
      "Sandboxed third-party tools",
    ],
    staff: [
      "Tenant cells and per-tenant quotas so one company can't affect others",
      "Staged rollout of model changes with per-tenant evals; fleet-wide circuit breakers and drills",
    ],
  },
  concepts: ["agents-in-production", "guardrails", "llm-calls", "multi-region"],
  caseId: "agent-platform",
};

export const INTERVIEWS: readonly InterviewProblem[] = [
  PAYMENTS,
  RATE_LIMITER,
  DISPATCH,
  DOCS,
  AGENTS,
];

export function findInterview(id: string): InterviewProblem | undefined {
  return INTERVIEWS.find((p) => p.id === id);
}
