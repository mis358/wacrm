/**
 * Keeps a visitor's answers on their CRM contact, in custom fields found
 * by name. A field that was renamed or never created is simply skipped.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

export const LEAD_FIELDS = {
  city: 'City and State',
  enquiry: 'Enquiry Details',
  feedback: 'Feedback',
  remarks: 'Feedback Remarks',
  card: 'Visiting Card',
} as const

/** Filled by the bot, so left out of the Add Contact form. */
const BOT_ONLY: ReadonlySet<string> = new Set([
  LEAD_FIELDS.feedback,
  LEAD_FIELDS.remarks,
  LEAD_FIELDS.card,
])

export const isFormField = (fieldName: string) => !BOT_ONLY.has(fieldName)

const text = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 2000) : '')

/** Adds lines that are not there yet, newest last. */
export function mergeLines(existing: string, lines: string[]): string {
  const all = existing.split('\n').filter(Boolean)
  for (const line of lines) if (!all.includes(line)) all.push(line)
  return all.join('\n')
}

export async function saveLeadDetails(
  db: SupabaseClient,
  accountId: string,
  contactId: string,
  vars: Record<string, unknown>,
  enquiryLines: string[],
): Promise<void> {
  const { data: fields, error } = await db
    .from('custom_fields')
    .select('id, field_name')
    .eq('account_id', accountId)
    .in('field_name', Object.values(LEAD_FIELDS))
  if (error) throw new Error(error.message)
  const idOf = new Map((fields ?? []).map((f) => [f.field_name as string, f.id as string]))

  const values: Record<string, string> = {
    [LEAD_FIELDS.city]: text(vars.city_state),
    [LEAD_FIELDS.feedback]: text(vars.feedback),
    [LEAD_FIELDS.remarks]: text(vars.feedback_remarks),
    [LEAD_FIELDS.card]: text(vars.visiting_card),
  }
  const enquiryId = idOf.get(LEAD_FIELDS.enquiry)
  if (enquiryId && enquiryLines.length > 0) {
    const { data: current, error: readError } = await db
      .from('contact_custom_values')
      .select('value')
      .eq('contact_id', contactId)
      .eq('custom_field_id', enquiryId)
      .maybeSingle()
    // Without the earlier enquiries, writing would erase them.
    if (readError) throw new Error(readError.message)
    values[LEAD_FIELDS.enquiry] = mergeLines(text(current?.value), enquiryLines)
  }

  const rows = Object.entries(values)
    .filter(([name, value]) => value && idOf.has(name))
    .map(([name, value]) => ({ contact_id: contactId, custom_field_id: idOf.get(name)!, value }))
  if (rows.length === 0) return
  const { error: writeError } = await db
    .from('contact_custom_values')
    .upsert(rows, { onConflict: 'contact_id,custom_field_id' })
  if (writeError) throw new Error(writeError.message)
}
