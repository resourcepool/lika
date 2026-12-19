import { apiUrl, sessionSecret } from "@/lib/env"

export function checkConfiguration() {
  try {
    sessionSecret()
    console.log(`Lika API: ${apiUrl()}`)
    const webUrl = process.env.LIKA_WEB_URL?.trim()
    if (webUrl) {
      if (!/^https?:\/\/[^/]/.test(webUrl) || !URL.canParse(webUrl)) {
        throw new Error(`LIKA_WEB_URL must be the public URL of the web interface, e.g. https://lika.example.com: '${webUrl}'`)
      }
      console.log(`Public URL: ${new URL(webUrl).origin}`)
    }
  } catch (error) {
    // Next.js would log this and keep serving errors: stop instead
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
  if (!process.env.LIKA_API_URL) {
    console.warn("API_BASE_URL is deprecated, use LIKA_API_URL")
  }
}
