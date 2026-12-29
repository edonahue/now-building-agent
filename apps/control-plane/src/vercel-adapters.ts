import { get, put } from "@vercel/blob";
import { getToken } from "@vercel/connect";
import {
  isEnabledRepository,
  repositoryPolicies,
} from "../../../src/policy/repositories.js";
import type { GitHubTokenProvider } from "./contracts.js";
import type { PrivateBlobClient } from "./health.js";

const connector = "github/now-building-readonly";
const repositories = repositoryPolicies
  .map(({ repository }) => repository)
  .filter((repository) => isEnabledRepository(repository));

/** Requests an ephemeral, per-run GitHub token with no write permissions. */
export class VercelConnectGitHubTokenProvider implements GitHubTokenProvider {
  private token?: Promise<string>;

  constructor(private readonly requestToken: typeof getToken = getToken) {}

  getToken(): Promise<string> {
    return (this.token ??= this.requestToken(connector, {
      subject: { type: "app" },
      authorizationDetails: [
        {
          type: "github_app_installation",
          repositories,
          permissions: ["contents:read", "pull_requests:read"],
        },
      ],
    }));
  }
}

/** Uses Vercel-managed OIDC supplied by the runtime; no token is read here. */
export class VercelPrivateBlobClient implements PrivateBlobClient {
  async put(pathname: string, body: string): Promise<void> {
    await put(pathname, body, {
      access: "private",
      allowOverwrite: true,
      contentType: "application/json",
      cacheControlMaxAge: 60,
    });
  }
  async get(pathname: string): Promise<string | undefined> {
    const result = await get(pathname, { access: "private", useCache: false });
    if (!result || result.statusCode !== 200) return undefined;
    return new Response(result.stream).text();
  }
}
