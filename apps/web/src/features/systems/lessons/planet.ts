import {
  link,
  node,
  type Lesson,
  type Scene,
  type SceneLink,
  type SceneNode,
  type Zone,
} from "../model";

const both = (from: string, to: string, rate = 2) =>
  link(from, to, { kind: "request", rate }, { kind: "response", back: true, rate });

/** Builds a scene from a fixed cast of boxes and zones, with per-step changes. */
export const cast =
  (nodes: readonly SceneNode[], links: readonly SceneLink[], zones?: readonly Zone[]) =>
  (
    extra: Record<string, Partial<SceneNode>> = {},
    swap?: readonly SceneLink[],
    hide: readonly string[] = [],
  ): Scene => {
    const shown = nodes.filter((n) => !hide.includes(n.id));
    const ids = new Set(shown.map((n) => n.id));
    return {
      nodes: shown.map((n) => ({ ...n, ...(extra[n.id] ?? {}) })),
      links: (swap ?? links).filter((l) => ids.has(l.from) && ids.has(l.to)),
      zones,
    };
  };

/* ------------------------------------- 10 million requests a second ------------------------------------- */

const big = cast(
  [
    node("users", "user", "300M daily users", -4.6, 0),
    node("edge", "cdn", "Edge cache", -2.6, -1.8, { sub: "serves 50% of reads" }),
    node("dns", "dns", "Global routing", -2.6, 1.8),
    node("lb", "lb", "Load balancers", -0.4, 0, { sub: "per region" }),
    node("app", "server", "App servers", 1.6, 0, { sub: "1,800 per region", size: 1.2 }),
    node("cache", "cache", "Cache cluster", 3.4, -2, { sub: "60 nodes per region" }),
    node("db", "db", "Database shards", 3.8, 1.6, { sub: "200 shards × 3" }),
    node("mon", "monitor", "Capacity dashboard", 0.6, 3.4),
  ],
  [
    both("users", "edge", 4),
    link("users", "dns", "request"),
    both("edge", "lb", 3),
    both("lb", "app", 4),
    both("app", "cache", 4),
    link("app", "db", { kind: "write", rate: 2 }, { kind: "response", back: true, rate: 1 }),
  ],
);

export const CAPACITY_PLANNING: Lesson = {
  id: "capacity-planning",
  title: "10 million requests a second",
  tagline:
    "Size every layer of a global system from the edge to the disks, with the working shown, and enough headroom to lose a region.",
  minutes: 15,
  level: "advanced",
  learn: [
    "Turning daily users into a peak load",
    "Sizing load balancers, servers, caches and shards",
    "Fan-out, hot keys and bandwidth at this scale",
    "Headroom so a region can fail without an outage",
    "Cost per million requests",
  ],
  steps: [
    {
      kind: "setup",
      short: "The ask",
      title: "“Design it for 10 million requests a second”",
      body: [
        "A short-video app has 300 million daily users across three continents. The interviewer wants the feed and like APIs to handle **10 million requests a second** at peak, answer 99% of requests within 200 ms, and keep working if a whole region fails.",
        "The first job is not boxes and arrows. It is numbers: how much load reaches each layer, and how big each layer must be.",
      ],
      scene: big({}, [both("users", "app", 4)], ["edge", "dns", "lb", "cache", "db", "mon"]),
    },
    {
      kind: "technique",
      short: "Peak",
      title: "From daily users to a peak",
      body: [
        "Each user makes about 1,000 requests a day: feed pages, prefetching, likes, views and app telemetry. 300 million × 1,000 = 300 billion a day. A day has 86,400 seconds, so the average is about 3.5 million a second.",
        "Traffic isn't flat: evenings are about three times the average. So the peak is roughly **10 million a second**, of which 9 million are reads and 1 million are writes.",
      ],
      table: {
        head: ["Quantity", "Working", "Result"],
        rows: [
          ["Requests per day", "300M users × 1,000", "300 billion"],
          ["Average per second", "300B ÷ 86,400", "≈ 3.5 million"],
          ["Peak per second", "average × 3", "≈ 10 million"],
          ["Reads : writes", "90% : 10%", "9M : 1M"],
        ],
      },
      scene: big(
        { users: { badge: "10M req/s" } },
        [both("users", "app", 4)],
        ["edge", "dns", "lb", "cache", "db", "mon"],
      ),
    },
    {
      kind: "solution",
      short: "Edge",
      title: "Stop half the reads at the edge",
      body: [
        "Video thumbnails, popular feed pages and counters that can be a few seconds old are cached at the edge, close to users. If the edge answers half of all reads, 4.5 million requests a second never reach your regions.",
        "What's left for the regions: 4.5 million reads plus 1 million writes, **5.5 million a second**.",
      ],
      metrics: [
        { label: "Answered at the edge", value: "4.5M/s", tone: "good" },
        { label: "Reaching the regions", value: "5.5M/s" },
      ],
      scene: big({ edge: { state: "lit" } }, undefined, ["dns", "lb", "app", "cache", "db", "mon"]),
    },
    {
      kind: "technique",
      short: "Headroom",
      title: "Size each region for the day another one fails",
      body: [
        "Three regions share 5.5 million a second: about 1.8 million each on a normal day. But when one region fails, the other two must carry everything: 2.75 million each.",
        "So each region is built for **2.75 million a second**, not 1.8 million. That one-in-three spare capacity is the price of surviving a region loss without an outage.",
      ],
      callout: {
        kind: "key",
        text: "Capacity per region = total load ÷ (regions − 1). With 3 regions, each runs at about two-thirds of its size on a normal day.",
      },
      scene: big({ lb: { state: "lit", badge: "2.75M/s each" } }, undefined, [
        "cache",
        "db",
        "mon",
      ]),
    },
    {
      kind: "technique",
      short: "Servers",
      title: "How many app servers?",
      body: [
        "A load test shows one app server handles 2,000 requests a second at 60% CPU, leaving room for spikes and garbage collection. 2.75 million ÷ 2,000 = 1,375 servers. Add 30% for deploys (some servers are always restarting) and uneven balancing: about **1,800 per region**, 5,400 in total.",
        "Each request also calls about three internal services (profile, ranking, counters), so the services behind the app servers see three times the traffic: over 8 million internal calls a second per region at failover.",
      ],
      code: [
        "servers = peak_per_region / per_server_rps    # 2_750_000 / 2_000 = 1_375",
        "servers *= 1.3                                 # deploys + imbalance ≈ 1_800",
      ],
      scene: big({ app: { state: "lit" } }, undefined, ["db", "mon"]),
    },
    {
      kind: "technique",
      short: "Cache",
      title: "The cache does the real work",
      body: [
        "At failover a region serves 2.25 million reads a second. A cache node can safely do about 100,000 operations a second, so you need 23 nodes; round up to 30 for headroom, and keep a replica of each: **60 nodes per region**.",
        "With 95% of reads answered by the cache, only 5% of the 4.5 million, about 225,000 reads a second worldwide, reach the databases.",
      ],
      metrics: [
        { label: "Cache hit rate", value: "95%", tone: "good" },
        { label: "Reads reaching databases", value: "225k/s" },
      ],
      scene: big({ cache: { state: "lit" } }, undefined, ["db", "mon"]),
    },
    {
      kind: "problem",
      short: "Hot key",
      title: "One video, 500,000 reads a second",
      body: [
        "A video goes viral. Its like count is read 500,000 times a second, and every read lands on the one cache node that owns that key, which tops out at 100,000. The node melts, and with it every other key it holds.",
        "Spreading keys across nodes doesn't help when the load is on **one key**.",
      ],
      scene: big({ cache: { state: "hot", badge: "500k on one key" } }, undefined, ["db", "mon"]),
    },
    {
      kind: "solution",
      short: "Hot fix",
      title: "Copy hot keys closer to the reader",
      body: [
        "Each app server keeps the hottest keys in its own memory for one second. Now each of the 1,800 servers reads the key from the cache once a second: 1,800 reads instead of 500,000. A like count that is one second old is fine.",
        "Hot keys are spotted automatically (counting reads per key over a sliding window), and very hot keys can also be copied to several cache nodes under suffixed names.",
      ],
      code: [
        "value = local.get(key)            # in-process, 1 s lifetime",
        "if value is None:",
        "    value = cache.get(key)        # once per server per second",
        "    local.put(key, value, ttl=1)",
      ],
      scene: big({ app: { badge: "local copy, 1 s" }, cache: { state: "ok" } }, undefined, [
        "db",
        "mon",
      ]),
    },
    {
      kind: "technique",
      short: "Shards",
      title: "One million writes a second",
      body: [
        "Writes can't be cached. If one database shard takes 10,000 writes a second comfortably, 1 million writes need 100 shards; double that for growth and uneven keys: **200 shards**, each with 3 replicas, 600 database nodes.",
        "Storage grows fast: 1 million writes × 200 bytes = 200 MB a second, about 17 TB a day before replication, 52 TB with three copies. Old data must move to cheaper storage on a schedule.",
      ],
      table: {
        head: ["Quantity", "Working", "Result"],
        rows: [
          ["Shards", "1M ÷ 10k, × 2 headroom", "200"],
          ["Database nodes", "200 × 3 replicas", "600"],
          ["New data per day", "200 MB/s × 86,400", "≈ 17 TB (52 TB with replicas)"],
        ],
      },
      scene: big({ db: { state: "lit" } }, undefined, ["mon"]),
    },
    {
      kind: "tradeoff",
      short: "Network",
      title: "Bandwidth and connections",
      body: [
        "At an average of 5 KB per response, 10 million responses a second is 50 GB a second, about **400 gigabits a second**, half of it from the edge. Inside each region, the fan-out to services multiplies internal traffic again.",
        "Connections matter too: if 10% of daily users are online at the peak, that's 30 million open connections, so the front door needs load balancers that keep connections open cheaply and spread them across many machines.",
      ],
      quiz: {
        question: "Why is each of the three regions built for 2.75M req/s instead of 1.8M?",
        options: [
          "Because regions are slower than they look",
          "So the remaining two regions can carry all the traffic when one fails",
          "Because the edge cache sends more traffic to bigger regions",
        ],
        answer: 1,
        why: "5.5M ÷ 3 ≈ 1.8M on a normal day, but 5.5M ÷ 2 = 2.75M when a region is lost. Without that headroom, a region failure becomes a worldwide overload.",
      },
      scene: big(),
    },
    {
      kind: "insight",
      short: "Cost",
      title: "Cost per million requests",
      body: [
        "Add up the hourly price of every machine and the traffic, then divide by the requests served. With example prices, a fleet like this might cost a few thousand dollars an hour while serving 36 billion requests an hour: well under a tenth of a cent per thousand requests.",
        "That number is what you defend in the interview: what each design choice (a bigger cache, a higher edge hit rate, fewer replicas) does to it.",
      ],
      scene: big({ mon: { state: "lit", badge: "¢ per million" } }),
    },
    {
      kind: "recap",
      short: "Recap",
      title: "Recap",
      body: [
        "Start from users and behaviour, work out the average, then the peak (here 10M req/s).",
        "Strip load layer by layer: the edge, then the cache; only what's left reaches the databases.",
        "Size each region for the day another fails: total ÷ (regions − 1).",
        "Handle hot keys explicitly, shard writes with headroom, and check bandwidth, connections and cost.",
      ],
      scene: big(),
    },
  ],
};

/* ------------------------------------- Consistency, precisely ------------------------------------- */

const replicas = cast(
  [
    node("alice", "phone", "Alice", -4.4, -1.2),
    node("bob", "phone", "Bob", -4.4, 1.6),
    node("r1", "db", "Copy in Mumbai", -0.8, -2, { sub: "leader" }),
    node("r2", "db", "Copy in Frankfurt", 1.8, 0.2),
    node("r3", "db", "Copy in Virginia", -0.8, 2.4),
  ],
  [
    both("alice", "r1", 1),
    both("bob", "r3", 1),
    link("r1", "r2", "copy"),
    link("r1", "r3", "copy"),
  ],
);

export const CONSISTENCY_MODELS: Lesson = {
  id: "consistency-models",
  title: "Consistency, precisely",
  tagline:
    "“Consistent” means very different things. Pick the right guarantee for each operation, and know what each one costs.",
  minutes: 13,
  level: "advanced",
  learn: [
    "Linearizable: behaving like a single copy",
    "Causal and session guarantees",
    "Eventual consistency and where it's fine",
    "PACELC: the trade-off even without a partition",
    "Choosing a guarantee per operation",
  ],
  steps: [
    {
      kind: "setup",
      short: "Three copies",
      title: "Three copies, three answers?",
      body: [
        "A payments app keeps three copies of each account: in Mumbai, Frankfurt and Virginia. Writes go to the leader in Mumbai and are copied to the others a little later.",
        "Alice sends Bob ₹500. A second later Bob, reading from Virginia, still sees his old balance. Is that a bug? It depends on what you promised.",
      ],
      scene: replicas({ r3: { badge: "old balance" } }),
    },
    {
      kind: "insight",
      short: "Linearizable",
      title: "Linearizable: as if there were one copy",
      body: [
        "The strongest promise: once a write has completed, **every** later read, from anywhere, sees it. The system behaves as if there were a single copy, and every operation happened at one instant between its start and its end.",
        "To keep it, a read must check with a majority of copies or with the current leader. Across continents that costs at least one long round trip.",
      ],
      callout: {
        kind: "key",
        text: "Use it where a stale read causes real harm: balances before a withdrawal, unique usernames, locks, seat assignment.",
      },
      scene: replicas({ r1: { state: "lit" } }, [
        both("alice", "r1", 1),
        both("bob", "r1", 1),
        link("r1", "r2", "copy"),
        link("r1", "r3", "copy"),
      ]),
    },
    {
      kind: "technique",
      short: "Causal",
      title: "Causal: effects never before their causes",
      body: [
        "Weaker but often enough: if one event caused another, everyone sees them in that order. A reply never appears before the message it answers; a comment never appears on a post that hasn't arrived yet.",
        "Unrelated events may appear in different orders in different places. Causal consistency can be kept even during a partition, by tracking which writes each write depended on.",
      ],
      scene: replicas({ r2: { badge: "message → reply" } }),
    },
    {
      kind: "technique",
      short: "Sessions",
      title: "Session guarantees: what one user sees",
      body: [
        "Most complaints come from a single user's view. **Read-your-writes:** after you change your name, you see the new name, even if others don't yet. **Monotonic reads:** once you've seen a new value, you never see an older one on the next refresh.",
        "Cheap ways to give them: send a user's reads to the copy that took their write for a few seconds, or have the client remember the version it last saw and wait for a copy that has caught up.",
      ],
      code: [
        "seen = session.last_version     # e.g. 8812",
        "copy = nearest_copy_at_least(seen)",
        "return copy.read(key)",
      ],
      scene: replicas({ alice: { badge: "sees own write" } }),
    },
    {
      kind: "technique",
      short: "Eventual",
      title: "Eventual: they'll agree, eventually",
      body: [
        "The weakest promise: if writes stop, all copies end up the same. Reads may be stale for a while, and different users may see different values.",
        "It is the fastest and most available, and perfectly fine for view counts, like counts, “last seen” times and recommendations.",
      ],
      scene: replicas({
        r2: { badge: "a few seconds behind" },
        r3: { badge: "a few seconds behind" },
      }),
    },
    {
      kind: "insight",
      short: "PACELC",
      title: "PACELC: the trade-off doesn't end with partitions",
      body: [
        "CAP describes the rare moment of a **P**artition: choose **A**vailability or **C**onsistency. PACELC adds the everyday case: **E**lse, when the network is fine, you still choose between **L**atency and **C**onsistency.",
        "A system that waits for a majority across continents is consistent but slow on every request, not just during failures.",
      ],
      table: {
        head: ["Data", "During a partition", "Normal day"],
        rows: [
          ["Account balance", "Consistent (refuse)", "Consistent (slower)"],
          ["Like count", "Available", "Low latency"],
          ["Shopping cart", "Available, merge later", "Low latency"],
        ],
      },
      scene: replicas({}, [
        both("alice", "r1", 1),
        both("bob", "r3", 1),
        link("r1", "r2", { cut: true }),
        link("r1", "r3", "copy"),
      ]),
    },
    {
      kind: "solution",
      short: "Per operation",
      title: "Choose per operation, not per system",
      body: [
        "One app needs several guarantees. Payments are linearizable; the transfer history is causal; a user's own profile is read-your-writes; likes are eventual. Each choice is written down with its reason, so the next engineer doesn't “fix” it.",
      ],
      table: {
        head: ["Operation", "Guarantee", "Why"],
        rows: [
          ["Withdraw money", "Linearizable", "A stale balance allows overdrafts"],
          ["Transaction history", "Causal", "A refund must never appear before its payment"],
          ["Edit my profile", "Read-your-writes", "I must see my own change"],
          ["Like count", "Eventual", "A few seconds stale harms no one"],
        ],
      },
      scene: replicas(),
    },
    {
      kind: "case",
      short: "Lost write",
      title: "Case: the write that vanished",
      body: [
        "The Mumbai leader acknowledged a payment, then failed before copying it. Frankfurt was promoted to leader, without the payment. The customer had a confirmation; the bank had no record.",
        "With copying that doesn't wait, a failover can lose acknowledged writes. For money, the leader waits until at least one other copy has the write before saying “done”.",
      ],
      quiz: {
        question: "Which guarantee does a bank need before allowing a cash withdrawal?",
        options: ["Eventual", "Read-your-writes", "Linearizable"],
        answer: 2,
        why: "Two withdrawals racing on different copies could both see enough money. Only a guarantee that behaves like a single copy prevents it.",
      },
      scene: replicas({
        r1: { state: "down" },
        r2: { state: "lit", badge: "new leader, missing 1 write" },
      }),
    },
    {
      kind: "tradeoff",
      short: "Cost",
      title: "What strong consistency costs",
      body: [
        "A round trip from Mumbai to Virginia takes about 200 ms. If every linearizable write must reach a majority of three continents, every such write waits at least one long round trip, and is unavailable on the minority side of any partition.",
        "So keep the strong part small: the ledger entry, not the whole page.",
      ],
      metrics: [
        { label: "Linearizable write", value: "≥ 1 cross-region round trip", tone: "bad" },
        { label: "Eventual write", value: "local, ~5 ms", tone: "good" },
      ],
      scene: replicas(),
    },
    {
      kind: "recap",
      short: "Recap",
      title: "Recap",
      body: [
        "Linearizable behaves like one copy; it costs latency and availability.",
        "Causal keeps causes before effects; session guarantees protect one user's view.",
        "Eventual is fast and fine for counts and feeds.",
        "PACELC: even without partitions you trade latency for consistency. Choose per operation, and write the choice down.",
      ],
      scene: replicas(),
    },
  ],
};

/* ------------------------------------- Quorums, leases and clocks ------------------------------------- */

const quorum = cast(
  [
    node("client", "server", "Service", -4, 0),
    node("n1", "db", "Replica 1", 0, -2.4),
    node("n2", "db", "Replica 2", 0.8, 0),
    node("n3", "db", "Replica 3", 0, 2.4),
    node("lockd", "lock", "Lock service", -2.2, -3.4, { sub: "issues tokens" }),
    node("old", "server", "Old leader", 3.6, -2.2),
    node("new", "server", "New leader", 3.6, 2),
  ],
  [both("client", "n1", 1), both("client", "n2", 1), both("client", "n3", 1)],
);

export const QUORUMS_CLOCKS: Lesson = {
  id: "quorums-clocks",
  title: "Quorums, leases and clocks",
  tagline:
    "The machinery behind “stays consistent during a partition”: overlapping majorities, clocks you can't trust, and tokens that stop a zombie leader.",
  minutes: 14,
  level: "advanced",
  learn: [
    "Quorum reads and writes: R + W > N",
    "Sloppy quorums, hinted handoff and read repair",
    "Why wall clocks can't order events",
    "Logical and hybrid clocks",
    "Leases, split brain and fencing tokens",
  ],
  steps: [
    {
      kind: "setup",
      short: "N = 3",
      title: "Three replicas, no single leader",
      body: [
        "A key-value store keeps every key on three replicas (N = 3). Any replica can take a write. How many must confirm a write, and how many must answer a read, so that a read always sees the latest write?",
      ],
      scene: quorum({}, undefined, ["lockd", "old", "new"]),
    },
    {
      kind: "technique",
      short: "R + W > N",
      title: "Overlapping majorities",
      body: [
        "Write to all three but wait for **W** confirmations; read from all three but wait for **R** answers, and keep the newest version among them. If R + W > N, every read group overlaps every write group in at least one replica, so the latest write is always seen.",
        "With N = 3, W = 2 and R = 2: any one replica can be down and both reads and writes still work.",
      ],
      code: [
        "N, W, R = 3, 2, 2",
        "assert R + W > N      # read and write groups must overlap",
        "value = newest(versions from any R replicas)",
      ],
      scene: quorum({ n3: { state: "dim" } }, undefined, ["lockd", "old", "new"]),
    },
    {
      kind: "tradeoff",
      short: "Tuning",
      title: "Tuning W and R",
      body: [
        "Lower W makes writes faster but reads must ask more replicas; lower R makes reads faster. If R + W ≤ N, you gain speed and availability but reads can miss recent writes.",
      ],
      table: {
        head: ["Setting (N = 3)", "Good for", "Risk"],
        rows: [
          ["W = 2, R = 2", "Balanced, survives 1 failure", "Waits for the second-fastest replica"],
          ["W = 3, R = 1", "Very fast reads", "One replica down blocks all writes"],
          ["W = 1, R = 1", "Fastest, most available", "Reads can be stale"],
        ],
      },
      scene: quorum({}, undefined, ["lockd", "old", "new"]),
    },
    {
      kind: "technique",
      short: "Repair",
      title: "When replicas fall behind",
      body: [
        "If a replica is unreachable, a **sloppy quorum** lets a neighbour accept the write on its behalf and keep a hint; **hinted handoff** delivers it when the replica returns. Note: during that time R + W > N no longer guarantees a fresh read.",
        "**Read repair** fixes stale replicas noticed during reads, and a background **anti-entropy** job compares replicas with hash trees (Merkle trees) to find differences without sending all the data.",
      ],
      scene: quorum({ n3: { state: "down" }, n2: { badge: "hint for 3" } }, undefined, [
        "lockd",
        "old",
        "new",
      ]),
    },
    {
      kind: "problem",
      short: "Clocks",
      title: "Clocks lie",
      body: [
        "To pick the newest version, the store compared timestamps. But server clocks drift; one was 80 ms fast. A later write got an earlier timestamp and was silently thrown away.",
        "Clock sync keeps machines close (often within a few milliseconds), but never exact, and a clock can even jump backwards after a correction.",
      ],
      scene: quorum({ n2: { state: "hot", badge: "clock +80 ms" } }, undefined, [
        "lockd",
        "old",
        "new",
      ]),
    },
    {
      kind: "solution",
      short: "Logical",
      title: "Clocks that respect cause and effect",
      body: [
        "A **Lamport clock** is a counter: increment it on every event, and when you receive a message, jump past the sender's counter. If A caused B, A's number is smaller. A **hybrid logical clock** keeps a physical time and a counter together, so values stay close to real time but never go backwards and still respect causality.",
        "Some databases instead measure clock uncertainty (say ±7 ms) and wait it out before confirming a write, so timestamps can be trusted for ordering.",
      ],
      code: [
        "def on_send(): clock.counter += 1; return clock",
        "def on_receive(msg):",
        "    clock.counter = max(clock.counter, msg.counter) + 1",
      ],
      scene: quorum({}, undefined, ["lockd", "old", "new"]),
    },
    {
      kind: "problem",
      short: "Split brain",
      title: "Two leaders at once",
      body: [
        "A partition cuts the old leader off. The others elect a new leader. But the old one doesn't know it was replaced; after a long garbage-collection pause it wakes up and keeps writing. Now two leaders accept writes: **split brain**.",
      ],
      scene: quorum(
        { old: { state: "hot", badge: "still thinks it leads" }, new: { state: "lit" } },
        [both("old", "n1", 1), both("new", "n2", 1), both("new", "n3", 1)],
        ["client", "lockd"],
      ),
    },
    {
      kind: "solution",
      short: "Leases",
      title: "Leases: leadership that expires",
      body: [
        "A leader holds a **lease** granted by a majority for, say, 10 seconds, and must renew it before it runs out. If it can't reach a majority, it stops acting as leader when its lease ends; the others wait until then before electing a new one.",
        "This relies on clocks running at roughly the same speed, and a long pause can still make an old leader act after its lease has expired. One more guard is needed.",
      ],
      scene: quorum(
        { old: { badge: "lease: 10 s" }, lockd: { state: "lit" } },
        [both("old", "lockd", 1), both("old", "n1", 1)],
        ["client", "new"],
      ),
    },
    {
      kind: "solution",
      short: "Fencing",
      title: "Fencing tokens stop the zombie",
      body: [
        "Every time leadership changes, the lock service hands out a **fencing token**: a number that only ever goes up. The leader attaches it to every write, and storage rejects any write with a token lower than the highest it has seen.",
        "The old leader wakes up with token 33; storage has already seen 34 from the new leader, so the old writes bounce. Safety no longer depends on clocks or pauses.",
      ],
      code: [
        "def write(key, value, token):",
        "    if token < highest_token_seen: reject()   # a deposed leader",
        "    highest_token_seen = token; store(key, value)",
      ],
      quiz: {
        question: "Why are fencing tokens needed even with leases?",
        options: [
          "Leases are too slow",
          "A paused old leader can act after its lease expired; storage must reject it by token",
          "Tokens make writes faster",
        ],
        answer: 1,
        why: "Leases assume the leader notices its lease ending. A long pause breaks that assumption; a token check at the storage layer doesn't depend on timing.",
      },
      scene: quorum(
        {
          old: { state: "down", badge: "token 33: rejected" },
          new: { state: "lit", badge: "token 34" },
        },
        [
          link("old", "n1", "fail"),
          both("new", "n2", 1),
          both("new", "n3", 1),
          link("lockd", "new", "event"),
        ],
        ["client"],
      ),
    },
    {
      kind: "recap",
      short: "Recap",
      title: "Recap",
      body: [
        "Quorums: with R + W > N, every read overlaps the latest write.",
        "Sloppy quorums keep writes flowing during failures but weaken that guarantee; repair catches up.",
        "Wall clocks drift and jump; use logical or hybrid clocks, or wait out measured uncertainty.",
        "Leases bound leadership in time; fencing tokens make storage reject a deposed leader.",
      ],
      scene: quorum(),
    },
  ],
};
