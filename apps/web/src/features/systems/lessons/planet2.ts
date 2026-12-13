import { link, node, type Lesson } from "../model";
import { cast } from "./planet";

const both = (from: string, to: string, rate = 2) =>
  link(from, to, { kind: "request", rate }, { kind: "response", back: true, rate });

/* ------------------------------------- When two regions disagree ------------------------------------- */

const REGIONS = [
  { label: "Region: Europe", x1: -5, y1: -3.2, x2: -0.6, y2: -0.6, hue: "blue" as const },
  { label: "Region: Asia", x1: 0.8, y1: 0.6, x2: 5.2, y2: 3.2, hue: "amber" as const },
];

const twoRegions = cast(
  [
    node("eu", "phone", "Priya (Berlin)", -4.2, -2),
    node("eudb", "db", "Cart copy, Europe", -1.6, -1.8),
    node("as", "phone", "Priya's laptop (Delhi)", 4.4, 2),
    node("asdb", "db", "Cart copy, Asia", 1.8, 1.6),
  ],
  [
    both("eu", "eudb", 1),
    both("as", "asdb", 1),
    link("eudb", "asdb", "copy", { kind: "copy", back: true }),
  ],
  REGIONS,
);

export const CONFLICT_RESOLUTION: Lesson = {
  id: "conflict-resolution",
  title: "When two regions disagree",
  tagline:
    "With writes accepted in more than one region, conflicts aren't a bug, they're guaranteed. Detect them, merge them, or prevent them.",
  minutes: 13,
  level: "advanced",
  learn: [
    "Why last-writer-wins loses data",
    "Version vectors: telling “newer” from “at the same time”",
    "Merging in the application, and tombstones",
    "CRDTs: data types that always merge",
    "Invariants that need coordination after all",
  ],
  steps: [
    {
      kind: "setup",
      short: "Two writers",
      title: "One cart, edited in two regions",
      body: [
        "A shop keeps every cart in both Europe and Asia, and each region accepts writes so shoppers get fast answers. The link between the regions drops for a minute. Meanwhile Priya adds headphones on her phone (served from Europe) and removes a charger on her laptop (served from Asia).",
        "When the link returns, the two copies disagree. Which cart is right?",
      ],
      scene: twoRegions({}, [
        both("eu", "eudb", 1),
        both("as", "asdb", 1),
        link("eudb", "asdb", { cut: true }),
      ]),
    },
    {
      kind: "problem",
      short: "LWW",
      title: "Last writer wins, everyone else loses",
      body: [
        "The simplest rule keeps the copy with the later timestamp and discards the other. Asia's write was later, so the headphones silently vanish from the cart. And with clocks that drift, “later” may not even be later.",
        "Last-writer-wins is fine when values are replaced as a whole and losing one is harmless (a profile photo). It is wrong for anything that accumulates.",
      ],
      scene: twoRegions({ eudb: { state: "hot", badge: "headphones lost" } }),
    },
    {
      kind: "technique",
      short: "Vectors",
      title: "Version vectors: newer, or at the same time?",
      body: [
        "Each copy keeps a counter per region: Europe's write makes the cart {EU: 5, Asia: 3}; Asia's makes it {EU: 4, Asia: 4}. Neither is greater in every position, so the writes were **concurrent**: one didn't know about the other.",
        "Now the store knows it has a real conflict, instead of guessing by clock.",
      ],
      code: [
        "a = {EU: 5, Asia: 3};  b = {EU: 4, Asia: 4}",
        "if all(a[r] >= b[r]): a is newer",
        "elif all(b[r] >= a[r]): b is newer",
        "else: concurrent -> merge",
      ],
      scene: twoRegions({ eudb: { badge: "{EU 5, Asia 3}" }, asdb: { badge: "{EU 4, Asia 4}" } }),
    },
    {
      kind: "technique",
      short: "Merge",
      title: "Merge in the application",
      body: [
        "Given both versions, the application merges: for a cart, take the union of items. But a plain union brings the removed charger back to life.",
        "So removals are recorded as **tombstones** (“charger removed at version {Asia: 4}”) and the merge applies them. Tombstones must be kept until every copy has seen them, then cleaned up.",
      ],
      scene: twoRegions({
        eudb: { state: "lit", badge: "headphones, no charger" },
        asdb: { state: "lit", badge: "headphones, no charger" },
      }),
    },
    {
      kind: "solution",
      short: "CRDTs",
      title: "CRDTs: data types that always merge",
      body: [
        "A **CRDT** (conflict-free replicated data type) is designed so any two copies can be merged, in any order, and end up identical. A like counter keeps one count per region and adds them up; an add-and-remove set tags each item so a removal only cancels the adds it has seen.",
        "No coordination, no lost updates, and every region stays available.",
      ],
      table: {
        head: ["Need", "CRDT", "How it merges"],
        rows: [
          ["Like count", "Grow-only counter", "Per-region counts, summed"],
          ["Up and down votes", "Positive-negative counter", "Two grow-only counters, subtracted"],
          ["Cart, tags, members", "Observed-remove set", "Removal cancels only the adds it saw"],
          ["Shared document", "Sequence CRDT", "Each character has a unique, ordered id"],
        ],
      },
      scene: twoRegions(),
    },
    {
      kind: "tradeoff",
      short: "Costs",
      title: "What CRDTs cost",
      body: [
        "Metadata grows: ids for every element and tombstones for every deletion, which need careful clean-up. And a CRDT can't enforce a rule across copies, such as “stock never goes below zero”: two regions can each sell the last item.",
      ],
      quiz: {
        question:
          "Two regions each sell the last copy of a book during a partition. Which approach prevents it?",
        options: [
          "Last-writer-wins on the stock count",
          "A CRDT counter for stock",
          "Splitting the stock between regions in advance, so each can only sell its own share",
        ],
        answer: 2,
        why: "An invariant across copies needs coordination. Giving each region its own share (an escrow) moves that coordination to before the partition.",
      },
      scene: twoRegions({ eudb: { badge: "sold last copy" }, asdb: { badge: "sold last copy" } }),
    },
    {
      kind: "solution",
      short: "Escrow",
      title: "Invariants: coordinate ahead of time",
      body: [
        "For stock, money and seats, split the total between regions ahead of time: Europe may sell 60 tickets, Asia 40. Each sells from its own share with no cross-region call; when a share runs low, regions rebalance while the link is healthy.",
        "During a partition a region can run out early, but it can never oversell.",
      ],
      scene: twoRegions({ eudb: { badge: "share: 60" }, asdb: { badge: "share: 40" } }),
    },
    {
      kind: "case",
      short: "Docs",
      title: "Case: editing a document on a plane",
      body: [
        "A writer edits a shared document offline for three hours while a colleague edits it online. With a sequence CRDT every character has a stable id, so both sets of edits merge when the laptop reconnects, with no “conflicted copy” file.",
      ],
      scene: twoRegions({ as: { label: "Offline laptop" } }),
    },
    {
      kind: "recap",
      short: "Recap",
      title: "Recap",
      body: [
        "Accept writes in several regions and conflicts are certain.",
        "Last-writer-wins loses data; version vectors detect true conflicts.",
        "Merge in the application with tombstones, or use CRDTs that always merge.",
        "Invariants like stock and money need coordination: split shares ahead of time.",
      ],
      scene: twoRegions(),
    },
  ],
};

/* ------------------------------------- Surviving a region failure ------------------------------------- */

const ZONES3 = [
  { label: "Region A", x1: -1.4, y1: -4.2, x2: 2.4, y2: -1.4, hue: "blue" as const },
  { label: "Region B", x1: -1.4, y1: -0.9, x2: 2.4, y2: 1.7, hue: "green" as const },
  { label: "Region C", x1: -1.4, y1: 2.2, x2: 2.4, y2: 4.6, hue: "amber" as const },
];

const world = cast(
  [
    node("users", "user", "Users worldwide", -4.6, 0),
    node("gdns", "dns", "Global routing", -2.8, 0, { sub: "health-checked" }),
    node("a", "server", "Stack in A", 0, -3, { sub: "66% busy" }),
    node("adb", "db", "Data in A", 1.8, -2.4),
    node("b", "server", "Stack in B", 0, 0, { sub: "66% busy" }),
    node("bdb", "db", "Data in B", 1.8, 0.6),
    node("c", "server", "Stack in C", 0, 3, { sub: "66% busy" }),
    node("cdb", "db", "Data in C", 1.8, 3.6),
  ],
  [
    both("users", "gdns", 3),
    both("gdns", "a", 2),
    both("gdns", "b", 2),
    both("gdns", "c", 2),
    both("a", "adb", 1),
    both("b", "bdb", 1),
    both("c", "cdb", 1),
    link("adb", "bdb", "copy"),
    link("bdb", "cdb", "copy"),
  ],
  ZONES3,
);

const regionDown = {
  a: { state: "down" as const, badge: "region lost" },
  adb: { state: "down" as const },
  b: { state: "hot" as const, sub: "100% busy" },
  c: { state: "hot" as const, sub: "100% busy" },
};

export const MULTI_REGION: Lesson = {
  id: "multi-region",
  title: "Surviving a region failure",
  tagline:
    "Power, network or a bad change can take out a whole region. Decide how much data you may lose and for how long, then build and rehearse for it.",
  minutes: 15,
  level: "advanced",
  learn: [
    "RPO and RTO: the two numbers that set the design",
    "Active-passive versus active-active",
    "Routing users around a failed region",
    "Capacity and static stability for failover",
    "Data, replication and residency across regions",
  ],
  steps: [
    {
      kind: "setup",
      short: "One region",
      title: "Everything in one region",
      body: [
        "A food-delivery platform runs entirely in one region, spread across three data centres there. That survives a data centre failure. Then a regional network fault takes the whole region offline for four hours on a Friday evening. Every order in the country stops.",
      ],
      scene: world(
        { a: { state: "down" }, adb: { state: "down" } },
        [both("users", "gdns", 3), link("gdns", "a", "fail")],
        ["b", "bdb", "c", "cdb"],
      ),
    },
    {
      kind: "insight",
      short: "RPO, RTO",
      title: "Two numbers decide the design",
      body: [
        "**RPO** (recovery point objective): how much recent data you may lose, measured in time. **RTO** (recovery time objective): how long you may be down. They are business decisions, and they differ per kind of data.",
      ],
      table: {
        head: ["Data", "RPO", "RTO", "Implies"],
        rows: [
          ["Payments", "0", "minutes", "Synchronous copy to another region"],
          ["Orders", "seconds", "minutes", "Asynchronous copy, automatic failover"],
          ["Analytics", "hours", "a day", "Nightly backup to another region"],
        ],
      },
      scene: world(),
    },
    {
      kind: "solution",
      short: "Standby",
      title: "Active-passive: a warm standby",
      body: [
        "A second region runs a smaller copy of everything, with data copied continuously. If the main region fails, traffic is switched over and the standby is scaled up.",
        "Simple, but the standby is rarely exercised, so it is often found broken on the one day it's needed, and it costs money while doing nothing.",
      ],
      scene: world(
        { b: { state: "dim", sub: "standby" } },
        [
          both("users", "gdns", 3),
          both("gdns", "a", 3),
          both("a", "adb", 1),
          link("adb", "bdb", "copy"),
        ],
        ["c", "cdb"],
      ),
    },
    {
      kind: "solution",
      short: "Active-active",
      title: "Active-active: every region serves",
      body: [
        "All regions take live traffic all the time; each user is served by the nearest healthy region. A failure means shifting load, not starting something cold, and every region is proven every day.",
        "The hard part is data: either each user's data has a home region (and other regions forward to it), or data is writable everywhere and conflicts are resolved.",
      ],
      scene: world(),
    },
    {
      kind: "technique",
      short: "Routing",
      title: "Routing users around a failure",
      body: [
        "**Global routing** sends each user to a nearby healthy region. DNS-based routing answers with a region's address and removes it when health checks fail, but clients cache answers for the record's lifetime (keep it short, e.g. 30–60 s). **Anycast** announces one address from every region and lets the network carry each user to the nearest one, so failover follows the network within seconds.",
      ],
      scene: world({ gdns: { state: "lit" } }),
    },
    {
      kind: "technique",
      short: "N + 1",
      title: "Capacity for the day a region is gone",
      body: [
        "With three regions, each must be able to take half the traffic when one fails, so on a normal day each runs at about two-thirds of its capacity. Run them at 90% and a failover overloads the survivors, turning one regional outage into a global one.",
      ],
      metrics: [
        { label: "Normal load per region", value: "≈ 66%" },
        { label: "After losing one", value: "≈ 100%", tone: "bad" },
      ],
      scene: world(regionDown, [
        both("users", "gdns", 3),
        link("gdns", "a", "fail"),
        both("gdns", "b", 3),
        both("gdns", "c", 3),
        both("b", "bdb", 2),
        both("c", "cdb", 2),
        link("bdb", "cdb", "copy"),
      ]),
    },
    {
      kind: "technique",
      short: "Static",
      title: "Static stability: don't need to change anything",
      body: [
        "A failover that needs new servers to start, new DNS records to be written or a control system in the failed region to answer will fail exactly when that region is gone. **Static stability** means the surviving regions already have the capacity and configuration to take over without any action.",
      ],
      callout: {
        kind: "watch",
        text: "Check for hidden dependencies on the failed region: sign-in, secrets, config stores, container registries, and the dashboards you'd use to see the problem.",
      },
      scene: world(regionDown, [
        both("users", "gdns", 3),
        both("gdns", "b", 3),
        both("gdns", "c", 3),
        both("b", "bdb", 2),
        both("c", "cdb", 2),
      ]),
    },
    {
      kind: "technique",
      short: "Data",
      title: "Data across regions",
      body: [
        "To lose nothing (RPO 0), a write must reach another region before it's confirmed: every write pays a cross-region round trip (often 30–150 ms). Most data is copied asynchronously instead, accepting a few seconds of loss.",
        "Residency rules can also pin data: European customers' personal data stays in European regions, so their failover partner must be in Europe too.",
      ],
      scene: world({ adb: { badge: "sync copy for payments" } }),
    },
    {
      kind: "case",
      short: "Game day",
      title: "Case: the failover that needed the failed region",
      body: [
        "In a drill, the team cut off Region A. Traffic moved, but every service in B and C started failing: they fetched secrets from a store that only ran in A. The drill found it; a real outage would have.",
        "Now regions are cut off on purpose every quarter (“game days”), with the business watching the numbers.",
      ],
      quiz: {
        question:
          "Three regions share traffic equally. What is the most each should normally run at to survive losing one?",
        options: ["About 33%", "About 66%", "About 90%"],
        answer: 1,
        why: "When one fails, the other two each take half the load. To stay at or below 100% then, each must normally run at no more than about two-thirds.",
      },
      scene: world({
        ...regionDown,
        b: { state: "down", badge: "secrets in A" },
        c: { state: "down", badge: "secrets in A" },
      }),
    },
    {
      kind: "recap",
      short: "Recap",
      title: "Recap",
      body: [
        "Set RPO and RTO per kind of data; they decide the design.",
        "Active-active is exercised daily; active-passive is simpler but often broken when needed.",
        "Route with short-lived DNS or anycast; keep spare capacity: total ÷ (regions − 1).",
        "Stay statically stable, mind cross-region latency and residency, and rehearse with game days.",
      ],
      scene: world(),
    },
  ],
};

/* ------------------------------------- Cells, blast radius and load shedding ------------------------------------- */

const CELLS = [
  { label: "Cell 1", x1: 0.2, y1: -4, x2: 3.6, y2: -1.8, hue: "blue" as const },
  { label: "Cell 2", x1: 0.2, y1: -1.2, x2: 3.6, y2: 1, hue: "green" as const },
  { label: "Cell 3", x1: 0.2, y1: 1.6, x2: 3.6, y2: 3.8, hue: "violet" as const },
];

const cells = cast(
  [
    node("users", "user", "Customers", -4.6, 0),
    node("router", "gateway", "Cell router", -2, 0, { sub: "customer → cell" }),
    node("c1", "server", "Cell 1 stack", 1.2, -2.9),
    node("c1db", "db", "Cell 1 data", 3, -2.9),
    node("c2", "server", "Cell 2 stack", 1.2, -0.1),
    node("c2db", "db", "Cell 2 data", 3, -0.1),
    node("c3", "server", "Cell 3 stack", 1.2, 2.7),
    node("c3db", "db", "Cell 3 data", 3, 2.7),
  ],
  [
    both("users", "router", 3),
    both("router", "c1", 2),
    both("router", "c2", 2),
    both("router", "c3", 2),
    both("c1", "c1db", 1),
    both("c2", "c2db", 1),
    both("c3", "c3db", 1),
  ],
  CELLS,
);

export const CELLS_BLAST_RADIUS: Lesson = {
  id: "cells-blast-radius",
  title: "Cells, blast radius and load shedding",
  tagline:
    "At 10 million requests a second, something is always failing. Make sure each failure hurts a small slice, and that overload ends in slower answers, not a collapse.",
  minutes: 14,
  level: "advanced",
  learn: [
    "Cells: many small copies instead of one big system",
    "Blast radius and shuffle sharding",
    "Why overload spirals",
    "Load shedding, backpressure and brownouts",
    "Retry budgets across a whole fleet",
  ],
  steps: [
    {
      kind: "setup",
      short: "One big pool",
      title: "One shared system for everyone",
      body: [
        "A messaging API serves 40,000 business customers from one big shared cluster per region. One customer sends a malformed message that crashes the parser. Retries spread it to every server, and every customer is down.",
      ],
      scene: cells(
        { c1: { state: "down", label: "Shared cluster" }, c1db: { label: "Shared data" } },
        [both("users", "router", 3), link("router", "c1", "fail"), both("c1", "c1db", 1)],
        ["c2", "c2db", "c3", "c3db"],
      ),
    },
    {
      kind: "solution",
      short: "Cells",
      title: "Cells: many independent copies",
      body: [
        "Split the system into **cells**: complete, independent copies of the stack, each with its own data, serving a fixed slice of customers. A thin **cell router** maps each customer to their cell and does almost nothing else, so it rarely breaks.",
        "A poison message, a bad deploy or a runaway customer now takes down one cell, not everything. New code goes to one cell first.",
      ],
      scene: cells({ c2: { state: "down", badge: "poison message" } }, [
        both("users", "router", 3),
        both("router", "c1", 2),
        link("router", "c2", "fail"),
        both("router", "c3", 2),
        both("c1", "c1db", 1),
        both("c3", "c3db", 1),
      ]),
    },
    {
      kind: "technique",
      short: "Blast radius",
      title: "Size cells by the damage you can accept",
      body: [
        "With 50 cells, one failing cell affects 2% of customers. More cells mean a smaller **blast radius** but more to operate; each cell should still be big enough for your largest customer.",
      ],
      metrics: [
        { label: "Cells", value: "50" },
        { label: "Customers hit by one bad cell", value: "2%", tone: "good" },
      ],
      scene: cells({ c2: { state: "down" } }),
    },
    {
      kind: "technique",
      short: "Shuffle",
      title: "Shuffle sharding: no two customers share fate",
      body: [
        "Inside a cell, give each customer a random pair out of 8 servers. There are 28 possible pairs, so a noisy customer who overloads their two servers shares both with only about 1 in 28 others; everyone else still has at least one healthy server.",
      ],
      code: [
        "pairs = combinations(range(8), 2)   # 28 pairs",
        "servers[customer] = pairs[hash(customer) % 28]",
      ],
      scene: cells({ c1: { badge: "2 of 8 servers" } }),
    },
    {
      kind: "problem",
      short: "Spiral",
      title: "Overload spirals",
      body: [
        "A slow database makes requests take longer; more requests are in flight; servers run out of memory and threads; timeouts trigger retries; retries add load. Throughput falls just as demand peaks, and the system can stay down after the cause is gone.",
      ],
      scene: cells({ c1: { state: "hot" }, c2: { state: "hot" }, c3: { state: "hot" } }, [
        both("users", "router", 4),
        both("router", "c1", 4),
        both("router", "c2", 4),
        both("router", "c3", 4),
        both("c1", "c1db", 3),
        both("c2", "c2db", 3),
        both("c3", "c3db", 3),
      ]),
    },
    {
      kind: "solution",
      short: "Shed",
      title: "Shed load early and on purpose",
      body: [
        "When a server is near its limit, it rejects new work at the front door with a quick “try later” instead of accepting work it can't finish. Requests carry a priority: sending a message beats loading old history, which beats analytics.",
        "Rejecting 10% quickly keeps the other 90% fast. Accepting 100% makes all of them slow.",
      ],
      scene: cells({ router: { state: "lit", badge: "shedding 10%" } }),
    },
    {
      kind: "technique",
      short: "Backpressure",
      title: "Backpressure: bounded queues",
      body: [
        "Every queue has a limit. When a downstream service is full, its callers find out immediately (a rejected request, a full queue) and slow down, instead of piling work into unbounded memory. The pressure travels back to the edge, where shedding is cheapest.",
      ],
      scene: cells({ c2db: { badge: "queue full" }, c2: { badge: "slowing callers" } }),
    },
    {
      kind: "technique",
      short: "Brownout",
      title: "Brownouts: degrade, don't die",
      body: [
        "Under pressure, switch off what isn't essential: typing indicators, link previews, read receipts. Serve the inbox from cache, even if a few seconds old. Users notice a thinner app; they don't notice an outage.",
      ],
      scene: cells({
        c1: { badge: "previews off" },
        c2: { badge: "previews off" },
        c3: { badge: "previews off" },
      }),
    },
    {
      kind: "technique",
      short: "Budgets",
      title: "Retry budgets across the fleet",
      body: [
        "At this scale, a single bug that retries three times can multiply load by four. Each client may retry at most 10% of its requests, with growing waits and randomness; circuit breakers stop calling a service that keeps failing.",
      ],
      quiz: {
        question: "Why reject some requests quickly instead of queueing them all during overload?",
        options: [
          "Rejected requests are cheaper to log",
          "Queued requests time out anyway, consume memory and trigger retries, so everyone gets slow",
          "It makes the dashboards look better",
        ],
        answer: 1,
        why: "Work you can't finish in time is wasted and makes things worse. A fast, clear rejection protects the requests you can serve, and tells callers to back off.",
      },
      scene: cells(),
    },
    {
      kind: "recap",
      short: "Recap",
      title: "Recap",
      body: [
        "Cells turn one big failure into a small one; the router stays simple.",
        "Size cells by acceptable blast radius; shuffle sharding isolates noisy customers.",
        "Overload spirals; shed load early by priority, and keep every queue bounded.",
        "Brown out non-essential features, and cap retries across the fleet.",
      ],
      scene: cells(),
    },
  ],
};
