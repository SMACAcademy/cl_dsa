import { link, node, type CaseStudy } from "../model";
import { caseStudy } from "./builder";

const both = (from: string, to: string, rate = 2) =>
  link(from, to, { kind: "request", rate }, { kind: "response", back: true, rate });

const tokens = (from: string, to: string, rate = 2) =>
  link(from, to, { kind: "request", rate: 1 }, { kind: "token", back: true, rate: rate + 1 });

/* ============ Capstones after Planet-scale systems ============ */

const THREE = [
  { label: "Region A", x1: -1.6, y1: -4.2, x2: 4.2, y2: -1.6, hue: "blue" as const },
  { label: "Region B", x1: -1.6, y1: -1.1, x2: 4.2, y2: 1.5, hue: "green" as const },
  { label: "Region C", x1: -1.6, y1: 2, x2: 4.2, y2: 4.4, hue: "amber" as const },
];

export const GLOBAL_PAYMENTS: CaseStudy = caseStudy(
  {
    id: "global-payments",
    title: "A national wallet at 10 million requests a second",
    tagline:
      "Capstone: festival night, 400,000 payments a second, three regions, and not one rupee lost or created when a region fails.",
    minutes: 16,
    level: "advanced",
    tier: "capstone",
    concepts: [
      "capacity-planning",
      "consistency-models",
      "sharding",
      "quorums-clocks",
      "multi-region",
      "timeouts-retries",
      "observability",
    ],
    learn: [
      "Size a ledger for 400,000 payments a second",
      "Keep money exact across shards, partitions and a lost region",
      "Answer the interview's hardest follow-ups with numbers",
    ],
  },
  [
    {
      kind: "setup",
      short: "The brief",
      uses: "capacity-planning",
      title: "Festival night",
      body: [
        "A national wallet has 500 million users. On festival night it peaks at **10 million requests a second**: 96% are reads (balances, history, offers) and 4%, about **400,000 a second**, are payments. Answers must come within 300 ms for 99% of requests.",
        "The rules: never lose an acknowledged payment (RPO 0), never create or destroy money, and keep taking payments if a whole region fails.",
      ],
      add: [
        node("users", "phone", "500M users", -4.6, 0, { sub: "10M req/s peak" }),
        node("gw", "gateway", "API gateway", -2.6, 0),
        node("ledger", "db", "Ledger", 1.2, 0, { sub: "?" }),
      ],
      link: [both("users", "gw", 4), both("gw", "ledger", 3)],
    },
    {
      kind: "technique",
      short: "Sizing",
      uses: "capacity-planning",
      title: "Sizing the ledger",
      body: [
        "Every payment writes two ledger rows: a debit and a credit, so 400,000 payments are 800,000 row writes a second. If one shard commits 8,000 rows a second safely, that is 100 shards; doubled for growth and uneven accounts, **200 shards**.",
        "Reads are different: balances can't come from an edge cache, but 9.6 million reads a second can come from replicas in each region, sized like any read tier.",
      ],
      table: {
        head: ["Quantity", "Working", "Result"],
        rows: [
          ["Payments per second", "10M × 4%", "400,000"],
          ["Ledger row writes", "× 2 (debit + credit)", "800,000 / s"],
          ["Shards", "800k ÷ 8k, × 2", "200"],
        ],
      },
      set: { ledger: { sub: "200 shards" } },
    },
    {
      kind: "solution",
      short: "Per operation",
      uses: "consistency-models",
      title: "A different promise for each operation",
      body: [
        "The balance used to approve a payment must be **linearizable**: two payments racing on different copies must never both see enough money. The history list is **causal** (a refund never appears before its payment). Reward points and offers are **eventual**.",
        "Only the small, critical part pays the price of strong consistency.",
      ],
      add: [node("reads", "db", "Read replicas", 1.2, 2.6, { sub: "history, offers" })],
      link: [both("gw", "reads", 4)],
    },
    {
      kind: "solution",
      short: "Shards",
      uses: "sharding",
      title: "Shard by account, move money with holds",
      body: [
        "Accounts are spread over the 200 shards by a hash of the account id. A payment between accounts on different shards is two steps: place a **hold** on the payer's shard, then credit the payee's shard and release the hold, using an outbox so each step happens exactly once.",
        "A payment is either completed on both sides or undone; money never appears or vanishes in between.",
      ],
      set: { ledger: { label: "Ledger shards", sub: "hash(account) → 1 of 200" } },
    },
    {
      kind: "technique",
      short: "Quorums",
      uses: "quorums-clocks",
      title: "Five copies, across three regions",
      body: [
        "Each shard is a consensus group of 5 copies: 2 in Region A, 2 in B, 1 in C. A write commits when 3 copies have it, which always includes at least one other region. So every acknowledged payment survives the loss of any one region: **RPO 0**.",
        "The regions are chosen within one country, about 20–30 ms apart, so the extra round trip fits the 300 ms budget.",
      ],
      zones: THREE,
      set: { ledger: { label: "Shard leader", sub: "1 of 5 copies" } },
      add: [
        node("a2", "db", "Copy 2 (A)", 3.4, -2.8),
        node("b1", "db", "Copies 3–4 (B)", 3.4, 0.2),
        node("c1", "db", "Copy 5 (C)", 3.4, 3.2),
      ],
      link: [
        link("ledger", "a2", "copy"),
        link("ledger", "b1", "copy"),
        link("ledger", "c1", "copy"),
      ],
    },
    {
      kind: "case",
      short: "Partition",
      uses: "quorums-clocks",
      title: "Region C is cut off",
      body: [
        "A fibre cut isolates Region C. Its single copy of each shard can't reach a majority, so it can't commit anything; shards whose leader was in C elect a new leader in A or B within seconds. Leaders hold time-limited leases, and every write carries a fencing token, so an isolated old leader can't commit.",
        "Users near C are routed to A and B. Balances in C stay readable, marked with an “as of” time.",
      ],
      set: { c1: { state: "dim", badge: "minority: read-only" } },
      unlink: ["ledger>c1"],
      link: [link("ledger", "c1", { cut: true })],
    },
    {
      kind: "case",
      short: "Region lost",
      uses: "multi-region",
      title: "Region A is gone",
      body: [
        "Region A, with two copies of every shard, goes down completely. B and C still hold 3 of 5 copies, a majority, so every shard keeps committing after a leader election of a few seconds. No acknowledged payment is lost.",
        "B and C were each sized to carry half of all traffic, so the festival goes on. Global routing moved users within a minute.",
      ],
      set: {
        ledger: { state: "down", badge: "region A lost" },
        a2: { state: "down" },
        b1: { state: "lit", badge: "new leader" },
        c1: { state: "ok", badge: "" },
      },
      link: [link("ledger", "c1", "copy"), both("gw", "b1", 3)],
      metrics: [
        { label: "Payments lost", value: "0", tone: "good" },
        { label: "Time without payments", value: "≈ 5 s", tone: "good" },
      ],
    },
    {
      kind: "technique",
      short: "Retries",
      uses: "timeouts-retries",
      title: "Retries that never pay twice",
      body: [
        "During the failover, thousands of phones time out and retry. Every payment carries an **idempotency key** chosen by the phone; each shard stores the keys it has processed for 24 hours and returns the original result for a repeat. Retries are capped per client, with growing waits.",
      ],
      code: [
        "if seen(key): return original_result(key)   # a retry",
        "result = transfer(payer, payee, amount)",
        "remember(key, result)",
      ],
    },
    {
      kind: "problem",
      short: "Hot account",
      uses: "sharding",
      title: "One merchant, 50,000 payments a second",
      body: [
        "A festival sale sends 50,000 payments a second to one merchant's account, far past one shard's 8,000. The merchant's account is split into 64 **sub-accounts** on different shards; each payment credits one at random, and the merchant's balance is their sum.",
      ],
      set: { ledger: { state: "ok", badge: "" }, b1: { badge: "merchant: 64 sub-accounts" } },
    },
    {
      kind: "solution",
      short: "Reconcile",
      uses: "observability",
      title: "Prove the money every minute",
      body: [
        "Every minute, a job checks each shard: total debits equal total credits, holds are all released or explained, and the sum of all balances matches the money that entered and left the system. Any difference pages a person and pauses the affected shard's payouts.",
      ],
      add: [node("rec", "monitor", "Reconciliation", -2.6, 3.2, { sub: "every minute" })],
      link: [link("b1", "rec", "event")],
      quiz: {
        question: "Why place 2 copies in A, 2 in B and 1 in C rather than all 5 in one region?",
        options: [
          "To make reads faster",
          "So a majority of 3 always includes another region, and losing any one region leaves a majority",
          "Because one region can only hold 2 copies",
        ],
        answer: 1,
        why: "Commits need 3 of 5. With 2–2–1, any commit spans two regions, and any single region's loss leaves at least 3 copies, so no acknowledged write is lost and writes continue.",
      },
    },
    {
      kind: "recap",
      short: "Recap",
      title: "Money that survives anything",
      body: ["Each decision answers one of the interviewer's demands, with numbers."],
      table: {
        head: ["Demand", "Decision", "Lesson"],
        rows: [
          ["400k payments/s", "200 shards, sized with headroom", "10 million requests a second"],
          ["No double spending", "linearizable balance checks only", "Consistency, precisely"],
          ["Cross-shard transfers", "holds, outbox, exactly-once steps", "Sharding"],
          ["RPO 0, partitions", "5 copies 2-2-1, leases, fencing", "Quorums, leases and clocks"],
          ["Lose a region", "majority survives; N+1 capacity", "Surviving a region failure"],
          ["Safe retries", "idempotency keys, capped retries", "Timeouts and retries"],
          ["Prove it", "per-minute reconciliation", "Observability"],
        ],
      },
    },
  ],
);

export const GLOBAL_RATE_LIMITER: CaseStudy = caseStudy(
  {
    id: "global-rate-limiter",
    title: "A global API gateway and rate limiter at 10M req/s",
    tagline:
      "Capstone: two million API keys, five regions, limits that hold within a few per cent, and a gateway that never becomes the outage.",
    minutes: 14,
    level: "advanced",
    tier: "capstone",
    concepts: [
      "rate-limiting",
      "capacity-planning",
      "consistency-models",
      "cells-blast-radius",
      "multi-region",
    ],
    learn: [
      "Why one central counter can't work at 10M req/s",
      "Local, regional and global counting with bounded error",
      "Keeping limits sensible during a partition or a region loss",
    ],
  },
  [
    {
      kind: "setup",
      short: "The brief",
      title: "Two million keys, five regions",
      body: [
        "An API platform serves 2 million developer keys from 5 regions, peaking at 10 million requests a second. Each key has a limit, such as 6,000 requests a minute, and some keys call from several regions at once. Limits should hold within about 5%, and the gateway must add under 2 ms.",
      ],
      add: [
        node("devs", "internet", "Developers' apps", -4.6, 0, { sub: "2M keys" }),
        node("gw", "gateway", "Gateways", -1.6, 0, { sub: "5 regions" }),
        node("apis", "service", "Backend APIs", 2.4, 0),
      ],
      link: [both("devs", "gw", 4), both("gw", "apis", 3)],
    },
    {
      kind: "problem",
      short: "Central",
      uses: "rate-limiting",
      title: "One counter store for everything",
      body: [
        "The first design checks a central counter store on every request: 10 million increments a second through one cluster, a cross-region round trip for most callers, and one place whose failure stops every API.",
      ],
      add: [node("central", "cache", "Central counters", -1.6, -3, { sub: "10M ops/s" })],
      link: [both("gw", "central", 4)],
      set: { central: { state: "hot" } },
    },
    {
      kind: "solution",
      short: "Local",
      uses: "rate-limiting",
      title: "Count locally first",
      body: [
        "Each gateway node keeps a **token bucket** per key in its own memory and decides instantly. Nodes in a region share their counts through a regional counter cache every 100 ms, in batches, not per request. Within a region, error stays around 1–2%.",
      ],
      remove: ["central"],
      add: [
        node("regional", "cache", "Regional counters", -1.6, -3, { sub: "batched every 100 ms" }),
      ],
      link: [link("gw", "regional", "event")],
    },
    {
      kind: "technique",
      short: "Global",
      uses: "consistency-models",
      title: "Global limits, eventually consistent",
      body: [
        "Regions exchange per-key totals every second. Each region gets a **share** of a key's limit in proportion to where its traffic came from recently, and adjusts every second. This is eventual consistency on purpose: a key can overshoot briefly, by a bounded amount (here at most 5%), in exchange for never waiting on another region.",
      ],
      zones: [
        { label: "Region 1", x1: -3.2, y1: -4, x2: 0.2, y2: -1.8, hue: "blue" },
        { label: "Region 2", x1: -3.2, y1: 1.2, x2: 0.2, y2: 3.6, hue: "green" },
      ],
      add: [node("other", "cache", "Region 2 counters", -1.6, 2.4)],
      link: [link("regional", "other", "copy", { kind: "copy", back: true })],
    },
    {
      kind: "case",
      short: "Partition",
      uses: "consistency-models",
      title: "The regions can't talk",
      body: [
        "During a partition each region keeps enforcing its last known share. The policy is chosen per plan: free keys stay strictly within their share (they may be limited early); paid keys may exceed their share up to 2× until the link returns, so paying customers aren't cut off by an infrastructure fault.",
      ],
      unlink: ["regional>other"],
      link: [link("regional", "other", { cut: true })],
      set: { regional: { badge: "last known share" } },
    },
    {
      kind: "solution",
      short: "Cells",
      uses: "cells-blast-radius",
      title: "Cells and shuffle sharding",
      body: [
        "Gateways run in cells, and each key is served by its own random subset of gateway nodes. A key under attack, or one sending a request that crashes the parser, can overwhelm only its subset; almost every other key shares at most one node with it.",
      ],
      set: { gw: { label: "Gateway cells", sub: "shuffle-sharded keys" } },
    },
    {
      kind: "technique",
      short: "Sizing",
      uses: "capacity-planning",
      title: "How big is the gateway?",
      body: [
        "10 million requests a second over 5 regions is 2 million each; if one region fails, the other four take 2.5 million each. At 50,000 requests a second per gateway node, that's 50 nodes, plus 30%: **65 per region**. Counters for 2 million keys at about 64 bytes each are 128 MB: they fit in every node's memory.",
      ],
      table: {
        head: ["Quantity", "Working", "Result"],
        rows: [
          ["Per region at failover", "10M ÷ 4", "2.5M req/s"],
          ["Gateway nodes", "2.5M ÷ 50k × 1.3", "65 per region"],
          ["Counter memory", "2M keys × 64 B", "128 MB"],
        ],
      },
    },
    {
      kind: "case",
      short: "Region lost",
      uses: "multi-region",
      title: "A region disappears",
      body: [
        "Anycast routing moves that region's callers to the nearest others within seconds. Their counts for the moved keys start from the last exchanged totals, so a key might get a small burst; the backends' own load shedding absorbs it. Limits converge again within a few seconds.",
      ],
      set: { other: { state: "down", badge: "region lost" } },
      quiz: {
        question:
          "Why accept a bounded overshoot instead of checking a global counter on every request?",
        options: [
          "Global counters are less accurate",
          "A global check adds a cross-region round trip to every request and fails whenever regions can't talk",
          "Overshoot is required by the API contract",
        ],
        answer: 1,
        why: "At 10M req/s, exact global counting costs latency on every call and couples all regions' availability. A few per cent of overshoot is a far smaller cost.",
      },
    },
    {
      kind: "recap",
      short: "Recap",
      title: "A limiter that never becomes the outage",
      body: ["Exactness was traded, on purpose and within a bound, for speed and availability."],
      table: {
        head: ["Demand", "Decision", "Lesson"],
        rows: [
          ["Under 2 ms", "local token buckets, batched sharing", "Rate limiting"],
          [
            "Global limits",
            "per-region shares, eventual, ≤ 5% overshoot",
            "Consistency, precisely",
          ],
          ["Partitions", "last known share; strict or lenient by plan", "Consistency, precisely"],
          [
            "Noisy or hostile keys",
            "cells and shuffle sharding",
            "Cells, blast radius and load shedding",
          ],
          ["Sizing", "65 nodes per region, 128 MB counters", "10 million requests a second"],
          [
            "Lose a region",
            "anycast moves callers; limits re-converge",
            "Surviving a region failure",
          ],
        ],
      },
    },
  ],
);

export const RIDE_DISPATCH_PARTITION: CaseStudy = caseStudy(
  {
    id: "ride-dispatch-partition",
    title: "Ride dispatch through a network partition",
    tagline:
      "Capstone: two million drivers, half a million location updates a second, and a rule that one driver is never sent to two riders, even when the network splits.",
    minutes: 14,
    level: "advanced",
    tier: "capstone",
    concepts: [
      "sharding",
      "consistency-models",
      "quorums-clocks",
      "realtime",
      "multi-region",
      "cells-blast-radius",
    ],
    learn: [
      "Separate what must be exact from what can be stale",
      "Use leases and fencing so a split network can't double-book a driver",
      "Rebuild a city's state in seconds after losing a region",
    ],
  },
  [
    {
      kind: "setup",
      short: "The brief",
      title: "Half a million updates a second",
      body: [
        "A ride app runs in 40 cities. At peak, 2 million drivers send their location every 4 seconds (500,000 updates a second) and riders request 100,000 trips a minute. One rule matters above all: **a driver is never assigned to two riders**.",
      ],
      add: [
        node("drivers", "phone", "2M drivers", -4.6, -1.6, { sub: "every 4 s" }),
        node("riders", "phone", "Riders", -4.6, 1.8),
        node("rt", "gateway", "Realtime gateway", -2, 0),
        node("disp", "service", "Dispatcher", 1, 0),
      ],
      link: [link("drivers", "rt", "event"), both("riders", "rt", 2), both("rt", "disp", 3)],
    },
    {
      kind: "solution",
      short: "City cells",
      uses: "sharding",
      title: "Shard by city",
      body: [
        "Each city is its own shard: a dispatcher, an in-memory index of nearby drivers, and a store for assignments. A big city is split further into areas. No request ever needs two cities.",
      ],
      add: [
        node("geo", "cache", "Driver index", 1, -2.8, { sub: "in memory, per city" }),
        node("assign", "db", "Assignments", 3.6, 0, { sub: "per city" }),
      ],
      link: [both("disp", "geo", 3), both("disp", "assign", 1), link("rt", "geo", "write")],
    },
    {
      kind: "technique",
      short: "Two promises",
      uses: "consistency-models",
      title: "Stale locations, exact assignments",
      body: [
        "Locations can be a few seconds old: they're replaced every 4 seconds anyway, so they're kept in memory and copied loosely. Assignments must be **linearizable** per driver: once driver 812 is assigned, no other dispatcher may assign them until the trip ends.",
      ],
      set: { geo: { badge: "≤ 4 s stale: fine" }, assign: { badge: "exact" } },
    },
    {
      kind: "solution",
      short: "Fencing",
      uses: "quorums-clocks",
      title: "Leases and fencing tokens",
      body: [
        "Each city's dispatcher holds a **lease** from a small consensus group and renews it every few seconds. Every assignment carries the lease's **fencing token**, and the assignment store rejects any write with an older token than it has seen. The driver's app also ignores offers with an older token.",
      ],
      add: [node("lease", "lock", "City lease", 1, 2.8, { sub: "token 77" })],
      link: [both("disp", "lease", 1)],
    },
    {
      kind: "case",
      short: "Split",
      uses: "quorums-clocks",
      title: "The network splits the city",
      body: [
        "A partition separates the two zones running the city. The dispatcher on the minority side can't renew its lease and, after a long pause, still tries to assign driver 812 with token 77. The majority side has already elected a new dispatcher with token 78 and assigned 812. The store rejects token 77: no double booking.",
      ],
      add: [node("old", "service", "Old dispatcher", 3.4, -2.6, { sub: "token 77" })],
      link: [link("old", "assign", "fail")],
      set: { disp: { label: "New dispatcher", sub: "token 78" }, lease: { sub: "token 78" } },
    },
    {
      kind: "technique",
      short: "Degrade",
      uses: "realtime",
      title: "What riders see during the split",
      body: [
        "Riders connected to the minority side see “finding a car” for longer while their connections move to the majority side. Instead of failing, the app can switch to **offers**: nearby drivers get a request through the realtime gateway and the first to accept wins, with acceptance still checked by token.",
      ],
      remove: ["old"],
    },
    {
      kind: "case",
      short: "Region lost",
      uses: "multi-region",
      title: "The region hosting 12 cities fails",
      body: [
        "Those 12 cities' cells start in another region. The driver index isn't copied at all: every driver resends their location within 4 seconds, so the index rebuilds itself. Trips in progress and assignments were copied synchronously to a second region, so no rider loses their car. Dispatch resumes in under 30 seconds.",
      ],
      set: { geo: { badge: "rebuilt in 4 s" }, assign: { badge: "copied to region 2" } },
      metrics: [
        { label: "Dispatch paused", value: "< 30 s" },
        { label: "Trips lost", value: "0", tone: "good" },
      ],
    },
    {
      kind: "solution",
      short: "Cells",
      uses: "cells-blast-radius",
      title: "One city's bug stays in one city",
      body: [
        "Because cities are cells, a bad deploy goes to one small city first, and a crash in one city's matching code doesn't touch the other 39.",
      ],
      quiz: {
        question: "Why doesn't the driver location index need to be copied to another region?",
        options: [
          "Locations aren't important",
          "Drivers resend their location every 4 seconds, so it rebuilds itself almost immediately",
          "It's too big to copy",
        ],
        answer: 1,
        why: "State that is constantly refreshed can be rebuilt instead of replicated. Only assignments and trips, which can't be recreated, need durable copies.",
      },
    },
    {
      kind: "recap",
      short: "Recap",
      title: "Exact where it matters",
      body: ["The design is fast where staleness is harmless and strict where it isn't."],
      table: {
        head: ["Demand", "Decision", "Lesson"],
        rows: [
          ["500k updates/s", "city shards, in-memory index", "Sharding"],
          ["Never double-book", "linearizable assignments per driver", "Consistency, precisely"],
          ["Partitions", "leases and fencing tokens", "Quorums, leases and clocks"],
          ["Keep riders moving", "offers over the realtime gateway", "Realtime"],
          [
            "Lose a region",
            "index rebuilds; trips copied synchronously",
            "Surviving a region failure",
          ],
          ["Contain bugs", "cities as cells", "Cells, blast radius and load shedding"],
        ],
      },
    },
  ],
);

export const COLLABORATIVE_DOCS_GLOBAL: CaseStudy = caseStudy(
  {
    id: "collaborative-docs-global",
    title: "A global collaborative editor, active-active",
    tagline:
      "Capstone: fifty people typing in one document from three continents, offline edits that always merge, and no lost keystrokes when a region fails.",
    minutes: 13,
    level: "advanced",
    tier: "capstone",
    concepts: [
      "conflict-resolution",
      "consistency-models",
      "realtime",
      "multi-region",
      "authorization",
    ],
    learn: [
      "Merge concurrent edits without locks",
      "Keep the editor responsive across continents and through partitions",
      "Keep permissions strict while everything else is eventual",
    ],
  },
  [
    {
      kind: "setup",
      short: "The brief",
      title: "Fifty editors, three continents",
      body: [
        "A document editor has 20 million documents edited each day. A busy document has 50 people typing at once from Asia, Europe and America, and some edit offline on planes. Typing must feel instant, and no keystroke may ever be lost.",
      ],
      add: [
        node("asia", "browser", "Editors in Asia", -4.6, -2),
        node("eu", "browser", "Editors in Europe", -4.6, 0.4),
        node("us", "browser", "Editors in America", -4.6, 2.8),
        node("doc", "server", "Document server", 0.4, 0.4, { sub: "one region" }),
      ],
      link: [both("asia", "doc", 2), both("eu", "doc", 2), both("us", "doc", 2)],
    },
    {
      kind: "problem",
      short: "One leader",
      title: "One region, 250 ms per keystroke",
      body: [
        "With the document held in one region and edits checked there, people far away wait a quarter of a second for every keystroke to be accepted. Locking paragraphs to avoid conflicts makes it worse.",
      ],
      set: { doc: { state: "hot", badge: "250 ms for far editors" } },
    },
    {
      kind: "solution",
      short: "CRDT",
      uses: "conflict-resolution",
      title: "A sequence CRDT",
      body: [
        "Each character gets a unique, ordered id, so any two sets of edits can be merged in any order and end up identical. An edit is applied locally at once and sent to everyone else; nobody waits for a server to approve it.",
      ],
      set: { doc: { state: "ok", badge: "", label: "Relay, region 1" } },
    },
    {
      kind: "technique",
      short: "Relays",
      uses: "realtime",
      title: "Regional relays",
      body: [
        "Editors keep a live connection to a relay in their nearest region. Relays forward edits to each other across regions; each edit crosses the ocean once, not once per reader. Cursors and presence travel the same way but may be dropped under load.",
      ],
      add: [
        node("r2", "server", "Relay, region 2", 0.4, -2.6),
        node("r3", "server", "Relay, region 3", 0.4, 3.4),
      ],
      relink: [
        both("asia", "r2", 2),
        both("eu", "doc", 2),
        both("us", "r3", 2),
        link("r2", "doc", "event", { kind: "event", back: true }),
        link("doc", "r3", "event", { kind: "event", back: true }),
      ],
    },
    {
      kind: "technique",
      short: "Causal",
      uses: "consistency-models",
      title: "What each person sees",
      body: [
        "Each editor sees their own typing immediately (read-your-writes) and everyone else's in causal order: a reply to a comment never appears before the comment. Different people may briefly see slightly different documents; they always converge.",
      ],
    },
    {
      kind: "case",
      short: "Partition",
      uses: "conflict-resolution",
      title: "The ocean link drops for ten minutes",
      body: [
        "Both sides keep editing. When the link returns, the relays exchange everything they missed and the CRDT merges it: no conflicted copies, nothing lost. Two people who rewrote the same sentence will see both edits woven together and can tidy it.",
      ],
      unlink: ["doc>r3"],
      link: [link("doc", "r3", { cut: true })],
    },
    {
      kind: "case",
      short: "Region lost",
      uses: "multi-region",
      title: "Region 1 fails",
      body: [
        "Snapshots of each document are copied to a second region every few seconds. Every client also keeps its recent edits until a relay confirms they are stored, so when Region 1 fails, clients reconnect to Region 2 and resend what wasn't confirmed. Nothing typed is lost.",
      ],
      set: { doc: { state: "down", badge: "region lost" } },
      link: [both("eu", "r2", 2), link("doc", "r3", "event", { kind: "event", back: true })],
      metrics: [{ label: "Keystrokes lost", value: "0", tone: "good" }],
    },
    {
      kind: "tradeoff",
      short: "Permissions",
      uses: "authorization",
      title: "Edits are eventual; permissions are not",
      body: [
        "Removing someone's access can't be “eventually”: their edits must stop now, everywhere. Permissions live in a small, strongly consistent service; relays check it when a session starts and are told immediately on any change, closing that person's connections.",
        "CRDT metadata also grows with every deletion, so documents are compacted into fresh snapshots overnight.",
      ],
      add: [node("acl", "lock", "Permissions", 3, 0.4, { sub: "strongly consistent" })],
      link: [link("acl", "r2", "event"), link("acl", "r3", "event")],
      quiz: {
        question: "Why are permissions strongly consistent when document edits are not?",
        options: [
          "Permissions are smaller",
          "A revoked person must lose access everywhere at once; a briefly different view of text harms no one",
          "CRDTs can't store permissions",
        ],
        answer: 1,
        why: "Choose consistency per operation: text can converge later; access decisions are security decisions and must be exact now.",
      },
    },
    {
      kind: "recap",
      short: "Recap",
      title: "Everywhere at once",
      body: ["Edits flow freely; the few things that must be exact are kept small and strict."],
      table: {
        head: ["Demand", "Decision", "Lesson"],
        rows: [
          ["Instant typing", "sequence CRDT, local apply", "When two regions disagree"],
          ["Three continents", "regional relays", "Realtime"],
          ["Sane views", "causal + read-your-writes", "Consistency, precisely"],
          ["Lose a region", "snapshots + client resend", "Surviving a region failure"],
          ["Revoke access", "strongly consistent permissions", "Authorization"],
        ],
      },
    },
  ],
);

export const AGENT_PLATFORM: CaseStudy = caseStudy(
  {
    id: "agent-platform",
    title: "An AI agent platform that can't take down production",
    tagline:
      "Capstone: 50,000 companies run agents that act on their own systems, 20 million runs a day, and no one tenant, model or tool can cause an outage for the others.",
    minutes: 16,
    level: "advanced",
    tier: "capstone",
    concepts: [
      "agents-in-production",
      "multi-agent-systems",
      "guardrails",
      "llm-calls",
      "evals-cost",
      "cells-blast-radius",
      "authorization",
      "multi-region",
    ],
    learn: [
      "Isolate tenants, models and tools so failures stay small",
      "Give agents just enough power, with limits outside the model",
      "Resume runs after a region failure without repeating actions",
    ],
  },
  [
    {
      kind: "setup",
      short: "The brief",
      title: "Agents for 50,000 companies",
      body: [
        "A platform lets companies build agents that act on their own systems: refunds, ticket triage, stock updates. 50,000 companies run 20 million agent runs a day; at peak 2,000 runs start each second. A run averages 12 model calls and 8 tool calls, so the platform makes about 24,000 model calls a second.",
      ],
      add: [
        node("tenants", "browser", "50,000 companies", -4.6, 0),
        node("runs", "agent", "Agent runtime", -1.6, 0, { sub: "2,000 runs start/s" }),
        node("gw", "gateway", "LLM gateway", -1.6, -3, { sub: "24k calls/s" }),
        node("tools", "service", "Tool gateway", 1.6, 0),
        node("sys", "internet", "Companies' systems", 4.4, 0),
      ],
      link: [
        both("tenants", "runs", 3),
        tokens("runs", "gw", 3),
        both("runs", "tools", 3),
        both("tools", "sys", 2),
      ],
    },
    {
      kind: "solution",
      short: "Models",
      uses: "llm-calls",
      title: "Model capacity that can't be starved",
      body: [
        "The LLM gateway routes to two providers in several regions. Paid tiers run on reserved capacity; everything else queues by priority with a quota per company, so one company's spike can't use up everyone's tokens. If a provider fails, traffic moves to the other, with prompts already evaluated on both.",
      ],
      add: [node("m1", "llm", "Provider 1", 1.6, -3.6), node("m2", "llm", "Provider 2", 3.4, -2.4)],
      link: [tokens("gw", "m1"), tokens("gw", "m2")],
    },
    {
      kind: "solution",
      short: "Cells",
      uses: "cells-blast-radius",
      title: "Tenants live in cells",
      body: [
        "Companies are placed in cells of about 1,000 each, with their own runtime, queues and state. A tenant whose agents loop forever, or a run that crashes the runtime, affects one cell. Model capacity is shuffle-sharded so a noisy tenant shares little with any other.",
      ],
      set: { runs: { label: "Agent runtime cells", sub: "~1,000 tenants each" } },
    },
    {
      kind: "solution",
      short: "Credentials",
      uses: "authorization",
      title: "The platform never holds a master key",
      body: [
        "Each company connects its systems with narrowly scoped grants, and each run gets credentials that last minutes and cover only the tools its task needs. The tool gateway checks every call against the company's own policies: which actions, on which records, with what limits.",
      ],
      set: { tools: { label: "Tool gateway", sub: "policy check per call" } },
    },
    {
      kind: "technique",
      short: "Limits",
      uses: "agents-in-production",
      title: "Limits outside the model",
      body: [
        "Limits are enforced by the tool gateway, not by prompts: refunds above a threshold need a person; at most 100 changes a minute per company system; sandboxes for generated code with no secrets and an egress allow-list. Circuit breakers pause a company's agents if their systems start returning errors.",
      ],
      add: [node("human", "user", "Company approver", 4.4, 3)],
      link: [both("tools", "human", 1)],
    },
    {
      kind: "technique",
      short: "Tool market",
      uses: "guardrails",
      title: "A marketplace of other people's tools",
      body: [
        "Companies can add tools written by third parties. Each is pinned to a reviewed version, runs sandboxed, and triggers an alert if its description changes. Agents that read untrusted content (emails, web pages) are kept apart from tools that send data out.",
      ],
    },
    {
      kind: "technique",
      short: "Teams",
      uses: "multi-agent-systems",
      title: "Agent teams, bounded",
      body: [
        "Companies can compose teams of agents. The platform enforces a maximum number of rounds, a budget and a deadline per job, checks structured hand-offs between agents, and stops cycles before they start.",
      ],
    },
    {
      kind: "technique",
      short: "Upgrades",
      uses: "evals-cost",
      title: "Model upgrades, one company at a time",
      body: [
        "When the platform changes a default model, it runs each company's own eval set against the new model in shadow, then enables it company by company, watching their success rates and costs. Each company has a monthly budget with alerts at 50%, 80% and 100%.",
      ],
    },
    {
      kind: "case",
      short: "Region lost",
      uses: "multi-region",
      title: "A region fails mid-run",
      body: [
        "Runs are durable workflows: every step is saved before the next begins. When a region fails, its runs resume in another region from their last saved step. Every tool call carries a request id, so a step that was sent but not confirmed is repeated safely: the company's system returns the first result instead of refunding twice.",
      ],
      add: [node("state", "db", "Run checkpoints", -1.6, 3, { sub: "copied to 2 regions" })],
      link: [link("runs", "state", "write")],
      set: { runs: { state: "hot", badge: "resuming in region 2" } },
    },
    {
      kind: "case",
      short: "Kill drill",
      uses: "agents-in-production",
      title: "Case: the model update that started emailing",
      body: [
        "A provider's model update made some agents send far more emails than usual. Per-company anomaly checks tripped breakers within two minutes for the affected companies; the platform-wide kill switch for the email tool was flipped in 30 seconds while the model was rolled back. It had been drilled the month before.",
      ],
      set: { tools: { state: "lit", badge: "email tool: OFF" }, runs: { state: "ok", badge: "" } },
      quiz: {
        question: "What stops one company's runaway agents from hurting the other 49,999?",
        options: [
          "Asking every company to write careful prompts",
          "Cells, per-company quotas and breakers, enforced by the platform outside the model",
          "A larger model",
        ],
        answer: 1,
        why: "Isolation and limits enforced by the platform contain any one tenant's failure, whatever their agents or prompts do.",
      },
    },
    {
      kind: "recap",
      short: "Recap",
      title: "Why it won't take down production",
      body: ["Every power the agents have is scoped, limited, observed and reversible."],
      table: {
        head: ["Demand", "Decision", "Lesson"],
        rows: [
          ["24k model calls/s", "two providers, reserved capacity, quotas", "Calling an AI model"],
          [
            "Tenant isolation",
            "cells, shuffle-sharded capacity",
            "Cells, blast radius and load shedding",
          ],
          ["Least power", "scoped grants, short-lived credentials", "Authorization"],
          [
            "Safe actions",
            "limits, approvals, sandboxes, breakers",
            "AI that can't take down production",
          ],
          ["Untrusted tools", "pinned, sandboxed, split from egress", "Guardrails"],
          ["Agent teams", "bounded rounds, budgets, checked hand-offs", "Multi-agent systems"],
          ["Safe upgrades", "per-company evals, shadow, staged", "Evals, cost and speed"],
          ["Lose a region", "durable runs, idempotent tool calls", "Surviving a region failure"],
        ],
      },
    },
  ],
);
