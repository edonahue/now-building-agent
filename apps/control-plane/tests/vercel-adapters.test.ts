import { describe, expect, it, vi } from "vitest";
import { VercelConnectGitHubTokenProvider } from "../src/vercel-adapters.js";
import {
  isEnabledRepository,
  repositoryPolicies,
} from "../../../src/policy/repositories.js";

describe("Vercel Connect observer credentials", () => {
  it("shares one in-flight token request across a reconciliation, scoped to the registry", async () => {
    const requestToken = vi.fn(async () => "test-read-token");
    const provider = new VercelConnectGitHubTokenProvider(requestToken);
    const tokens = await Promise.all(
      Array.from({ length: 4 }, () => provider.getToken()),
    );
    expect(tokens).toEqual(Array(4).fill("test-read-token"));
    expect(requestToken).toHaveBeenCalledTimes(1);
    expect(requestToken).toHaveBeenCalledWith("github/now-building-readonly", {
      subject: { type: "app" },
      authorizationDetails: [
        {
          type: "github_app_installation",
          repositories: repositoryPolicies
            .map((p) => p.repository)
            .filter((r) => isEnabledRepository(r)),
          permissions: ["contents:read", "pull_requests:read"],
        },
      ],
    });
    await new VercelConnectGitHubTokenProvider(requestToken).getToken();
    expect(requestToken).toHaveBeenCalledTimes(2);
  });
});
