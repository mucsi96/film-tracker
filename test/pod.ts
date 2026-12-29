// Node only: where the test pod is, and control over its own containers for outage scenarios.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv, promisify } from "node:util";

const run = promisify(execFile);

/** The addresses scripts/pod_up.sh wrote for the pod it started. */
function readPodEnv(): Record<string, string | undefined> {
  try {
    return parseEnv(readFileSync(new URL("./.pod.env", import.meta.url), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error("Start the test pod with scripts/pod_up.sh");
    }
    throw error;
  }
}

function required(env: Record<string, string | undefined>, key: string): string {
  const value = env[key];
  if (!value) throw new Error(`test/.pod.env has no ${key}; start the test pod with scripts/pod_up.sh`);
  return value;
}

const env = readPodEnv();

export const pod = {
  name: required(env, "POD_NAME"),
  /** Traefik, the app's only entry point; the API is under `/api`. */
  baseUrl: required(env, "BASE_URL"),
  dbPort: Number(required(env, "DB_PORT")),
  oidcUrl: required(env, "OIDC_URL"),
  rtlUrl: required(env, "RTL_URL"),
  tmdbUrl: required(env, "TMDB_URL"),
  learnLanguageUrl: required(env, "LEARN_LANGUAGE_URL"),
  openaiUrl: required(env, "OPENAI_URL"),
};

/** `podman kube play` names each container `<pod>-<container>`. */
const containerName = (container: string) => `${pod.name}-${container}`;

/**
 * Freezes a container while `action` runs, so it accepts connections but never
 * answers, then resumes it even when `action` fails.
 */
export async function whilePaused<T>(container: string, action: () => Promise<T>): Promise<T> {
  await run("podman", ["pause", containerName(container)]);
  try {
    return await action();
  } finally {
    await run("podman", ["unpause", containerName(container)]);
  }
}
