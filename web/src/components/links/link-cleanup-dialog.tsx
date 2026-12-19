"use client"

import { useEffect, useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { format } from "date-fns"
import { Info, Loader2, SearchCheck, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/client"
import { checkOneByOne } from "@/lib/link-check"
import { cn } from "@/lib/utils"
import type { Domain, Link, LinkBatchResult, LinkCheck, UnusedLinks } from "@/lib/types"
import { useSession } from "@/components/app/session-context"
import { ConfirmDialog } from "@/components/app/confirm-dialog"
import { EmptyState } from "@/components/app/empty-state"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"

type Props = {
  onOpenChange: (open: boolean) => void
  domains: Domain[]
  /** Only the links of this domain, or of every domain when undefined */
  domainId?: string
}

const plural = (n: number) => `${n} link${n > 1 ? "s" : ""}`
const YEAR = 365 * 24 * 3600 * 1000

/**
 * Finds the links nobody visited for a year, to delete those no longer needed.
 */
export function LinkCleanupDialog({ onOpenChange, domains, domainId }: Props) {
  const session = useSession()
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  // On: only links nobody visited for a year. Off: every link, to choose by hand
  const [unusedOnly, setUnusedOnly] = useState(true)
  const [confirming, setConfirming] = useState(false)
  // Dead link search: results by link id, and progress while it runs
  const [checks, setChecks] = useState<Record<string, LinkCheck>>({})
  const [progress, setProgress] = useState<{ done: number; total: number; dead: number } | null>(null)
  const running = useRef<AbortController | null>(null)
  const checking = progress !== null
  // Closing the dialog stops the checks
  useEffect(() => () => running.current?.abort(), [])
  const unused = useQuery({
    queryKey: ["links", "unused", domainId ?? "all", unusedOnly],
    queryFn: () => api<UnusedLinks>("/api/links/unused", { query: { domainId, unusedOnly } }),
  })
  const links = unused.data?.links ?? []
  const editable = (link: Link) => {
    const domain = domains.find((d) => d.host === link.host)
    return !!domain && session.can(domain.id, "editor")
  }
  const deletable = links.filter(editable)
  const chosen = deletable.filter((l) => selected.has(l.id))
  const scope = domainId ? (domains.find((d) => d.id === domainId)?.host ?? "this domain") : "your domains"
  // Visits are counted since Lika 0.17: until a year has passed, "unused" only covers that time
  const partial = unusedOnly && unused.data && unused.data.since === unused.data.trackedSince
  const kind = unusedOnly ? "unused links" : "links"

  function filterOnVisits(on: boolean) {
    setUnusedOnly(on)
    setSelected(new Set())
    setChecks({})
  }

  const remove = useMutation({
    mutationFn: () => api<LinkBatchResult>("/api/links/batch", { method: "POST", body: { action: "delete", ids: chosen.map((l) => l.id) } }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["links"] })
      queryClient.invalidateQueries({ queryKey: ["link-metadata"] })
      setConfirming(false)
      setSelected(new Set())
      toast.success(`${plural(result.count)} deleted`)
    },
    onError: (error) => toast.error(error.message),
  })

  async function findDeadLinks() {
    const controller = new AbortController()
    running.current = controller
    const ids = links.map((l) => l.id)
    let dead = 0
    setChecks({})
    setProgress({ done: 0, total: ids.length, dead: 0 })
    const results = await checkOneByOne(ids, (id, signal) => api<LinkCheck>(`/api/links/${encodeURIComponent(id)}/check`, { signal }), {
      signal: controller.signal,
      onResult: (result, done) => {
        setChecks((current) => ({ ...current, [result.id]: result }))
        if (result.health === "dead") {
          dead++
          const link = links.find((l) => l.id === result.id)
          if (link && editable(link)) toggle([link.id], true)
        }
        setProgress({ done, total: ids.length, dead })
      },
    })
    running.current = null
    setProgress(null)
    const found = `${plural(dead)} dead${dead ? ", selected" : ""}`
    if (controller.signal.aborted) {
      toast.info(`Check cancelled after ${plural(results.length)}: ${found}`)
    } else {
      toast.success(`${plural(results.length)} checked: ${found}`)
    }
  }

  function toggle(ids: string[], on: boolean) {
    setSelected((current) => {
      const next = new Set(current)
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)))
      return next
    })
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => !checking && onOpenChange(open)}>
        <DialogContent
          className="flex max-h-[90vh] flex-col sm:max-w-3xl"
          showCloseButton={!checking}
          onEscapeKeyDown={(e) => checking && e.preventDefault()}
          onInteractOutside={(e) => checking && e.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>{unusedOnly ? "Clean up unused links" : "Clean up links"}</DialogTitle>
            <DialogDescription>
              {unusedOnly ? `Links of ${scope} created over a year ago which nobody visited for a year.` : `Every link of ${scope}, oldest first.`} Select the ones to delete.
            </DialogDescription>
            <div className="flex items-center gap-2 pt-1">
              <Switch id="cleanup-unused-only" checked={unusedOnly} disabled={checking} onCheckedChange={filterOnVisits} />
              <Label htmlFor="cleanup-unused-only" className="text-sm font-normal">
                Only links without visits for a year
              </Label>
            </div>
          </DialogHeader>

          {partial && unused.data && (
            <Alert>
              <Info />
              <AlertDescription className="text-xs">
                Lika counts visits since {format(new Date(unused.data.trackedSince), "PP")} only: these links had no visit since then. A full year of history will be
                available on {format(new Date(new Date(unused.data.trackedSince).getTime() + YEAR), "PP")}.
              </AlertDescription>
            </Alert>
          )}

          {links.length > 0 && (
            <div className="flex items-center gap-3">
              {checking ? (
                <>
                  <div className="min-w-0 flex-1 space-y-1.5" role="status" aria-live="polite">
                    <p className="text-xs text-muted-foreground">
                      <Loader2 className="mr-1.5 inline size-3 animate-spin" />
                      Checking {Math.min(progress.done + 1, progress.total)} of {progress.total}… {plural(progress.dead)} dead so far
                    </p>
                    <div
                      className="h-1.5 overflow-hidden rounded-full bg-muted"
                      role="progressbar"
                      aria-label="Dead link check"
                      aria-valuemin={0}
                      aria-valuemax={progress.total}
                      aria-valuenow={progress.done}
                    >
                      <div className="h-full bg-brand transition-[width]" style={{ width: `${(100 * progress.done) / Math.max(progress.total, 1)}%` }} />
                    </div>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => running.current?.abort()}>
                    Cancel
                  </Button>
                </>
              ) : (
                <>
                  <p className="flex-1 text-xs text-muted-foreground">Lika can call each destination, one at a time, and select those which no longer work.</p>
                  <Button variant="outline" size="sm" onClick={findDeadLinks}>
                    <SearchCheck />
                    Find dead links
                  </Button>
                </>
              )}
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto rounded-md border">
            {unused.isPending && (
              <div className="space-y-2 p-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-8 w-full" />
                ))}
              </div>
            )}
            {unused.isError && <EmptyState title={`Could not look for ${kind}`} description={unused.error.message} />}
            {unused.isSuccess && links.length === 0 && (
              <EmptyState title="Nothing to clean up" description={unusedOnly ? "Every link over a year old was visited during the last year." : "There is no link yet."} />
            )}
            {links.length > 0 && (
              <table className="w-full text-sm" aria-label={unusedOnly ? "Unused links" : "Links"}>
                <thead className="sticky top-0 bg-muted text-left font-mono text-[11px] tracking-wider text-muted-foreground uppercase">
                  <tr>
                    <th className="w-10 p-2 pl-3">
                      <Checkbox
                        aria-label={`Select every ${unusedOnly ? "unused " : ""}link`}
                        disabled={deletable.length === 0 || checking}
                        checked={chosen.length > 0 && chosen.length === deletable.length ? true : chosen.length > 0 ? "indeterminate" : false}
                        onCheckedChange={() => toggle(deletable.map((l) => l.id), chosen.length < deletable.length)}
                      />
                    </th>
                    <th className="p-2 font-normal">Short link</th>
                    <th className="p-2 font-normal">Destination</th>
                    <th className="p-2 pr-3 font-normal whitespace-nowrap">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {links.map((link) => (
                    <tr key={link.id} data-state={selected.has(link.id) ? "selected" : undefined} className="data-[state=selected]:bg-muted/50">
                      <td className="p-2 pl-3">
                        <Checkbox
                          aria-label={`Select /${link.slug}`}
                          disabled={!editable(link) || checking}
                          title={editable(link) ? undefined : "You cannot edit the links of this domain"}
                          checked={selected.has(link.id)}
                          onCheckedChange={(on) => toggle([link.id], on === true)}
                        />
                      </td>
                      <td className="max-w-48 p-2">
                        <div className="truncate font-mono text-sm font-medium">/{link.slug}</div>
                        <div className="truncate font-mono text-xs text-muted-foreground">{link.host}</div>
                      </td>
                      <td className="max-w-64 p-2">
                        <a href={link.targetUrl} target="_blank" rel="noreferrer" className="block truncate font-mono text-xs text-muted-foreground hover:text-foreground">
                          {link.targetUrl}
                        </a>
                        {checks[link.id] && <CheckResult check={checks[link.id]} />}
                      </td>
                      <td className="p-2 pr-3 font-mono text-xs whitespace-nowrap text-muted-foreground">{format(new Date(link.createdDateTime), "PP")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <DialogFooter className="items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              {unused.data && unused.data.total > links.length
                ? `The ${links.length} oldest of ${unused.data.total} ${kind}: delete some to see the next ones.`
                : unused.data && links.length > 0
                  ? unusedOnly
                    ? `${plural(unused.data.total)} unused`
                    : plural(unused.data.total)
                  : ""}
            </p>
            <div className="flex gap-2">
              <Button variant="ghost" disabled={checking} onClick={() => onOpenChange(false)}>
                Done
              </Button>
              <Button variant="destructive" disabled={chosen.length === 0 || checking} onClick={() => setConfirming(true)}>
                <Trash2 />
                {chosen.length ? `Delete ${plural(chosen.length)}` : "Delete"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete ${plural(chosen.length)}?`}
        description="Their short URLs stop working immediately. This cannot be undone."
        confirmLabel="Delete"
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </>
  )
}

const HEALTH = {
  alive: { label: "Works", className: "text-emerald-600 dark:text-emerald-400" },
  dead: { label: "Dead", className: "text-destructive" },
  unknown: { label: "Unsure", className: "text-amber-600 dark:text-amber-400" },
}

/** What the dead link search found for a link */
function CheckResult({ check }: { check: LinkCheck }) {
  const health = HEALTH[check.health]
  return (
    <div className={cn("truncate text-xs", health.className)} title={check.reason} data-health={check.health}>
      <span className="font-medium">{health.label}</span>
      {check.health !== "alive" && <span className="text-muted-foreground"> · {check.reason}</span>}
    </div>
  )
}
