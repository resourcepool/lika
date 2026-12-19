"use client"

import { useActionState } from "react"
import { Loader2, LogIn } from "lucide-react"
import type { FormState } from "@/app/actions"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type Field = {
  name: string
  label: string
  type?: "text" | "email" | "password"
  autoComplete?: string
  defaultValue?: string
  readOnly?: boolean
  required?: boolean
  hint?: string
}

async function noAlternative(state: FormState): Promise<FormState> {
  return state
}

/**
 * Form posting to a server action, for the pages shown before signing in and the profile.
 */
export function AuthForm({
  action,
  fields,
  submitLabel,
  hidden,
  notice,
  success,
  alternative,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>
  fields: Field[]
  submitLabel: string
  hidden?: Record<string, string>
  /** Shown above the form, e.g. why the user was sent here */
  notice?: string
  /** Replaces the form once the action is done */
  success?: React.ReactNode
  /** Second way to submit, below the first, e.g. with single sign-on: the fields are not checked by the browser */
  alternative?: { label: string; action: (state: FormState, formData: FormData) => Promise<FormState> }
}) {
  const [submitted, formAction, submitting] = useActionState<FormState, FormData>(action, {})
  const [other, otherAction, otherPending] = useActionState<FormState, FormData>(alternative?.action ?? noAlternative, {})
  const pending = submitting || otherPending
  const state = other.error ? other : submitted
  if (state.done && success) {
    return <>{success}</>
  }
  return (
    <form action={formAction} className="space-y-4">
      {notice && !state.error && (
        <Alert>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}
      {Object.entries(hidden ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {fields.map((f, i) => (
        <div key={f.name} className="space-y-1.5">
          <Label htmlFor={f.name}>{f.label}</Label>
          <Input
            id={f.name}
            name={f.name}
            type={f.type ?? "text"}
            autoComplete={f.autoComplete}
            defaultValue={f.defaultValue}
            readOnly={f.readOnly}
            required={f.required ?? true}
            autoFocus={i === fields.findIndex((x) => !x.readOnly)}
            className={f.type === "password" ? "font-mono" : undefined}
          />
          {f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
        </div>
      ))}
      {state.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        {submitLabel}
      </Button>
      {alternative && (
        <>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>
          <Button type="submit" variant="outline" className="w-full" formAction={otherAction} formNoValidate disabled={pending}>
            {otherPending ? <Loader2 className="animate-spin" /> : <LogIn />}
            {alternative.label}
          </Button>
        </>
      )}
    </form>
  )
}
