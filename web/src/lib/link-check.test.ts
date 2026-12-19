import { describe, expect, it } from "vitest"
import { checkOneByOne } from "@/lib/link-check"
import type { LinkCheck } from "@/lib/types"

const result = (id: string, health: LinkCheck["health"]): LinkCheck => ({ id, targetUrl: `https://example.com/${id}`, health, status: null, reason: health })

describe("checking links one by one", () => {
  it("checks every link in order, never two at once", async () => {
    let running = 0
    let most = 0
    const seen: string[] = []
    const results = await checkOneByOne(
      ["a", "b", "c"],
      async (id) => {
        running++
        most = Math.max(most, running)
        await new Promise((resolve) => setTimeout(resolve, 5))
        running--
        return result(id, id === "b" ? "dead" : "alive")
      },
      { signal: new AbortController().signal, onResult: (r, done) => seen.push(`${done}:${r.id}:${r.health}`) },
    )
    expect(most).toBe(1)
    expect(seen).toEqual(["1:a:alive", "2:b:dead", "3:c:alive"])
    expect(results.map((r) => r.health)).toEqual(["alive", "dead", "alive"])
  })

  it("reports a failed check as unknown and goes on", async () => {
    const results = await checkOneByOne(
      ["a", "b"],
      async (id) => {
        if (id === "a") throw new Error("API unreachable")
        return result(id, "dead")
      },
      { signal: new AbortController().signal, onResult: () => undefined },
    )
    expect(results[0]).toMatchObject({ id: "a", health: "unknown", reason: "Check failed: API unreachable" })
    expect(results[1].health).toBe("dead")
  })

  it("stops when cancelled", async () => {
    const controller = new AbortController()
    const checked: string[] = []
    const results = await checkOneByOne(
      ["a", "b", "c"],
      async (id, signal) => {
        checked.push(id)
        if (id === "b") {
          controller.abort()
          throw new DOMException("aborted", "AbortError")
        }
        expect(signal.aborted).toBe(false)
        return result(id, "alive")
      },
      { signal: controller.signal, onResult: () => undefined },
    )
    expect(checked).toEqual(["a", "b"])
    expect(results.map((r) => r.id)).toEqual(["a"])
  })
})
