// Identity: a real access token from the mock OIDC provider in the test pod,
// signed with its key and carrying the roles set in test-pod.yaml.
import type { BrowserContext } from "@playwright/test";
import { pod } from "./pod.ts";

const issuer = `${pod.oidcUrl}/default`;
const clientId = "film-tracker-e2e";
const redirectUri = `${pod.baseUrl}/test`;

/** Runs the authorization code flow, which the mock approves without a login. */
export async function getAccessToken(): Promise<string> {
  const authorize = new URL(`${issuer}/authorize`);
  authorize.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
  }).toString();
  const authorization = await fetch(authorize, { redirect: "manual" });
  const location = authorization.headers.get("location");
  const code = location && new URL(location).searchParams.get("code");
  if (!code) {
    throw new Error(`Mock OIDC authorize answered ${authorization.status} without a code`);
  }

  const tokens = await fetch(`${issuer}/token`, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      redirect_uri: redirectUri,
      code,
    }),
  });
  if (!tokens.ok) {
    throw new Error(`Mock OIDC token request failed: ${tokens.status}`);
  }
  const { access_token } = (await tokens.json()) as { access_token: string };
  return access_token;
}

const apiRoutes = "**/api/**";
const userInfoRoute = "**/oauth2/userinfo";

/**
 * Stands in for the gateway: adds a real token to every API request and
 * answers the profile. Like the gateway, it leaves the extension's capture
 * route alone, which carries the extension key instead.
 */
export async function signIn(context: BrowserContext): Promise<void> {
  const token = await getAccessToken();
  await context.route(apiRoutes, (route) => {
    const request = route.request();
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/extension/films") {
      return route.continue();
    }
    return route.continue({
      headers: { ...request.headers(), authorization: `Bearer ${token}` },
    });
  });
  await context.route(userInfoRoute, (route) =>
    route.fulfill({
      json: { email: "test-user@example.com", additionalClaims: { name: "Test User" } },
    }),
  );
}

/** Removes the gateway stand-in, so the app is seen signed out. */
export async function signOut(context: BrowserContext): Promise<void> {
  await context.unroute(apiRoutes);
  await context.unroute(userInfoRoute);
}
