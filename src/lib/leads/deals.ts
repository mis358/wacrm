/**
 * Puts each visitor of a lead-form flow on a pipeline board and gives
 * them a salesperson.
 *
 * A pipeline is used when it has the same name as the flow. Visitors are
 * shared among the account's members with the `agent` role: the one with
 * the fewest deals on that board is next. An owner chosen by hand is kept.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { mergeLines } from './crm-details'

/** Answer -> word used in the deal title. */
const ENQUIRY_TYPES: [string, string][] = [
  ['product_enquiry', 'Product'],
  ['dealer_area', 'Dealer'],
  ['bulk_quantity', 'Bulk'],
  ['export_country', 'Export'],
  ['sales_team_request', 'Sales'],
]
const TYPE_WORDS = ENQUIRY_TYPES.map(([, word]) => word)

/** "Asha" -> "Asha - Bulk, Export". A title edited by hand is left alone. */
export function dealTitle(name: string, vars: Record<string, unknown>, current = ''): string {
  const split = current.lastIndexOf(' - ')
  const tail = split < 0 ? [] : current.slice(split + 3).split(', ')
  const ours = tail.length > 0 && tail.every((w) => TYPE_WORDS.includes(w))
  if (current && !ours && current !== name) return current
  const types = TYPE_WORDS.filter(
    (word, i) => (ours && tail.includes(word)) || Boolean(vars[ENQUIRY_TYPES[i][0]]),
  )
  const who = ours ? current.slice(0, split) : name
  return types.length > 0 ? `${who} - ${types.join(', ')}` : who
}

/** The member with the fewest deals; the earliest in the list on a tie. */
export function nextOwner<T extends { id: string }>(members: T[], owners: (string | null)[]): T | null {
  const load = new Map(members.map((m) => [m.id, 0]))
  for (const id of owners) if (id && load.has(id)) load.set(id, load.get(id)! + 1)
  let best: T | null = null
  for (const m of members) if (!best || load.get(m.id)! < load.get(best.id)!) best = m
  return best
}

export interface DealLead {
  accountId: string
  userId: string
  flowName: string
  contactId: string
  conversationId: string | null
  name: string
  vars: Record<string, unknown>
  lines: string[]
}

export async function saveLeadDeal(db: SupabaseClient, lead: DealLead): Promise<void> {
  const check = <T>(r: { data: T; error: { message: string } | null }): T => {
    if (r.error) throw new Error(r.error.message)
    return r.data
  }
  const pipelines = check(
    await db
      .from('pipelines')
      .select('id')
      .eq('account_id', lead.accountId)
      .eq('name', lead.flowName)
      .order('created_at')
      .limit(1),
  )
  const pipelineId = pipelines?.[0]?.id as string | undefined
  if (!pipelineId) return

  const findDeals = async () =>
    check(
      await db
        .from('deals')
        .select('id, title, notes, status, assigned_to')
        .eq('pipeline_id', pipelineId)
        .eq('contact_id', lead.contactId)
        .order('created_at')
        .order('id'),
    ) ?? []

  let deal = (await findDeals())[0]
  // A closed deal is the team's record. The bot does not reopen or edit it.
  if (deal && deal.status !== 'open') return

  let owner: { id: string; user_id: string } | null = null
  if (!deal?.assigned_to) {
    const members = check(
      await db
        .from('profiles')
        .select('id, user_id')
        .eq('account_id', lead.accountId)
        .eq('account_role', 'agent')
        .order('created_at'),
    ) as { id: string; user_id: string }[]
    if (members.length > 0) {
      const held = check(
        await db.from('deals').select('assigned_to').eq('pipeline_id', pipelineId).not('assigned_to', 'is', null),
      )
      owner = nextOwner(members, (held ?? []).map((d) => d.assigned_to as string))
    }
  }

  const title = dealTitle(lead.name, lead.vars, deal?.title)
  if (!deal) {
    const stages = check(
      await db.from('pipeline_stages').select('id').eq('pipeline_id', pipelineId).order('position').limit(1),
    )
    if (!stages?.[0]) return
    const { data: account } = await db
      .from('accounts')
      .select('default_currency')
      .eq('id', lead.accountId)
      .maybeSingle()
    const created = check(
      await db
        .from('deals')
        .insert({
          account_id: lead.accountId,
          user_id: lead.userId,
          pipeline_id: pipelineId,
          stage_id: stages[0].id,
          contact_id: lead.contactId,
          conversation_id: lead.conversationId,
          title,
          notes: lead.lines.join('\n') || null,
          currency: account?.default_currency ?? 'USD',
          status: 'open',
          assigned_to: owner?.id ?? null,
        })
        .select('id')
        .single(),
    )
    // Two quick messages can both get here. The first deal stays.
    deal = (await findDeals())[0]
    if (created && deal && deal.id !== created.id) {
      await db.from('deals').delete().eq('id', created.id)
      return
    }
  } else {
    const notes = lead.lines.length > 0 ? addLines(String(deal.notes ?? ''), lead.lines) : deal.notes
    const changes = {
      ...(title !== deal.title && { title }),
      ...(notes !== deal.notes && { notes }),
      ...(owner && { assigned_to: owner.id }),
    }
    if (Object.keys(changes).length > 0) check(await db.from('deals').update(changes).eq('id', deal.id))
  }

  // Shows the chat under the same person, and notifies them.
  if (owner && lead.conversationId) {
    check(
      await db
        .from('conversations')
        .update({ assigned_agent_id: owner.user_id })
        .eq('id', lead.conversationId)
        .eq('account_id', lead.accountId)
        .is('assigned_agent_id', null),
    )
  }
}

/** Keeps the team's own notes exactly as typed. */
function addLines(notes: string, lines: string[]): string {
  const known = notes.split('\n')
  const fresh = lines.filter((line) => !known.includes(line))
  return fresh.length > 0 ? [notes.trimEnd(), mergeLines('', fresh)].filter(Boolean).join('\n') : notes
}
