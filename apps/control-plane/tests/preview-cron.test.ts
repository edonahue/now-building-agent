import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler from "../api/cron/daily.js";

vi.mock("@vercel/connect", () => ({
  getToken: async () => "fixture-read-token",
}));

const url = "https://observer.example/api/cron/daily";
const headers = { authorization: "Bearer fixture-cron-secret" };

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "fixture-cron-secret");
  vi.stubEnv("NOW_BUILDING_HEALTH_SECRET", "fixture-health-secret");
  vi.stubEnv("HEALTHCHECKS_PING_URL", "");
  vi.stubEnv("GITHUB_API_BASE_URL", "https://api.github.test");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("hosted observer trial", () => {
  it("accepts only authenticated POST in Preview and uses GitHub as its only network dependency", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    const request = vi.fn(async (input: string) => {
      expect(new URL(input).origin).toBe("https://api.github.test");
      return Response.json([]);
    });
    vi.stubGlobal("fetch", request);
    expect(
      (await handler.fetch(new Request(url, { method: "POST" }))).status,
    ).toBe(401);
    expect((await handler.fetch(new Request(url, { headers }))).status).toBe(
      405,
    );
    expect(request).not.toHaveBeenCalled();

    const response = await handler.fetch(
      new Request(url, { method: "POST", headers }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({
      status: "healthy_noop",
      eventCount: 0,
      candidateCount: 0,
    });
    expect(request).toHaveBeenCalled();
  });

  it("continues to require the production monitor", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect((await handler.fetch(new Request(url, { headers }))).status).toBe(
      503,
    );
  });
});
