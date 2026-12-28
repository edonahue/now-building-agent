import { describe, expect, it } from "vitest";
import {
  clusterEvents,
  isEnabledRepository,
  repositoryPolicies,
} from "../../../src/index.js";
import { normalizeCommit } from "../../../src/providers/github.js";
import { InMemoryHealthStore } from "../src/health.js";
import { runDaily } from "../src/run.js";

const event = normalizeCommit({
  repository: "edonahue/pirate-arcade-web",
  sha: "a".repeat(40),
  title: "Kraken encounter",
  committedAt: "2026-09-13T09:00:00Z",
  changedFileFamilies: ["application"],
});
const authorized = repositoryPolicies
  .map(({ repository }) => repository)
  .filter((repository) => isEnabledRepository(repository));
const now = new Date("2026-09-13T10:15:00Z");
const healthchecks = {
  start: async () => {},
  success: async () => {},
  fail: async () => {},
};

describe("daily control-plane run", () => {
  it("collects authorized repositories and records sanitized success state without a model", async () => {
    const store = new InMemoryHealthStore();
    const scanned: string[] = [];
    const result = await runDaily({
      collector: {
        listEvents: async (repository) => {
          scanned.push(repository);
          return repository === event.repository ? [event] : [];
        },
      },
      healthStore: store,
      healthchecks,
      now,
      windowHours: 168,
    });
    expect(result.drafts).toEqual([]);
    expect(result.state).toMatchObject({
      status: "healthy_candidates",
      eventCount: 1,
      candidateCount: 1,
      draftCount: 0,
    });
    expect(store.value?.errorCode).toBeUndefined();
    expect(store.value?.observedThrough).toBe("2026-09-13T10:15:00.000Z");
    expect(scanned).toEqual(authorized);
    expect(store.value?.repositoryResults).toHaveLength(authorized.length);
  });
  it("does not make an unstructured direct commit a merged episode", () => {
    expect(clusterEvents([event])).toHaveLength(1);
  });
  it("records a total outage without advancing the observation timestamp", async () => {
    const store = new InMemoryHealthStore();
    let failed = false;
    await expect(
      runDaily({
        collector: {
          listEvents: async () => {
            throw new Error("GitHub rate limited");
          },
        },
        healthStore: store,
        healthchecks: {
          ...healthchecks,
          fail: async () => {
            failed = true;
          },
        },
        now,
        windowHours: 168,
      }),
    ).resolves.toMatchObject({ state: { status: "failed" } });
    expect(store.value?.status).toBe("failed");
    expect(store.value?.failedRepositories).toEqual(authorized);
    expect(store.value?.observedThrough).toBeUndefined();
    expect(failed).toBe(true);
  });

  it("records a quiet window as successful observation", async () => {
    const result = await runDaily({
      collector: { listEvents: async () => [] },
      healthStore: new InMemoryHealthStore(),
      healthchecks,
      now,
      windowHours: 168,
    });
    expect(result.state).toMatchObject({
      status: "healthy_noop",
      eventCount: 0,
      candidateCount: 0,
      observedThrough: now.toISOString(),
    });
  });

  it("retains observed evidence when only one source fails", async () => {
    const failAt = authorized.find(
      (repository) => repository !== event.repository,
    )!;
    const result = await runDaily({
      collector: {
        listEvents: async (repository) => {
          if (repository === failAt) throw new Error("GitHub unavailable");
          return repository === event.repository ? [event] : [];
        },
      },
      healthStore: new InMemoryHealthStore(),
      healthchecks,
      now,
      windowHours: 168,
    });
    expect(result.events).toEqual([event]);
    expect(result.state).toMatchObject({
      status: "degraded",
      failedRepositories: [failAt],
      observedThrough: now.toISOString(),
    });
  });
});
