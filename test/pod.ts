// Node only: control over the test pod's own containers, for outage scenarios.
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/** `podman kube play` names each container `<pod>-<container>`. */
const containerName = (container: string) => `film-tracker-test-${container}`;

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
