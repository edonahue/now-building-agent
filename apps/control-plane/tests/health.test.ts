import { describe, expect, it, vi } from "vitest";
import { HealthchecksReporter } from "../src/health.js";

describe("Healthchecks reporter", () => {
  const pingUrl = "https://hc-ping.example/check/";

  it("posts start and failure to their suffixes and success to the base URL", async () => {
    const request = vi.fn(
      async (_url: URL, _init: RequestInit) => new Response("OK\n"),
    );
    const reporter = new HealthchecksReporter(pingUrl, request as typeof fetch);

    await reporter.start("trial");
    await reporter.success("trial");
    await reporter.fail("trial");

    expect(request.mock.calls.map(([url]) => url.pathname)).toEqual([
      "/check/start",
      "/check",
      "/check/fail",
    ]);
    expect(request.mock.calls.map(([, init]) => init.method)).toEqual([
      "POST",
      "POST",
      "POST",
    ]);
  });

  it("reports an ignored ping even when its HTTP status is 200", async () => {
    const request: typeof fetch = async () => new Response("not found");
    const reporter = new HealthchecksReporter(pingUrl, request);

    await expect(reporter.success("trial")).rejects.toThrow("not acknowledged");
  });
});
