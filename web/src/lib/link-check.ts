import type { LinkCheck } from "@/lib/types"

/**
 * Checks links one at a time, in order, so that the API calls a single destination at once.
 * A failed check is reported as unknown; stops at once when [signal] is aborted.
 * @return the checks done, possibly fewer than the links when cancelled
 */
export async function checkOneByOne(
  ids: string[],
  check: (id: string, signal: AbortSignal) => Promise<LinkCheck>,
  { signal, onResult }: { signal: AbortSignal; onResult: (result: LinkCheck, done: number) => void },
): Promise<LinkCheck[]> {
  const results: LinkCheck[] = []
  for (const id of ids) {
    if (signal.aborted) break
    let result: LinkCheck
    try {
      result = await check(id, signal)
    } catch (error) {
      if (signal.aborted) break
      result = { id, targetUrl: "", health: "unknown", status: null, reason: error instanceof Error ? `Check failed: ${error.message}` : "Check failed" }
    }
    results.push(result)
    onResult(result, results.length)
  }
  return results
}
