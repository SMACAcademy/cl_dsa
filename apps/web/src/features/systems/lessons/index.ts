import type { Lesson, Module } from "../model";
import { BATCH_STREAM, MICROSERVICES, SAGAS, SERVICE_DISCOVERY } from "./architecture";
import { AI_AGENTS, EVALS_COST, GUARDRAILS, LLM_CALLS, RAG } from "./ai";
import { APIS, PUBSUB, QUEUES, REALTIME } from "./communication";
import { INDEXES, REPLICATION, SQL_NOSQL, STORAGE_ENGINES } from "./data1";
import { CAP, CONSISTENT_HASHING, SHARDING, UNIQUE_IDS } from "./data2";
import { CONSENSUS, FILES_MEDIA, TRANSACTIONS } from "./data3";
import { API_FACADE, CHANGE_DATA_CAPTURE, FILE_BATCH, MAINFRAMES, STRANGLER_FIG } from "./legacy";
import { LATENCY_THROUGHPUT, NAPKIN_MATH, REQUEST_JOURNEY } from "./foundations";
import { AGENTS_IN_PRODUCTION, MULTI_AGENT } from "./ai2";
import { CAPACITY_PLANNING, CONSISTENCY_MODELS, QUORUMS_CLOCKS } from "./planet";
import { CELLS_BLAST_RADIUS, CONFLICT_RESOLUTION, MULTI_REGION } from "./planet2";
import { LOAD_BALANCING } from "./loadBalancing";
import { OBSERVABILITY, RATE_LIMITING, REDUNDANCY, TIMEOUTS_RETRIES } from "./reliability";
import { CACHING, CDN, SCALE_UP_OUT, STATELESS } from "./scaling";
import { AUTHENTICATION, AUTHORIZATION, ENCRYPTION } from "./security";
import { CICD, TESTING } from "./shipping";
import { CHAT, HLD_LLD, NEWS_FEED, URL_SHORTENER } from "./whole";

/** Every module in teaching order. Modules without lessons yet are hidden. */
const ALL_MODULES: Module[] = [
  {
    id: "foundations",
    number: "01",
    title: "Foundations",
    blurb: "What happens when a learner opens AlgoVerse, and how to reason about speed and size.",
    lessons: [REQUEST_JOURNEY, LATENCY_THROUGHPUT, NAPKIN_MATH],
  },
  {
    id: "scaling",
    number: "02",
    title: "Scaling",
    blurb: "From one server to many: balancing, statelessness, caches and the edge.",
    lessons: [SCALE_UP_OUT, LOAD_BALANCING, STATELESS, CACHING, CDN],
  },
  {
    id: "data",
    number: "03",
    title: "Data & storage",
    blurb: "Where the data lives, how it is found fast, copied, split and kept correct.",
    lessons: [
      SQL_NOSQL,
      INDEXES,
      STORAGE_ENGINES,
      REPLICATION,
      SHARDING,
      CONSISTENT_HASHING,
      UNIQUE_IDS,
      CAP,
      CONSENSUS,
      TRANSACTIONS,
      FILES_MEDIA,
    ],
  },
  {
    id: "communication",
    number: "04",
    title: "Communication",
    blurb: "How programs ask each other for things, now or later.",
    lessons: [APIS, QUEUES, PUBSUB, REALTIME],
  },
  {
    id: "reliability",
    number: "05",
    title: "Reliability",
    blurb: "Everything fails eventually. Designing so that no single failure takes you down.",
    lessons: [REDUNDANCY, RATE_LIMITING, TIMEOUTS_RETRIES, OBSERVABILITY],
  },
  {
    id: "architecture",
    number: "06",
    title: "Architecture",
    blurb: "Splitting a system into services, and keeping work correct across them.",
    lessons: [MICROSERVICES, SERVICE_DISCOVERY, SAGAS, BATCH_STREAM],
  },
  {
    id: "security",
    number: "07",
    title: "Security",
    blurb: "Who you are, what you may do, and keeping secrets secret.",
    lessons: [AUTHENTICATION, AUTHORIZATION, ENCRYPTION],
  },
  {
    id: "shipping",
    number: "08",
    title: "Shipping",
    blurb: "Getting changes to learners quickly and safely.",
    lessons: [TESTING, CICD],
  },
  {
    id: "whole",
    number: "09",
    title: "Whole systems",
    blurb: "Everything together: designing real products end to end.",
    lessons: [HLD_LLD, URL_SHORTENER, NEWS_FEED, CHAT],
  },
  {
    id: "legacy",
    number: "10",
    title: "Legacy integration",
    blurb:
      "Working with the systems that already run the business: mainframes, files and gradual replacement.",
    lessons: [MAINFRAMES, FILE_BATCH, API_FACADE, STRANGLER_FIG, CHANGE_DATA_CAPTURE],
  },
  {
    id: "ai",
    number: "11",
    title: "AI systems",
    blurb:
      "Adding language models safely: gateways, answers from your own documents, agents, guardrails and evals.",
    lessons: [LLM_CALLS, RAG, AI_AGENTS, GUARDRAILS, EVALS_COST, AGENTS_IN_PRODUCTION, MULTI_AGENT],
  },
  {
    id: "planet",
    number: "12",
    title: "Planet-scale systems",
    blurb:
      "Interview-grade depth: 10 million requests a second, consistency under partitions, surviving a region failure, and containing every failure.",
    lessons: [
      CAPACITY_PLANNING,
      CONSISTENCY_MODELS,
      QUORUMS_CLOCKS,
      CONFLICT_RESOLUTION,
      MULTI_REGION,
      CELLS_BLAST_RADIUS,
    ],
  },
];

export const MODULES: readonly Module[] = ALL_MODULES.filter((m) => m.lessons.length > 0);
export const LESSONS: readonly Lesson[] = MODULES.flatMap((m) => m.lessons);

export function findLesson(id: string) {
  for (const module of MODULES) {
    const index = module.lessons.findIndex((l) => l.id === id);
    if (index < 0) continue;
    const lesson = module.lessons[index] as Lesson;
    const flat = LESSONS.indexOf(lesson);
    return {
      lesson,
      module,
      index,
      count: module.lessons.length,
      prev: LESSONS[flat - 1],
      next: LESSONS[flat + 1],
    };
  }
  return undefined;
}
