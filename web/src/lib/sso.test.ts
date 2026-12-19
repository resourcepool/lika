import { describe, expect, it } from "vitest"
import { authorizationUrl, codeChallenge, newAttempt, publicOrigin, publicUrl, randomToken, signInError } from "@/lib/sso"

const sso = { label: "Keycloak", authorizationEndpoint: "https://sso.test/realms/lika/protocol/openid-connect/auth", clientId: "lika", scope: "openid email", params: { prompt: "login" } }

describe("single sign-on", () => {
  it("derives the S256 challenge of RFC 7636", async () => {
    // Example of RFC 7636, appendix B
    expect(await codeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
  })

  it("builds the authorization request with PKCE and state", async () => {
    const url = new URL(await authorizationUrl(sso, { state: "s1", verifier: "v".repeat(43), redirectUri: "https://lika.test/auth/callback", next: "/links" }))
    expect(url.origin + url.pathname).toBe(sso.authorizationEndpoint)
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      response_type: "code",
      client_id: "lika",
      redirect_uri: "https://lika.test/auth/callback",
      scope: "openid email",
      state: "s1",
      code_challenge_method: "S256",
      prompt: "login",
    })
  })

  it("generates url-safe random tokens", () => {
    expect(randomToken()).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(randomToken()).not.toBe(randomToken())
  })

  it("carries the invitation or the setup token of a user joining with the provider", () => {
    const attempt = newAttempt("https://lika.test", "/links", { invitation: "inv", back: "/invite/inv" })
    expect(attempt).toMatchObject({ redirectUri: "https://lika.test/auth/callback", next: "/links", invitation: "inv", back: "/invite/inv" })
    expect(attempt.state).not.toBe(newAttempt("https://lika.test", "/links").state)
    expect(newAttempt("https://lika.test", "/links").setupToken).toBeUndefined()
  })

  it("explains the errors of single sign-on", () => {
    expect(signInError("invitation-email-mismatch")).toMatch(/another email/)
    expect(signInError("whatever")).toBe("Sign-in failed. Try again.")
    expect(signInError(undefined)).toBeUndefined()
  })

  it("uses the origin of the browser behind a reverse proxy", () => {
    expect(publicOrigin(new Headers({ "x-forwarded-host": "lika.example.com", "x-forwarded-proto": "https" }), "http://web:80/auth/sso")).toBe("https://lika.example.com")
    expect(publicOrigin(new Headers({ host: "localhost:3001" }), "http://localhost:3001/auth/sso")).toBe("http://localhost:3001")
  })

  it("redirects to the public host, not to the address the server listens on", () => {
    const behindProxy = new Headers({ host: "admin.example.com", "x-forwarded-proto": "https" })
    expect(publicUrl("/admin/domains", behindProxy, "http://0.0.0.0:80/auth/callback?code=c").toString()).toBe("https://admin.example.com/admin/domains")
    expect(publicUrl("/setup?error=x", new Headers(), "http://localhost:3000/auth/callback").toString()).toBe("http://localhost:3000/setup?error=x")
  })

  it("prefers the public URL of the configuration (LIKA_WEB_URL) to the request headers", () => {
    process.env.LIKA_WEB_URL = "https://admin.example.com/"
    try {
      expect(publicUrl("/admin/domains", new Headers({ host: "0.0.0.0:80" }), "http://0.0.0.0:80/auth/callback").toString()).toBe("https://admin.example.com/admin/domains")
      expect(publicOrigin(new Headers({ "x-forwarded-host": "other.test" }), "http://0.0.0.0:80/")).toBe("https://admin.example.com")
    } finally {
      delete process.env.LIKA_WEB_URL
    }
  })
})
