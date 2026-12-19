import type { SsoConfig } from "@/lib/types"

/** Cookie holding the PKCE verifier and the state of a sign-in in progress */
export const SSO_COOKIE = "lika_sso"
export const SSO_COOKIE_MAX_AGE = 10 * 60
export const CALLBACK_PATH = "/auth/callback"

/**
 * A sign-in in progress. With [invitation] or [setupToken], the account joins Lika through it instead of a password;
 * failures send the user back to [back].
 */
export type SsoAttempt = {
  state: string
  verifier: string
  redirectUri: string
  next: string
  invitation?: string
  setupToken?: string
  name?: string
  back?: string
}

export function newAttempt(origin: string, next: string, joining: Pick<SsoAttempt, "invitation" | "setupToken" | "name" | "back"> = {}): SsoAttempt {
  return { state: randomToken(), verifier: randomToken(48), redirectUri: origin + CALLBACK_PATH, next, ...joining }
}

/** Lax: the provider sends the browser back with a top-level GET */
export function ssoCookieOptions(secure: boolean) {
  return { httpOnly: true, sameSite: "lax" as const, secure, path: "/auth", maxAge: SSO_COOKIE_MAX_AGE }
}

function base64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

export function randomToken(bytes = 32): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)))
}

/** S256 code challenge of a PKCE verifier (RFC 7636) */
export async function codeChallenge(verifier: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))))
}

export async function authorizationUrl(sso: SsoConfig, attempt: SsoAttempt): Promise<string> {
  const url = new URL(sso.authorizationEndpoint)
  const params: Record<string, string> = {
    ...sso.params,
    response_type: "code",
    client_id: sso.clientId,
    redirect_uri: attempt.redirectUri,
    scope: sso.scope,
    state: attempt.state,
    code_challenge: await codeChallenge(attempt.verifier),
    code_challenge_method: "S256",
  }
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value)
  }
  return url.toString()
}

/** Public URL of the web interface (LIKA_WEB_URL), when set: wins over what the request headers say */
export function configuredWebUrl(): string | undefined {
  const url = process.env.LIKA_WEB_URL?.trim()
  return url ? new URL(url).origin : undefined
}

/** Origin of this server as the browser sees it, possibly behind a reverse proxy */
export function publicOrigin(headers: Headers, requestUrl: string): string {
  const configured = configuredWebUrl()
  if (configured) return configured
  const url = new URL(requestUrl)
  const host = headers.get("x-forwarded-host")?.split(",")[0]?.trim() ?? headers.get("host") ?? url.host
  const proto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? url.protocol.replace(":", "")
  return `${proto}://${host}`
}

/**
 * Absolute URL of a path of this server, for redirects. Never from the request URL alone: behind a reverse proxy,
 * it is the address the server listens on (e.g. http://0.0.0.0:80).
 */
export function publicUrl(path: string, headers: Headers, requestUrl: string): URL {
  return new URL(path, publicOrigin(headers, requestUrl))
}

const ERRORS: Record<string, string> = {
  "not-invited": "This account has no access to Lika. Ask an admin for an invitation.",
  "user-disabled": "Your access to Lika was disabled. Ask an admin.",
  "sso-cancelled": "Sign-in was cancelled.",
  "sso-expired": "Sign-in took too long. Try again.",
  "sso-unavailable": "Single sign-on is not configured.",
  "api-unreachable": "The Lika API is unreachable.",
  "invitation-email-mismatch": "This invitation is for another email. Sign in with the account of the invited email.",
  "email-not-verified": "The identity provider has not verified the email of this account.",
  "invalid-setup-token": "Invalid setup token: copy it from the API logs.",
  "setup-done": "Lika already has an admin. Sign in instead.",
  "invalid-link": "This invitation link was already used, replaced by a newer one, or has expired.",
}

/** Message of an error code the callback of single sign-on redirects with (`?error=`) */
export function signInError(code: string | string[] | undefined): string | undefined {
  return typeof code === "string" ? (ERRORS[code] ?? "Sign-in failed. Try again.") : undefined
}
