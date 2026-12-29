import { describe, expect, it } from "vitest";
import { GitHubRestCollector } from "../src/github-rest.js";

describe("read-only GitHub collection", () => {
  it("paginates normalized facts and derives file families before the core", async () => {
    const requests: string[] = [];
    const request: typeof fetch = async (input, init) => {
      const url = String(input);
      requests.push(url);
      expect(new Headers(init?.headers).get("authorization")).toBe(
        "Bearer short-lived-token",
      );
      if (url.includes("/pulls?") && url.includes("page=2"))
        return Response.json([]);
      if (url.includes("/pulls?"))
        return Response.json(
          [
            {
              number: 4,
              title: "A merged change",
              merged_at: "2026-09-13T09:00:00Z",
              merge_commit_sha: "a".repeat(40),
              labels: [],
            },
          ],
          {
            headers: {
              link: '<https://api.github.test/repos/edonahue/example/pulls?state=closed&page=2>; rel="next"',
            },
          },
        );
      if (url.includes("/pulls/4/files"))
        return Response.json([{ filename: "src/app.ts" }]);
      if (url.includes("/pulls/4/commits?"))
        return Response.json([{ sha: "b".repeat(40) }]);
      if (url.includes("/commits?"))
        return Response.json(
          ["a", "b", "c"].map((value) => ({
            sha: value.repeat(40),
            commit: {
              message: "A commit",
              committer: { date: "2026-09-13T09:00:00Z" },
            },
          })),
        );
      if (url.endsWith("/commits/" + "c".repeat(40)))
        return Response.json({ files: [{ filename: "src/utility.ts" }] });
      if (url.includes("/releases?")) return Response.json([]);
      throw new Error(`Unexpected GitHub URL: ${url}`);
    };
    const collector = new GitHubRestCollector(
      { getToken: async () => "short-lived-token" },
      "https://api.github.test",
      request,
    );
    const events = await collector.listEvents("edonahue/example", {
      start: "2026-09-12T00:00:00Z",
      end: "2026-09-13T09:00:00.000Z",
    });
    expect(events).toHaveLength(2);
    expect(events).toContainEqual(
      expect.objectContaining({
        kind: "merged-pr",
        changedFileFamilies: ["application"],
      }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({
        kind: "commit",
        sourceRef: expect.objectContaining({ value: "c".repeat(40) }),
      }),
    );
    expect(
      requests.some((url) => url.endsWith("/commits/" + "b".repeat(40))),
    ).toBe(false);
    expect(requests.some((url) => url.includes("page=2"))).toBe(true);
  });
  it("fails closed on a GitHub error rather than returning partial activity", async () => {
    const collector = new GitHubRestCollector(
      { getToken: async () => "token" },
      "https://api.github.test",
      async () => new Response("rate limited", { status: 429 }),
    );
    await expect(
      collector.listEvents("edonahue/example", {
        start: "2026-09-12T00:00:00Z",
        end: "2026-09-14T00:00:00Z",
      }),
    ).rejects.toThrow("HTTP 429");
  });
});
