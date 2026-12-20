// Identity: a real access token from the mock OIDC provider in the test pod,
// signed with its key and carrying the roles set in test-pod.yaml.
import type { BrowserContext } from "@playwright/test";
import { request } from "node:http";
import { pod } from "./pod.ts";

const issuerPath = "/default";
const clientId = "film-tracker-e2e";
const redirectUri = `${pod.baseUrl}/test`;

/**
 * The mock takes a token's issuer from the request's Host, and the server
 * accepts only http://localhost:8153/default, the mock's address inside the
 * pod. Podman publishes it on another host port, so every request carries the
 * in-pod Host. That needs node:http: fetch drops a custom Host header.
 */
const oidcHost = "localhost:8153";

type OidcResponse = { status: number; location?: string; body: string };

function callOidc(path: string, form?: URLSearchParams): Promise<OidcResponse> {
  const body = form?.toString();
  return new Promise((resolve, reject) => {
    const req = request(
      new URL(`${issuerPath}${path}`, pod.oidcUrl),
      {
        method: form ? "POST" : "GET",
        headers: {
          host: oidcHost,
          ...(body && { "content-type": "application/x-www-form-urlencoded" }),
        },
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => (text += chunk));
        res.on("end", () =>
          resolve({ status: res.statusCode ?? 0, location: res.headers.location, body: text }),
        );
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

/** Runs the authorization code flow, which the mock approves without a login. */
export async function getAccessToken(): Promise<string> {
  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
  });
  const authorization = await callOidc(`/authorize?${query}`);
  const code = authorization.location && new URL(authorization.location).searchParams.get("code");
  if (!code) {
    throw new Error(`Mock OIDC authorize answered ${authorization.status} without a code`);
  }

  const tokens = await callOidc(
    "/token",
    new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      redirect_uri: redirectUri,
      code,
    }),
  );
  if (tokens.status !== 200) {
    throw new Error(`Mock OIDC token request failed: ${tokens.status}`);
  }
  const { access_token } = JSON.parse(tokens.body) as { access_token: string };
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
