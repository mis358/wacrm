/**
 * Copies visitor answers collected by a Flow onto the CRM contact and
 * into Google Sheets.
 *
 * The Sheet is off unless both GOOGLE_SHEETS_WEBHOOK_URL (the Apps Script web app
 * `/exec` address) and GOOGLE_SHEETS_WEBHOOK_SECRET are set. A flow is
 * a lead form when it has a question saved as `company` or `enquiry`.
 * `name`, `company`, `city_state`, `contact_no`, `email` and
 * `visiting_card` fill their own columns. Every other answer becomes
 * a line under Enquiry Details, labelled from its variable name
 * (`export_country` -> "Export country: UAE").
 *
 * Sent after every answer, not only at the end, so a visitor who stops
 * half-way is still recorded. The script keeps one row per visitor per
 * flow. Never throws: the answers are already saved in the CRM.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { saveLeadDetails } from './crm-details'
import { saveLeadDeal } from './deals'

const TIMEOUT_MS = 10_000
const ATTEMPTS = 2

export interface LeadRow {
  key: string
  source: string
  name: string
  phone: string
  company: string
  lines: string[]
  city_state: string
  contact_no: string
  email: string
  visiting_card: string
  /** Opens the conversation in the CRM, where any photo is. */
  chat_url: string
  occurred_at: string
}

const text = (value: unknown): string =>
  typeof value === 'string' ? value.trim().slice(0, 2000) : ''

const UNLABELLED = new Set(['enquiry', 'more', 'photo'])
const OWN_COLUMN = new Set(['name', 'company', 'city_state', 'contact_no', 'email', 'visiting_card'])

/** Turns saved answers into the lines shown under Enquiry Details. */
export function leadLines(vars: Record<string, unknown>): string[] {
  const lines: string[] = []
  for (const [key, raw] of Object.entries(vars)) {
    const value = text(raw).replace(/\s*\n\s*/g, ' ')
    // A leading underscore marks the flow's own bookkeeping.
    if (!value || OWN_COLUMN.has(key) || key.startsWith('_')) continue
    if (key === 'choice') {
      // A menu number is not an enquiry, but a typed question is.
      if (!/^[1-9]$/.test(value)) lines.push(`Message: ${value}`)
    } else if (UNLABELLED.has(key)) {
      lines.push(value)
    } else {
      const label = key.replace(/_/g, ' ')
      lines.push(`${label[0].toUpperCase()}${label.slice(1)}: ${value}`)
    }
  }
  return lines
}

/** "My name is Asha" -> "Asha". */
export function cleanName(typed: string): string {
  return typed.replace(/^(?:my name is|i am|i'm|this is)\s+/i, '') || typed
}

function chatUrl(conversationId: unknown): string {
  const site = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '')
  return site && typeof conversationId === 'string' ? `${site}/inbox?c=${conversationId}` : ''
}

function appsScriptUrl(raw: string | undefined): string | null {
  if (!raw) return null
  try {
    const url = new URL(raw.trim())
    return url.protocol === 'https:' && url.hostname === 'script.google.com' ? url.href : null
  } catch {
    return null
  }
}

export async function sendLeadToSheet(lead: LeadRow): Promise<boolean> {
  const url = appsScriptUrl(process.env.GOOGLE_SHEETS_WEBHOOK_URL)
  const secret = process.env.GOOGLE_SHEETS_WEBHOOK_SECRET?.trim()
  if (!url || !secret) return false

  let reason = ''
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      // Apps Script answers through a redirect, so it must be followed.
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ secret, lead }),
        redirect: 'follow',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      const body = (await res.json()) as { ok?: boolean; error?: string }
      if (res.ok && body.ok === true) return true
      reason = body.error ?? `status ${res.status}`
    } catch (err) {
      reason = err instanceof Error ? err.message : String(err)
    }
  }
  console.error('[leads] Google Sheet update failed:', reason)
  return false
}

export async function recordFlowLead(
  db: SupabaseClient,
  accountId: string,
  flowRunId: string,
): Promise<void> {
  try {
    const { data: run } = await db
      .from('flow_runs')
      .select('user_id, flow_id, contact_id, conversation_id, vars, started_at')
      .eq('id', flowRunId)
      .eq('account_id', accountId)
      .maybeSingle()
    if (!run?.contact_id) return

    const vars = (run.vars ?? {}) as Record<string, unknown>
    const name = cleanName(text(vars.name))
    const company = text(vars.company)

    const { data: nodes } = await db
      .from('flow_nodes')
      .select('config')
      .eq('flow_id', run.flow_id)
      .eq('node_type', 'collect_input')
    const isLeadForm = (nodes ?? []).some(
      (n) => ['company', 'enquiry'].includes((n.config as { var_key?: string } | null)?.var_key ?? ''),
    )
    if (!isLeadForm) return

    const [{ data: contact }, { data: flow }] = await Promise.all([
      db
        .from('contacts')
        .select('name, phone')
        .eq('id', run.contact_id)
        .eq('account_id', accountId)
        .maybeSingle(),
      db.from('flows').select('name').eq('id', run.flow_id).maybeSingle(),
    ])
    if (!contact) return

    const given = (value: string) => (value === 'Not given' ? '' : value)
    const email = given(text(vars.email))
    const changes = {
      ...(name && { name }),
      ...(given(company) && { company }),
      ...(email && { email }),
    }
    if (Object.keys(changes).length > 0) {
      await db
        .from('contacts')
        .update({ ...changes, updated_at: new Date().toISOString() })
        .eq('id', run.contact_id)
        .eq('account_id', accountId)
    }

    // Feedback has fields of its own in the CRM.
    const enquiry = { ...vars, feedback: '', feedback_remarks: '' }
    await saveLeadDetails(db, accountId, run.contact_id, vars, leadLines(enquiry)).catch((err) => console.error('[leads] CRM details failed:', err instanceof Error ? err.message : err))

    await saveLeadDeal(db, {
      accountId,
      userId: run.user_id,
      flowName: text(flow?.name),
      contactId: run.contact_id,
      conversationId: run.conversation_id ?? null,
      name: name || text(contact.name) || text(contact.phone) || 'Visitor',
      vars,
      lines: leadLines(enquiry),
    }).catch((err) => console.error('[leads] deal failed:', err instanceof Error ? err.message : err))

    const digits = String(contact.phone ?? '').replace(/\D/g, '')
    const phone = digits ? `+${digits}` : ''
    const contactNo = text(vars.contact_no)
    await sendLeadToSheet({
      key: `${run.flow_id}:${run.contact_id}`,
      source: text(flow?.name),
      name: name || text(contact.name),
      phone,
      company,
      lines: leadLines(vars),
      city_state: text(vars.city_state),
      contact_no: /^same\b/i.test(contactNo) ? phone : contactNo,
      email: text(vars.email),
      visiting_card: text(vars.visiting_card),
      chat_url: chatUrl(run.conversation_id),
      occurred_at: String(run.started_at ?? new Date().toISOString()),
    })
  } catch (err) {
    console.error('[leads] recording failed:', err instanceof Error ? err.message : err)
  }
}
