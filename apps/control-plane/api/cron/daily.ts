import { authorized, runtimeConfig } from "../../src/config.js";
import { GitHubRestCollector } from "../../src/github-rest.js";
import {
  HealthchecksReporter,
  InMemoryHealthStore,
  VercelBlobHealthStore,
} from "../../src/health.js";
import { runDaily } from "../../src/run.js";
import {
  VercelConnectGitHubTokenProvider,
  VercelPrivateBlobClient,
} from "../../src/vercel-adapters.js";

const noPing = async () => {};

async function handleRequest(request: Request): Promise<Response> {
  const config = runtimeConfig();
  if (!authorized(request, config.cronSecret))
    return new Response("Unauthorized", { status: 401 });
  const preview = process.env.VERCEL_ENV === "preview";
  if (preview && request.method !== "POST")
    return new Response("Use POST for a preview trial", {
      status: 405,
      headers: { allow: "POST" },
    });
  const pingUrl = process.env.HEALTHCHECKS_PING_URL;
  const healthchecks = preview
    ? { start: noPing, success: noPing, fail: noPing }
    : pingUrl
      ? new HealthchecksReporter(pingUrl)
      : null;
  if (!healthchecks)
    return new Response("Healthchecks is not configured", { status: 503 });
  const result = await runDaily({
    collector: new GitHubRestCollector(
      new VercelConnectGitHubTokenProvider(),
      config.githubApiBaseUrl,
    ),
    healthStore: preview
      ? new InMemoryHealthStore()
      : new VercelBlobHealthStore(new VercelPrivateBlobClient()),
    healthchecks,
    windowHours: config.windowHours,
  });
  return Response.json(
    {
      runId: result.state.runId,
      status: result.state.status,
      ...(preview
        ? {
            eventCount: result.state.eventCount,
            candidateCount: result.state.candidateCount,
            repositoryResults: result.state.repositoryResults,
          }
        : {}),
    },
    { headers: { "cache-control": "no-store" } },
  );
}

export default { fetch: handleRequest };
