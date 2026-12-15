import { link, node, type CaseStudy } from "../model";
import { caseStudy } from "./builder";

const both = (from: string, to: string, rate = 2) =>
  link(from, to, { kind: "request", rate }, { kind: "response", back: true, rate });

/* ============ After Communication ============ */

export const EVENT_LOG: CaseStudy = caseStudy(
  {
    id: "event-log",
    title: "A durable event log for 300 services",
    tagline:
      "Two million events a second, read by five teams each, replayable for a week, in order per customer, and never lost once acknowledged.",
    minutes: 12,
    level: "advanced",
    tier: "integrate",
    concepts: ["napkin-math", "storage-engines", "sharding", "replication", "consensus", "pubsub"],
    learn: [
      "Size a log by bytes in, bytes out and days kept",
      "Keep order per key with partitions",
      "Let readers replay by keeping their own position",
    ],
  },
  [
    {
      kind: "setup",
      short: "The brief",
      title: "Every event, for everyone, for a week",
      body: [
        "A retail company runs 300 services. Orders, payments, stock changes and clicks are published as events: **2 million a second** at peak, 500 bytes each on average. About five teams read every event: search, analytics, fraud, email and the warehouse.",
        "The rules: an event acknowledged to its producer is never lost, events for one customer are read in the order they happened, and any team can replay the last **7 days** after fixing a bug.",
      ],
      add: [
        node("producers", "service", "300 services", -4.4, 0, { sub: "producers" }),
        node("log", "stream", "Event log", 0, 0, { sub: "?" }),
        node("readers", "worker", "5 reader teams", 4, 0),
      ],
      link: [link("producers", "log", { kind: "event", rate: 4 }), link("log", "readers", "event")],
    },
    {
      kind: "technique",
      short: "Sizing",
      uses: "napkin-math",
      title: "A gigabyte a second, a petabyte a week",
      body: [
        "2,000,000 × 500 bytes is **1 GB a second** in, and five readers make **5 GB a second** out. A day is 86,400 s, so a day is about 86 TB, and 7 days about 600 TB. Kept in 3 copies, that's **1.8 PB**.",
        "With 30 TB of disk per machine, that's 60 machines, before headroom. Reads are five times the writes, so serving reads cheaply matters more than anything else.",
      ],
      table: {
        head: ["Quantity", "Working", "Result"],
        rows: [
          ["Bytes in", "2M/s × 500 B", "1 GB/s"],
          ["Bytes out", "× 5 readers", "5 GB/s"],
          ["Kept", "86 TB/day × 7 × 3 copies", "≈ 1.8 PB"],
          ["Machines", "1.8 PB ÷ 30 TB", "60 + headroom"],
        ],
      },
      set: { log: { sub: "1 GB/s in, 5 GB/s out" } },
    },
    {
      kind: "technique",
      short: "Append",
      uses: "storage-engines",
      title: "Only ever write at the end",
      body: [
        "Each machine stores events in **segment files** that are only appended to, never changed. Appending is a sequential write, the fastest thing a disk does. Each event gets an **offset**, its position in the log, and a small sparse index maps every few thousandth offset to a place in the file.",
        "Readers ask for “everything after offset 41,200,000”. Recent data is usually still in memory, so most reads never touch the disk. Deleting a week-old day means deleting whole files, not rows.",
      ],
      code: [
        "segment_00041200000.log   # events, appended in order",
        "segment_00041200000.index # offset → byte position, every 4 KB",
        "read(from_offset=41_200_517) → find segment, seek, stream",
      ],
      add: [node("disk", "storage", "Segment files", 0, 2.8, { sub: "append-only" })],
      link: [link("log", "disk", "write")],
    },
    {
      kind: "solution",
      short: "Partitions",
      uses: "sharding",
      title: "Partitions keep order where it matters",
      body: [
        "One log can't take 1 GB a second, so each topic is split into **partitions**: here 600, spread over the machines. A producer picks the partition by hashing the **customer id**, so all of one customer's events land in one partition, in order.",
        "There is no order between partitions, and none is needed: nobody cares whether customer A's order came before customer B's click. The partition count also caps how many readers in one team can work in parallel, so it is chosen generously.",
      ],
      callout: {
        kind: "watch",
        text: "Order holds only within a partition. Changing the partition count moves keys, so plan it up front.",
      },
      remove: ["disk"],
      add: [
        node("p1", "stream", "Partition 0", 0, -2.4, { sub: "customers hash → 0" }),
        node("p2", "stream", "Partition 1", 0, 0, { sub: "…" }),
        node("p3", "stream", "Partition 599", 0, 2.4),
      ],
      relink: [
        link("producers", "p1", "event"),
        link("producers", "p2", "event"),
        link("producers", "p3", "event"),
        link("p1", "readers", "event"),
        link("p2", "readers", "event"),
        link("p3", "readers", "event"),
      ],
    },
    {
      kind: "solution",
      short: "Bookmarks",
      uses: "pubsub",
      title: "Readers keep their own bookmark",
      body: [
        "Reading doesn't remove anything. Each reader team is a **group** that records the last offset it finished, per partition. Five groups read the same bytes independently, and a slow one never holds up the others.",
        "When the fraud team fixes a bug, it moves its bookmark back three days and reads again. A brand-new team can start from 7 days ago, or from now.",
      ],
      remove: ["readers"],
      add: [
        node("search", "worker", "Search", 4, -2.4, { sub: "offset 41.2M" }),
        node("fraud", "worker", "Fraud", 4, 0, { sub: "replaying 3 days" }),
        node("mail", "worker", "Email", 4, 2.4, { sub: "offset 41.2M" }),
      ],
      link: [
        link("p1", "search", "event"),
        link("p2", "fraud", "event"),
        link("p3", "mail", "event"),
      ],
      quiz: {
        question:
          "The email team's reader crashes for an hour. What happens to the other four teams?",
        options: [
          "They wait, because events are deleted only once everyone has read them",
          "Nothing: each team has its own offset, and the email team catches up from its bookmark",
          "The log stops accepting events until email recovers",
        ],
        answer: 1,
        why: "Events stay for 7 days whether or not anyone read them. Each group's offset is independent, so one group falling behind affects no one else.",
      },
    },
    {
      kind: "technique",
      short: "Copies",
      uses: "replication",
      title: "Three copies before we say yes",
      body: [
        "Each partition has a **leader** and two **followers** on other machines, in different racks. The producer gets its acknowledgement only when the leader and at least one follower have the event, so a single dead machine never loses an acknowledged event.",
        "A follower that falls more than 10 seconds behind leaves the **in-sync set** and can't count towards an acknowledgement until it catches up.",
      ],
      add: [
        node("f1", "stream", "Follower", -2.6, -2.4, { sub: "in sync" }),
        node("f2", "stream", "Follower", -2.6, 2.4, { sub: "in sync" }),
      ],
      link: [link("p2", "f1", "copy"), link("p2", "f2", "copy")],
      set: { p2: { label: "Partition 1 leader" } },
    },
    {
      kind: "technique",
      short: "Leaders",
      uses: "consensus",
      title: "Who leads each partition?",
      body: [
        "A small **controller** group of 3 machines agrees, by consensus, on which machine leads each of the 600 partitions. Every change of leader raises the partition's **epoch** number.",
        "A machine that was cut off and still thinks it is leader writes with an old epoch; followers and producers reject it. Two leaders can never both accept writes for one partition.",
      ],
      add: [node("ctrl", "registry", "Controller", 0, -4, { sub: "3 nodes, consensus" })],
      link: [link("ctrl", "p2", { dashed: true, label: "leader, epoch 7" })],
    },
    {
      kind: "case",
      short: "Disk dies",
      uses: "replication",
      title: "A machine's disk dies at peak",
      body: [
        "The machine leading partition 1 loses its disk. The controller sees it miss heartbeats and, within a few seconds, makes an in-sync follower the leader with epoch 8. Producers retry the writes that timed out.",
        "Each producer numbers its events, so the new leader drops a retry it already has: no duplicates. A replacement machine copies the partition back from the new leader over the next hour.",
      ],
      set: {
        p2: { state: "down", badge: "disk failed" },
        f1: { state: "lit", label: "New leader", badge: "epoch 8" },
      },
      unlink: ["producers>p2", "p2>fraud"],
      link: [
        link("producers", "f1", "event"),
        link("f1", "fraud", "event"),
        link("ctrl", "f1", { dashed: true, label: "leader, epoch 8" }),
      ],
      metrics: [
        { label: "Acknowledged events lost", value: "0", tone: "good" },
        { label: "Partition unavailable", value: "≈ 5 s" },
      ],
    },
    {
      kind: "recap",
      short: "Recap",
      title: "A log everyone can trust",
      body: ["Each promise in the brief is kept by one decision."],
      table: {
        head: ["Promise", "Decision", "Lesson"],
        rows: [
          ["1 GB/s in, 5 GB/s out", "sized by bytes and days kept", "Napkin math"],
          ["Cheap writes and reads", "append-only segments, offsets", "Storage engines"],
          ["Order per customer", "partition by customer id", "Sharding"],
          ["Replay and many teams", "per-group offsets, 7-day retention", "Pub/sub and events"],
          ["Never lose an ack", "leader + in-sync followers", "Replication"],
          ["One leader only", "controller, epochs as fencing", "Consensus and leader election"],
        ],
      },
    },
  ],
);

/* ============ After Reliability ============ */

export const WEB_CRAWLER: CaseStudy = caseStudy(
  {
    id: "web-crawler",
    title: "A web crawler that is polite at 1,000 pages a second",
    tagline:
      "Refresh 3 billion pages every month for a search engine, without ever hammering one website or getting lost in an endless one.",
    minutes: 11,
    level: "intermediate",
    tier: "integrate",
    concepts: [
      "napkin-math",
      "queues",
      "consistent-hashing",
      "rate-limiting",
      "files-media",
      "observability",
    ],
    learn: [
      "Turn a monthly target into pages a second and terabytes",
      "Keep a crawl fast overall and slow for each site",
      "Spot and escape traps that never end",
    ],
  },
  [
    {
      kind: "setup",
      short: "The brief",
      title: "Three billion pages a month",
      body: [
        "A search start-up needs a fresh copy of **3 billion web pages** every 30 days. Important pages and pages that change often should be fetched more often. The crawler must follow each site's crawling rules and must never send a site more requests than it can comfortably handle.",
      ],
      add: [
        node("seeds", "files", "Seed URLs", -4.4, 0),
        node("crawler", "worker", "Crawler", -0.6, 0),
        node("web", "internet", "The web", 3.6, 0, { sub: "30M websites" }),
      ],
      link: [link("seeds", "crawler", "request"), both("crawler", "web", 3)],
    },
    {
      kind: "technique",
      short: "Sizing",
      uses: "napkin-math",
      title: "About 1,150 pages a second",
      body: [
        "30 days is 2.6 million seconds, so 3,000,000,000 ÷ 2,600,000 ≈ **1,150 pages a second**. An average page is about 100 KB, so that's 115 MB a second, roughly 1 Gbit/s of downloading.",
        "One full copy is 3 billion × 100 KB = 300 TB; compressed about 4 to 1, **75 TB a month**.",
      ],
      metrics: [
        { label: "Pages per second", value: "≈ 1,150" },
        { label: "Download", value: "≈ 1 Gbit/s" },
        { label: "Storage per crawl", value: "≈ 75 TB compressed" },
      ],
    },
    {
      kind: "technique",
      short: "Frontier",
      uses: "queues",
      title: "The frontier: two layers of queues",
      body: [
        "URLs waiting to be fetched form the **frontier**. The front layer is a set of priority queues: a news home page goes in the top queue, an old archive page in a low one. The back layer has **one queue per website**, so every URL for one site waits in one line.",
        "Fetchers only ever take from the back queues. Priority decides what gets in line first; the per-site lines decide how fast each site is visited.",
      ],
      add: [
        node("prio", "queue", "Priority queues", -2.6, -2.4, { sub: "important first" }),
        node("hostq", "queue", "Per-site queues", -2.6, 2.4, { sub: "one per site", queue: 6 }),
      ],
      link: [
        link("seeds", "prio", "request"),
        link("prio", "hostq", "request"),
        link("hostq", "crawler", "request"),
      ],
      unlink: ["seeds>crawler"],
    },
    {
      kind: "solution",
      short: "Ownership",
      uses: "consistent-hashing",
      title: "Each website belongs to one machine",
      body: [
        "The crawl runs on 40 fetcher machines. A website's name is hashed onto a **consistent-hash ring**, so every URL of one site goes to the same machine, which alone holds that site's queue. Being polite to a site is now a local decision, with no coordination between machines.",
        "Adding a 41st machine moves only about 1/41 of the sites, not all of them.",
      ],
      set: { crawler: { label: "40 fetchers", sub: "hash(site) → fetcher" } },
      notes: [{ x: -0.6, y: -1.6, text: "example.org → fetcher 17, always", tone: "good" }],
    },
    {
      kind: "technique",
      short: "Polite",
      uses: "rate-limiting",
      title: "Fast overall, slow for each site",
      body: [
        "Each site's queue has its own limit: at most **one request a second**, or slower if the site's crawling rules ask for it. A site that answers “too many requests” or gets slower is backed off automatically. Each site's rules file is fetched once a day and cached.",
        "Speed comes from breadth, not depth: 1,150 pages a second is just one page a second from each of 1,150 sites at once, out of 30 million.",
      ],
      code: [
        "when = next_allowed[site]",
        "if now < when: put the site back, try another",
        "fetch(url); next_allowed[site] = now + max(1 s, crawl_delay, backoff)",
      ],
    },
    {
      kind: "insight",
      short: "Seen it",
      title: "Never fetch the same thing twice",
      body: [
        "Links are found many times. Before a URL joins the frontier, it is normalised (lower-case host, no tracking parameters) and checked against a **seen set** of 8-byte hashes: 3 billion × 8 bytes is 24 GB, split across the 40 machines.",
        "Many pages are copies under different addresses. A **fingerprint** of each page's text catches them, so copies are stored once.",
      ],
      add: [node("seen", "cache", "Seen set", -4.4, -2.4, { sub: "24 GB of hashes" })],
      link: [link("prio", "seen", { kind: "request", rate: 1 }, { kind: "response", back: true })],
    },
    {
      kind: "solution",
      short: "Storage",
      uses: "files-media",
      title: "Pages go into big files, not small ones",
      body: [
        "Storing 3 billion 100 KB objects one by one would be slow and costly. Instead, each fetcher appends pages, compressed, into **1 GB archive files** in object storage, and a table records where each URL lives: file name, offset and length.",
        "The search indexer reads whole archive files in order, which is exactly what object storage does best.",
      ],
      add: [
        node("store", "storage", "Page archives", 3.6, 2.8, { sub: "1 GB files, 75 TB" }),
        node("where", "db", "URL → file, offset", 0.8, 3.6),
      ],
      link: [link("crawler", "store", "file"), link("crawler", "where", "write")],
    },
    {
      kind: "case",
      short: "Spider trap",
      uses: "observability",
      title: "A calendar that never ends",
      body: [
        "A site's event calendar has a “next month” link on every page, forever. Overnight, its queue grows to **40 million URLs**, all different and all useless.",
        "A dashboard of pages fetched and new URLs found **per site** shows the outlier at once: a normal site finds fewer new links as the crawl goes on; this one finds more. The fix is a set of limits: a cap on URLs per site per crawl based on its importance, a maximum link depth, and a maximum URL length.",
      ],
      set: { hostq: { state: "hot", badge: "1 site: 40M URLs" } },
      add: [node("dash", "monitor", "Per-site dashboard", 3.6, -2.8, { sub: "new URLs per page" })],
      link: [link("crawler", "dash", "event")],
      quiz: {
        question: "Which signal best tells a spider trap from a big, genuine site?",
        options: [
          "The site has more than a million pages",
          "The number of new URLs found per page keeps rising instead of falling",
          "The site responds slowly",
        ],
        answer: 1,
        why: "A big real site is gradually exhausted: most links point to pages already seen. A trap generates fresh URLs on every page, so the ratio never falls.",
      },
    },
    {
      kind: "recap",
      short: "Recap",
      title: "Fast for us, gentle for them",
      body: [
        "The crawl is quick because it is spread wide, and safe because each site is handled in one place.",
      ],
      table: {
        head: ["Need", "Decision", "Lesson"],
        rows: [
          ["3B pages a month", "1,150 pages/s, 75 TB a crawl", "Napkin math"],
          ["Priorities and per-site lines", "two-layer frontier", "Message queues"],
          ["Politeness without coordination", "sites hashed to fetchers", "Consistent hashing"],
          ["Never overload a site", "one request/s per site, backoff", "Rate limiting"],
          ["Cheap storage", "1 GB compressed archives", "Files and media"],
          ["Escape traps", "per-site dashboards and caps", "Observability"],
        ],
      },
    },
  ],
);

export const ORDER_MATCHING: CaseStudy = caseStudy(
  {
    id: "order-matching",
    title: "A stock exchange matching engine",
    tagline:
      "A million orders a second at the opening bell, matched fairly in microseconds, with a standby that can take over without losing one trade.",
    minutes: 12,
    level: "advanced",
    tier: "integrate",
    concepts: [
      "latency-throughput",
      "unique-ids",
      "sharding",
      "replication",
      "pubsub",
      "rate-limiting",
    ],
    learn: [
      "Why one thread with no locks beats many threads here",
      "Make fairness a sequence number",
      "Fail over by replaying the same log",
    ],
  },
  [
    {
      kind: "setup",
      short: "The brief",
      title: "The opening bell",
      body: [
        "An exchange lists 5,000 shares. At the opening bell, brokers send up to **1 million orders a second**. Each order must be matched against waiting orders in under 50 microseconds inside the exchange, strictly **first come, first served at each price**, and every broker must see the results at the same moment.",
        "If a machine fails, trading must continue within a second, with every trade exactly as it was.",
      ],
      add: [
        node("brokers", "user", "Brokers", -4.4, 0, { sub: "1M orders/s" }),
        node("gw", "gateway", "Order gateways", -2, 0),
        node("engine", "server", "Matching engine", 1.2, 0),
      ],
      link: [both("brokers", "gw", 4), both("gw", "engine", 3)],
    },
    {
      kind: "insight",
      short: "One thread",
      uses: "latency-throughput",
      title: "One thread, no locks, all in memory",
      body: [
        "Each share has an **order book** in memory: buyers sorted from highest price down, sellers from lowest up, and a first-in-first-out line at each price. A new buy order at ₹101 trades with the cheapest sellers at or below ₹101, oldest first.",
        "One thread handles one book, one order at a time. With no locks, no disk and no network inside the loop, an order takes about **2 microseconds**: 500,000 orders a second from one thread, with the same answer every time.",
      ],
      code: [
        "while order.qty > 0 and best_sell.price <= order.price:",
        "    fill = min(order.qty, best_sell.qty)   # oldest at the best price first",
        "    trade(order, best_sell, fill)",
        "if order.qty > 0: book.buys.add(order)",
      ],
      set: { engine: { sub: "1 thread per book" } },
    },
    {
      kind: "solution",
      short: "Sequencer",
      uses: "unique-ids",
      title: "Fairness is a sequence number",
      body: [
        "Orders arrive through many gateways, so “who came first” needs one answer. Every order passes through a **sequencer** that gives it the next number in a gapless series and writes it to a log. The engine processes orders strictly in that order.",
        "Gaps are impossible by design, so anyone can check that no order was skipped.",
      ],
      add: [node("seq", "clock", "Sequencer", -0.4, -2.4, { sub: "#88,412,901, #88,412,902…" })],
      unlink: ["gw>engine"],
      link: [link("gw", "seq", "request"), link("seq", "engine", "request")],
    },
    {
      kind: "solution",
      short: "Split",
      uses: "sharding",
      title: "Shares spread across engines by volume",
      body: [
        "One thread can't take a million orders a second, but no order touches two shares. So the 5,000 shares are split across 20 engines **by expected volume**, not by hash: the busiest share gets a whole engine, and quiet shares share one.",
        "No trade ever needs two engines to agree.",
      ],
      set: { engine: { label: "Engine 1", sub: "1 busy share" } },
      add: [node("engine2", "server", "Engines 2–20", 1.2, 2.4, { sub: "4,999 shares" })],
      link: [link("seq", "engine2", "request")],
    },
    {
      kind: "technique",
      short: "Standby",
      uses: "replication",
      title: "Same log, same order, same book",
      body: [
        "A **standby** engine reads the same sequenced log and processes every order in the same order. Because the engine never reads the clock or uses randomness while matching, the standby's books are identical to the primary's, trade for trade.",
        "If the primary stops, the standby is already up to date and takes over in milliseconds. Each night's snapshot plus the log can rebuild any day exactly.",
      ],
      add: [node("standby", "server", "Standby engine 1", 4, 0, { sub: "same log, same state" })],
      link: [link("seq", "standby", "copy")],
      callout: {
        kind: "key",
        text: "Replicate the input, not the result: deterministic processing turns one log into identical copies.",
      },
    },
    {
      kind: "solution",
      short: "Market data",
      uses: "pubsub",
      title: "Everyone hears every trade at once",
      body: [
        "Trades and book changes are published on a **market data feed**, one message to all subscribers at the same moment, so no broker gets the news earlier. Every message has a sequence number.",
        "A subscriber that sees #501 then #503 knows it missed #502 and asks a recovery service for it, instead of trading on a wrong picture.",
      ],
      add: [node("feed", "stream", "Market data feed", 1.2, -3.6, { sub: "numbered messages" })],
      link: [link("engine", "feed", "event"), link("feed", "brokers", { kind: "event", rate: 3 })],
      quiz: {
        question: "Why does the standby engine end up with exactly the same order books?",
        options: [
          "It copies the primary's memory every second",
          "It processes the same sequenced orders with deterministic code",
          "Both engines are on the same machine",
        ],
        answer: 1,
        why: "Same inputs in the same order through code with no clocks or randomness give the same state. Only the log needs to be copied.",
      },
    },
    {
      kind: "case",
      short: "Runaway",
      uses: "rate-limiting",
      title: "A trading program runs away",
      body: [
        "At 10:41 a broker's program has a bug and sends **80,000 orders a second**. The gateway limits each session to 2,000 orders a second, so the excess is rejected before it reaches the sequencer, and every other broker's orders keep flowing.",
        "Orders priced far from the last trade are rejected by price bands, and the broker's **kill switch** cancels all of its open orders with one command.",
      ],
      set: { gw: { state: "hot", badge: "1 session: 80k/s" } },
      metrics: [
        { label: "Orders reaching the engine", value: "≤ 2,000/s from that session", tone: "good" },
        { label: "Other brokers affected", value: "none", tone: "good" },
      ],
    },
    {
      kind: "recap",
      short: "Recap",
      title: "Fast, fair and replayable",
      body: ["Each requirement became one design decision."],
      table: {
        head: ["Requirement", "Decision", "Lesson"],
        rows: [
          ["Microseconds per order", "one thread per book, in memory", "Latency and throughput"],
          ["First come, first served", "gapless sequence numbers", "Unique IDs at scale"],
          ["A million orders a second", "shares split by volume", "Sharding"],
          ["Fail over in a second", "standby replays the same log", "Replication"],
          ["Same news for everyone", "numbered feed, gap recovery", "Pub/sub and events"],
          ["One bad program", "per-session limits, kill switch", "Rate limiting"],
        ],
      },
    },
  ],
);

/* ============ After Architecture ============ */

export const TRENDING_TOPICS: CaseStudy = caseStudy(
  {
    id: "trending-topics",
    title: "Trending topics, updated every minute",
    tagline:
      "Find the top 10 rising hashtags in every country from 60,000 hashtag uses a second, even when one tag is in half of all posts.",
    minutes: 10,
    level: "intermediate",
    tier: "combine",
    concepts: ["napkin-math", "sharding", "batch-stream", "caching"],
    learn: [
      "Why one counter per hashtag melts during a final",
      "Count in one-minute windows and merge top lists",
      "Make “trending” mean rising, not just big",
    ],
  },
  [
    {
      kind: "setup",
      short: "The brief",
      title: "What's everyone talking about?",
      body: [
        "A social app shows the **top 10 trending hashtags** for each of 200 countries, refreshed every minute. It gets 500 million posts a day, and the trending panel is on every home screen.",
      ],
      add: [
        node("posters", "phone", "Posters", -4.4, -1.4),
        node("app", "server", "Post service", -1.6, -1.4),
        node("counts", "db", "Tag counts", 1.6, -1.4),
        node("readers", "phone", "Readers", -4.4, 2),
      ],
      link: [both("posters", "app", 3), link("app", "counts", "write"), both("readers", "app", 3)],
    },
    {
      kind: "technique",
      short: "Sizing",
      uses: "napkin-math",
      title: "60,000 tag uses a second at peak",
      body: [
        "500 million posts ÷ 86,400 s ≈ 5,800 posts a second on average; during a big final it's about **30,000**. With two hashtags per post on average, that is **60,000 counter updates a second**. The panel is read about 50,000 times a second.",
      ],
      metrics: [
        { label: "Tag uses at peak", value: "≈ 60,000 /s", tone: "bad" },
        { label: "Panel reads", value: "≈ 50,000 /s" },
      ],
    },
    {
      kind: "problem",
      short: "Hot row",
      uses: "sharding",
      title: "One row for #final",
      body: [
        "The first design adds one to a row per hashtag. In the last minute of a final, **40% of all posts** carry the same tag: 12,000 updates a second to one row, all waiting for the same lock. Sharding the table by hashtag doesn't help, because the hot tag lives on one shard.",
      ],
      set: { counts: { state: "hot", badge: "#final: 12k/s" } },
    },
    {
      kind: "solution",
      short: "By post",
      uses: "sharding",
      title: "Split by post, not by hashtag",
      body: [
        "Posts go into a **stream** with 32 partitions, split by post id, so every partition gets an even share whatever is trending. A counter worker per partition keeps counts in its own memory for the current minute.",
        "#final is now counted in 32 places at once, 375 times a second each, and nothing is locked.",
      ],
      remove: ["counts"],
      add: [
        node("stream", "stream", "Post stream", 1.4, -1.4, { sub: "32 partitions by post id" }),
        node("workers", "worker", "Counter workers", 4, -1.4, { sub: "32, counts in memory" }),
      ],
      link: [link("app", "stream", "event"), link("stream", "workers", { kind: "event", rate: 3 })],
    },
    {
      kind: "technique",
      short: "Windows",
      uses: "batch-stream",
      title: "Minutes, windows and “rising”",
      body: [
        "At the end of each minute, every worker sends its **top 1,000 tags per country** for that minute to a merger, which adds them up. The merger keeps the last 60 minutes as 60 one-minute buckets: a sliding one-hour window.",
        "Raw counts would always crown #goodmorning. So the score compares the last hour with the **same hour last week**: a tag trends when it is rising unusually fast.",
      ],
      add: [node("merger", "worker", "Merger", 4, 1.6, { sub: "60 one-minute buckets" })],
      link: [link("workers", "merger", "event")],
      code: [
        "score(tag) = count_last_hour(tag) / (count_same_hour_last_week(tag) + 50)",
        "top10[country] = highest scores, refreshed every minute",
      ],
      quiz: {
        question: "Each worker sends only its local top 1,000. What can go wrong?",
        options: [
          "Nothing, the global top 10 is always exact",
          "A tag that is just outside the top 1,000 on every worker could be missed, though it is popular overall",
          "The merger receives too much data",
        ],
        answer: 1,
        why: "Merging local top lists is approximate. With 1,000 per worker and only 10 shown, a tag big enough to matter is almost always in the local lists, an accepted trade-off for sending kilobytes instead of millions of counts.",
      },
    },
    {
      kind: "solution",
      short: "Cache",
      uses: "caching",
      title: "The panel comes from a cache",
      body: [
        "Every minute the merger writes 200 small lists, one per country, to a **cache**. The 50,000 reads a second are answered from it and nearly all are hits. The list is the same for everyone in a country, so the panel is also cached on phones for 60 seconds.",
      ],
      add: [node("cache", "cache", "Top-10 cache", 1.4, 2, { sub: "200 lists, 1 min" })],
      link: [link("merger", "cache", "write"), both("app", "cache", 3)],
    },
    {
      kind: "case",
      short: "Bots",
      uses: "batch-stream",
      title: "5,000 new accounts push one tag",
      body: [
        "An hour after a crypto scam launches, #freecoins is rising fast: 5,000 accounts created yesterday all post it. The counter workers now count **distinct accounts** per tag rather than posts, and give accounts younger than a week a small weight.",
        "#freecoins drops out of the top 10 without anyone deleting a post, and the pattern goes to the safety team.",
      ],
      notes: [
        { x: 1.6, y: 3.6, text: "distinct, trusted accounts count, not posts", tone: "good" },
      ],
    },
    {
      kind: "recap",
      short: "Recap",
      title: "Trending, in four ideas",
      body: ["Spread the work evenly, count in windows, merge small lists, serve from a cache."],
      table: {
        head: ["Problem", "Decision", "Lesson"],
        rows: [
          ["60,000 tag uses a second", "measured before designing", "Napkin math"],
          ["One very hot tag", "partition by post id, not tag", "Sharding"],
          ["Rising, not just big", "one-hour window vs last week", "Batch and stream processing"],
          ["50,000 panel reads a second", "200 lists in a cache", "Caching"],
        ],
      },
    },
  ],
);

export const METRICS_PLATFORM: CaseStudy = caseStudy(
  {
    id: "metrics-platform",
    title: "A metrics platform for 20,000 servers",
    tagline:
      "A million data points a second, charts that load in under a second, a year of history, and a guard against one label that would blow it all up.",
    minutes: 11,
    level: "intermediate",
    tier: "integrate",
    concepts: [
      "napkin-math",
      "storage-engines",
      "queues",
      "sharding",
      "batch-stream",
      "observability",
    ],
    learn: [
      "Why time-series data needs its own storage shape",
      "Shrink 16 bytes a point to under 2",
      "Keep a year of history with roll-ups",
    ],
  },
  [
    {
      kind: "setup",
      short: "The brief",
      title: "Every server, every 10 seconds",
      body: [
        "A company runs 20,000 servers. Each reports about 500 numbers (CPU, memory, requests, errors, queue lengths) every **10 seconds**. Engineers want dashboards over the last hour to load in under a second, alerts that see problems within a minute, and a year of history for capacity planning.",
      ],
      add: [
        node("agents", "server", "20,000 servers", -4.4, 0, { sub: "agent on each" }),
        node("tsdb", "db", "Metrics store", 0.4, 0, { sub: "?" }),
        node("dash", "monitor", "Dashboards & alerts", 4, 0),
      ],
      link: [link("agents", "tsdb", { kind: "write", rate: 4 }), both("dash", "tsdb", 2)],
    },
    {
      kind: "technique",
      short: "Sizing",
      uses: "napkin-math",
      title: "A million points a second",
      body: [
        "20,000 × 500 is **10 million series** (one line on a chart each). One point every 10 seconds per series is **1 million points a second**. A point is a timestamp and a value, 16 bytes raw: 16 MB a second, **1.4 TB a day**, half a petabyte a year.",
      ],
      table: {
        head: ["Quantity", "Working", "Result"],
        rows: [
          ["Series", "20,000 × 500", "10 million"],
          ["Points per second", "10M ÷ 10 s", "1 million"],
          ["Raw bytes per day", "1M × 16 B × 86,400", "≈ 1.4 TB"],
        ],
      },
    },
    {
      kind: "problem",
      short: "Rows",
      uses: "storage-engines",
      title: "A row per point drowns a normal database",
      body: [
        "Stored as rows with indexes, a million inserts a second mean a million index updates scattered over the disk, and a year is **31 trillion rows**. Deleting old data means deleting rows one by one.",
      ],
      set: { tsdb: { state: "hot", badge: "1M inserts/s" } },
    },
    {
      kind: "solution",
      short: "Blocks",
      uses: "storage-engines",
      title: "Two-hour blocks, compressed",
      body: [
        "Points for each series are kept in memory for 2 hours, protected by an append-only **write-ahead log**, then written once as a compressed, never-changed **block**. Timestamps arrive every 10 s, so storing the change of the change is usually 0; values change little, so storing only the differing bits is tiny.",
        "A point shrinks from 16 bytes to about **1.4**: 120 GB a day instead of 1.4 TB. Old data is deleted by dropping whole blocks.",
      ],
      set: { tsdb: { state: "ok", badge: "", sub: "2-hour blocks, ≈1.4 B/point" } },
      metrics: [
        { label: "Bytes per point", value: "16 → ≈ 1.4", tone: "good" },
        { label: "Per day", value: "≈ 120 GB", tone: "good" },
      ],
    },
    {
      kind: "solution",
      short: "Buffer",
      uses: "queues",
      title: "A buffer in front of storage",
      body: [
        "Agents write into a **queue** that holds an hour of data, and storage nodes take from it at their own pace. When a storage node restarts, points wait in the queue instead of being dropped by 20,000 agents at once.",
      ],
      add: [node("queue", "queue", "Ingest queue", -2, 0, { sub: "holds 1 hour", queue: 4 })],
      unlink: ["agents>tsdb"],
      link: [link("agents", "queue", { kind: "write", rate: 4 }), link("queue", "tsdb", "write")],
    },
    {
      kind: "technique",
      short: "Shards",
      uses: "sharding",
      title: "Shard by series",
      body: [
        "The 10 million series are spread over 20 storage shards by a hash of the metric name and labels: 500,000 series each. All points of one series stay together, so drawing one line reads one shard.",
        "A query such as “CPU of every server in the checkout service” fans out to all shards in parallel and the answers are merged.",
      ],
      set: { tsdb: { label: "20 store shards", sub: "hash(series)" } },
      add: [node("query", "service", "Query layer", 2.4, 2.2, { sub: "fan out, merge" })],
      unlink: ["dash>tsdb"],
      link: [both("dash", "query", 2), both("query", "tsdb", 3)],
    },
    {
      kind: "technique",
      short: "Roll-ups",
      uses: "batch-stream",
      title: "A year of history at a fraction of the size",
      body: [
        "Nobody reads 10-second points from last March. A nightly batch job turns blocks older than 7 days into **1-minute** averages, minimums and maximums, and those older than 30 days into **1-hour** ones.",
        "A year of hourly points is 8,760 per series instead of 3.15 million. Dashboards choose the resolution to match the time range.",
      ],
      add: [node("rollup", "worker", "Roll-up job", 0.4, -2.6, { sub: "nightly" })],
      link: [link("tsdb", "rollup", "heavy"), link("rollup", "tsdb", "write")],
      table: {
        head: ["Age", "Resolution", "Points per series per day"],
        rows: [
          ["0–7 days", "10 s", "8,640"],
          ["7–30 days", "1 min", "1,440"],
          ["30 days – 1 year", "1 hour", "24"],
        ],
      },
    },
    {
      kind: "case",
      short: "Explosion",
      uses: "observability",
      title: "Someone adds the user id as a label",
      body: [
        "A team adds `user_id` as a label on a request counter. Each user becomes a new series: in an hour the platform goes from 10 million series to **300 million**, memory runs out and every dashboard slows down.",
        "The fix is a **series limit per team**, with rejected points counted and shown on the team's own dashboard, and a rule of thumb: labels must have a small, fixed set of values. Per-user detail belongs in logs and traces.",
      ],
      set: { tsdb: { state: "hot", badge: "300M series" }, queue: { queue: 8 } },
      quiz: {
        question: "Why is a user id a bad metric label?",
        options: [
          "It is personal data",
          "Every distinct value creates a new series, so the number of series grows with users",
          "Labels can't contain numbers",
        ],
        answer: 1,
        why: "Series = metric × every combination of label values. Unbounded values, such as user or request ids, multiply series until memory and indexes break.",
      },
    },
    {
      kind: "recap",
      short: "Recap",
      title: "Shaped for time",
      body: [
        "Metrics are written once, read by time range and aged out in bulk; the design follows that shape.",
      ],
      table: {
        head: ["Problem", "Decision", "Lesson"],
        rows: [
          ["1M points a second", "sized in series and bytes", "Napkin math"],
          ["Too many tiny writes", "2-hour compressed blocks", "Storage engines"],
          ["Storage restarts", "an hour of buffer", "Message queues"],
          ["10M series", "20 shards by series hash", "Sharding"],
          ["A year of history", "nightly roll-ups", "Batch and stream processing"],
          ["One bad label", "per-team series limits", "Observability"],
        ],
      },
    },
  ],
);

/* ============ After Security ============ */

export const VIDEO_CALLS: CaseStudy = caseStudy(
  {
    id: "video-calls",
    title: "Group video calls for a million meetings",
    tagline:
      "Ten faces on screen, under 200 ms of delay, a million meetings at 9 am, and a call that survives its server dying.",
    minutes: 11,
    level: "intermediate",
    tier: "integrate",
    concepts: [
      "latency-throughput",
      "napkin-math",
      "realtime",
      "load-balancing",
      "encryption",
      "redundancy",
    ],
    learn: [
      "Why late video is as bad as lost video",
      "Why a forwarding server beats everyone-to-everyone",
      "Keep a call going when its server fails",
    ],
  },
  [
    {
      kind: "setup",
      short: "The brief",
      title: "9 am, a million meetings",
      body: [
        "A video-calling product hosts meetings of up to 25 people. At the 9 am peak there are **1 million meetings** at once, 5 people each on average. Speech must reach others in under **200 ms**, or people start talking over each other.",
      ],
      add: [
        node("alice", "browser", "Ana", -4, -2),
        node("ben", "phone", "Ben", -4, 2),
        node("cara", "browser", "Cara", 3, -2),
        node("dev", "phone", "Dev", 3, 2),
      ],
      link: [
        link("alice", "cara", "heavy"),
        link("ben", "dev", "heavy"),
        link("alice", "dev", "heavy"),
      ],
    },
    {
      kind: "insight",
      short: "Too late",
      uses: "latency-throughput",
      title: "Late is the same as lost",
      body: [
        "A chat message that arrives a second late is fine. A slice of video that arrives a second late is useless. So media goes over **UDP**: a lost packet is not resent, the player hides the gap, and the next frame comes along 33 ms later.",
        "The design chases latency, not perfect delivery.",
      ],
      callout: {
        kind: "key",
        text: "Retransmitting a lost packet takes at least one more round trip, which a 200 ms budget can't afford.",
      },
    },
    {
      kind: "problem",
      short: "Mesh",
      uses: "napkin-math",
      title: "Everyone sending to everyone",
      body: [
        "In a 10-person call where everyone sends directly to everyone, each person uploads their 1.5 Mbit/s video **9 times**: 13.5 Mbit/s of upload. Many home connections upload under 10. The call falls apart beyond 4 or 5 people.",
      ],
      metrics: [
        { label: "Upload per person, 10 people", value: "9 × 1.5 = 13.5 Mbit/s", tone: "bad" },
      ],
      set: { alice: { state: "hot", badge: "uploading 9×" } },
    },
    {
      kind: "solution",
      short: "Forwarder",
      uses: "realtime",
      title: "A forwarding server in the middle",
      body: [
        "Each person sends their video **once** to a forwarding server, which copies it to everyone else without decoding it. Joining, leaving, muting and “who is speaking” travel separately over a persistent **signalling** connection.",
        "Upload per person drops to 1.5 Mbit/s, whatever the size of the meeting.",
      ],
      add: [
        node("sfu", "server", "Forwarding server", -0.4, 0, { sub: "copies, never decodes" }),
        node("signal", "service", "Signalling", -0.4, -3.4, { sub: "join, mute, speaker" }),
      ],
      set: { alice: { state: "ok", badge: "" } },
      relink: [
        link("alice", "sfu", "heavy"),
        link("ben", "sfu", "heavy"),
        link("sfu", "cara", "heavy"),
        link("sfu", "dev", "heavy"),
        link("alice", "signal", "event", { kind: "event", back: true }),
      ],
    },
    {
      kind: "technique",
      short: "Layers",
      uses: "latency-throughput",
      title: "Three qualities from every sender",
      body: [
        "Each person sends three versions of their video: high, medium and a tiny thumbnail. The forwarding server sends each viewer only what fits: the active speaker in high, the other faces as thumbnails, and lower quality to someone on a weak phone connection.",
        "A viewer in a 10-person call downloads about 1.5 + 8 × 0.15 ≈ **2.7 Mbit/s**, and one slow connection no longer drags everyone down.",
      ],
      set: { dev: { badge: "weak signal: low layer" } },
    },
    {
      kind: "solution",
      short: "Placement",
      uses: "load-balancing",
      title: "One meeting, one server, near its people",
      body: [
        "All of a meeting's people must be on the same forwarding server, so placement is by **meeting id**, not per request. The first person to join picks a region close to them; within it, the least-loaded server with room is chosen.",
        "1 million meetings × 5 viewers × 2.7 Mbit/s is about 13.5 Tbit/s out. At 10 Gbit/s per server that's 1,350 servers, about **2,000** with headroom.",
      ],
      add: [node("place", "lb", "Meeting placement", -3.2, -3.4, { sub: "meeting id → server" })],
      link: [link("signal", "place", "request")],
      metrics: [
        { label: "Traffic out", value: "≈ 13.5 Tbit/s" },
        { label: "Forwarding servers", value: "≈ 2,000" },
      ],
    },
    {
      kind: "technique",
      short: "Encryption",
      uses: "encryption",
      title: "Who can see the video?",
      body: [
        "Every hop is encrypted, so nobody on the network can watch. But the forwarding server decrypts and re-encrypts, so the company could in principle see the call.",
        "For sensitive meetings, senders also encrypt each frame with a key shared only among participants. The server can still forward the frames, but can't read them. The cost: no server-side recording or live captions in those meetings.",
      ],
      notes: [{ x: -0.4, y: 1.6, text: "end-to-end: server forwards, can't read", tone: "good" }],
    },
    {
      kind: "case",
      short: "Server dies",
      uses: "redundancy",
      title: "The forwarding server dies mid-sentence",
      body: [
        "A forwarding server crashes with 400 meetings on it. Clients notice the silence within a second, and signalling, which kept each meeting's state (who is in, who is muted), assigns each meeting a new server. Clients reconnect and resend; the video freezes for about **3 seconds**.",
        "Because no meeting state lived on the forwarding server, nothing has to be recovered from it.",
      ],
      set: { sfu: { state: "down", badge: "crashed" } },
      add: [
        node("sfu2", "server", "Spare server", 1.8, 0, {
          state: "lit",
          badge: "400 meetings moved",
        }),
      ],
      relink: [
        link("alice", "sfu2", "heavy"),
        link("ben", "sfu2", "heavy"),
        link("sfu2", "cara", "heavy"),
        link("sfu2", "dev", "heavy"),
        link("alice", "signal", "event", { kind: "event", back: true }),
        link("signal", "place", "request"),
      ],
      metrics: [{ label: "Interruption", value: "≈ 3 s", tone: "good" }],
      quiz: {
        question:
          "Why does keeping meeting state in signalling, not on the forwarding server, matter?",
        options: [
          "It makes the video sharper",
          "A forwarding server can die and be replaced without losing who is in the call and who is muted",
          "Signalling is cheaper to run",
        ],
        answer: 1,
        why: "The forwarding server becomes stateless and replaceable. The meeting's facts live elsewhere, so moving the meeting is just reconnecting.",
      },
    },
    {
      kind: "recap",
      short: "Recap",
      title: "A call that stays live",
      body: ["Each decision trades something for lower delay or higher survival."],
      table: {
        head: ["Need", "Decision", "Lesson"],
        rows: [
          ["Under 200 ms", "UDP, no resends", "Latency and throughput"],
          ["Upload that fits at home", "mesh fails at 10 people", "Napkin math"],
          ["Send once", "forwarding server + signalling", "Real-time updates"],
          ["Weak connections", "three quality layers", "Latency and throughput"],
          ["A million meetings", "placement by meeting id", "Load balancing"],
          ["Private meetings", "frame-level end-to-end keys", "Encryption and secrets"],
          ["Server dies", "state in signalling, fast move", "Redundancy and failover"],
        ],
      },
    },
  ],
);
