import { NextResponse, type NextRequest } from "next/server"
import { authConfig } from "@/lib/auth"
import { encryptPayload } from "@/lib/session"
import { isSecureRequest } from "@/lib/session-cookie"
import { SSO_COOKIE, authorizationUrl, newAttempt, publicOrigin, publicUrl, ssoCookieOptions } from "@/lib/sso"

/** Same-site path only, to avoid open redirects */
function safeNext(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/links"
}

/**
 * Starts single sign-on: remembers a PKCE verifier and a state in an encrypted cookie,
 * then sends the browser to the identity provider.
 */
export async function GET(request: NextRequest) {
  const config = await authConfig()
  if (!config?.sso) {
    return NextResponse.redirect(publicUrl("/signin?error=sso-unavailable", request.headers, request.url))
  }
  const attempt = newAttempt(publicOrigin(request.headers, request.url), safeNext(request.nextUrl.searchParams.get("next")))
  const response = NextResponse.redirect(await authorizationUrl(config.sso, attempt))
  response.cookies.set(SSO_COOKIE, await encryptPayload(attempt), ssoCookieOptions(isSecureRequest(request.headers, request.nextUrl.protocol)))
  return response
}
