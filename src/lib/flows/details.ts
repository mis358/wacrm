/**
 * Reads a visitor's contact details from one WhatsApp message, either as
 * a filled-in form ("Name: Asha") or as plain lines or commas in the
 * order asked. What cannot be read is asked for again, and the second
 * message only has to hold what was missing.
 */
export const DETAIL_FIELDS = [
  { key: "name", label: "Name" },
  { key: "company", label: "Company" },
  { key: "city_state", label: "City and State" },
  { key: "contact_no", label: "Contact No" },
  { key: "email", label: "Email" },
] as const;

type Key = (typeof DETAIL_FIELDS)[number]["key"];
export type Details = Partial<Record<Key, string>>;

const LABELS: [Key, RegExp][] = [
  ["company", /^(?:company|firm|organi[sz]ation|business)(?:\s*name)?$/i],
  ["email", /^e-?mail(?:\s*(?:id|address))?$/i],
  ["contact_no", /^(?:(?:contact|mobile|phone|whatsapp|cell|tel|telephone|mob|ph)\.?)(?:\s*(?:no|number|num)\.?)?$/i],
  ["city_state", /^(?:address|location|place|city|state|(?:city|state)\s*(?:and|&|\/|,)\s*(?:city|state))$/i],
  ["name", /^(?:(?:my|full|your|contact person)\s*)?name$/i],
];
const EMAIL = /[^\s@,;:<>()]+@[^\s@,;:<>()]+\.[a-z]{2,}/i;
const PHONE = /\+?\(?\d[\d\s().-]{6,}\d/;
const COMPANY =
  /\b(?:ltd|limited|pvt|llp|llc|inc|corp|corporation|co|company|industr(?:y|ies)|enterprises?|engineering|engineers|works|traders?|trading|tools?|machines?|machinery|hydraulics?|automation|systems?|solutions?|technolog(?:y|ies)|tech|services|group|sons|associates|agency|agencies|india)\b\.?/i;
const STATE =
  /\b(?:andhra|arunachal|assam|bihar|chh?attisgarh|goa|gujarat|haryana|himachal|jharkhand|karnataka|kerala|madhya|maharashtra|manipur|meghalaya|mizoram|nagaland|odisha|orissa|punjab|rajasthan|sikkim|tamil ?nadu|telangana|tripura|uttar|uttarakhand|(?:west )?bengal|delhi|ncr|chandigarh|puducherry|pondicherry|jammu|kashmir|ladakh|mumbai|pune|ben[gn]al(?:uru|ooru|ore)|chennai|hyderabad|kolkata|ahmedabad|faridabad|gurgaon|gurugram|noida|ludhiana|rajkot|coimbatore)\b/i;
const CHAT =
  /^(?:hi+|hello|hey|ok(?:ay)?|yes|sure|thanks?|thank you|namaste|good (?:morning|afternoon|evening)|(?:dear )?(?:sir|madam|mam))\b[\s,.!]*(?:sir|madam|mam|team|dropco)?[\s,.!]*$/i;
const NONE = /^(?:no|none|nil|na|n\/a|not available|no (?:e-?mail|company)|don'?t have|-+)[\s.]*$/i;

const clean = (s: string) =>
  s
    .replace(/[*_~]/g, "")
    .replace(/^\s*(?:\d{1,2}[.)]\s+|[•▪●-]\s*)/, "")
    .replace(/^[\s,;:=-]+|[\s,;:=-]+$/g, "")
    .trim();

/** The value for a field, or "" when it cannot be right. */
function valid(key: Key, raw: string): string {
  const value = clean(raw).slice(0, 200);
  if (key === "email") return EMAIL.exec(value)?.[0] ?? (NONE.test(raw.trim()) ? "Not given" : "");
  if (key === "contact_no") {
    if (/^same\b/i.test(value)) return "SAME";
    return PHONE.exec(value)?.[0].trim() ?? "";
  }
  if (key === "company" && NONE.test(raw.trim())) return "Not given";
  if (!/\p{L}/u.test(value) || NONE.test(value) || CHAT.test(value)) return "";
  return value;
}

/** A WhatsApp profile name without emoji, or "" when it does not name anyone. */
export function usableName(profileName: unknown): string {
  if (typeof profileName !== "string" || /[@_]|\d{2}/.test(profileName)) return "";
  const name = profileName
    .replace(/[^\p{L}\p{M}\d\s.'&()/-]/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s.'&()/-]+|[\s'&(/-]+$/g, "");
  return /\p{L}[\p{L}\p{M}]/u.test(name) && !CHAT.test(name) && !NONE.test(name) ? name : "";
}

export const detailList = (have: Record<string, unknown>, need?: string[]) =>
  missingDetails(have, need).map((f) => `${f.label}:`).join("\n");

export function missingDetails(have: Record<string, unknown>, need?: string[]) {
  return DETAIL_FIELDS.filter(({ key }) => (!need || need.includes(key)) && (typeof have[key] !== "string" || !have[key]));
}

/** New details found in `message`. `ask` is the question, whose own lines are ignored. */
export function parseDetails(message: string, have: Record<string, unknown>, ask = "", need?: string[]): Details {
  const found: Details = {};
  const open = (key: Key) => !have[key] && !found[key];
  const asked = new Set(ask.split("\n").map(clean).filter(Boolean));
  let lines = message.split(/\n/).filter((l) => l.trim() && !asked.has(clean(l)));
  const missing = missingDetails(have, need);

  // "Name: Asha, City: Pune" on one line.
  lines = lines.flatMap((l) =>
    (l.match(/[:=]/g) ?? []).length > 1 ? l.split(/[,;|]\s*(?=[\p{L}&/ .-]{3,20}\s*[:=])/u) : [l],
  );

  const loose: string[] = [];
  const place: string[] = [];
  for (const line of lines) {
    const m = /^([^:=]{2,30}?)\s*(?:[:=]|\s-\s)\s*(.*)$/.exec(line.replace(/[*_~]/g, "").trim());
    const key = m && LABELS.find(([, re]) => re.test(clean(m[1])))?.[0];
    if (!key) loose.push(line);
    else if (key === "city_state") {
      const v = valid(key, m[2]);
      if (v) place.push(v);
    } else {
      // A named detail also corrects one taken from WhatsApp.
      const v = valid(key, m[2]);
      if (v) found[key] = v;
    }
  }
  if (place.length) found.city_state = place.join(", ");

  // A bare "no" can only mean there is no email or company to give.
  if (loose.length === 1 && NONE.test(loose[0].trim())) {
    for (const key of ["email", "company"] as const) {
      if (open(key) && missing.some((f) => f.key === key)) found[key] = "Not given";
    }
    return found;
  }

  // Plain text: take out the email and the number, then read the rest in order.
  const parts = (loose.length === 1 ? loose[0].split(/[,;|]/) : loose).map((p) => p.trim());
  const rest: { text: string; afterContact: boolean }[] = [];
  let contactSeen = false;
  for (let part of parts) {
    const email = EMAIL.exec(part)?.[0];
    if (email) {
      if (open("email")) found.email = email;
      part = part.replace(email, " ");
      contactSeen = true;
    }
    const phone = /^\s*same\b/i.test(part) ? part : PHONE.exec(part)?.[0];
    if (phone) {
      if (open("contact_no")) found.contact_no = valid("contact_no", phone);
      part = part.replace(phone, " ");
      contactSeen = true;
    }
    const text = valid("name", part);
    if (text && !/[?]/.test(part) && text.length <= 120) rest.push({ text, afterContact: contactSeen });
  }

  const take = (i: number) => rest.splice(i, 1)[0].text;
  // The only thing still missing is whatever was typed.
  const textMissing = missing.filter(({ key }) => !["contact_no", "email"].includes(key) && open(key));
  if (rest.length === 1 && textMissing.length === 1) {
    found[textMissing[0].key] = take(0);
    return found;
  }
  // With nothing else to go on, the first line is the name.
  // It may also be typed when it is already known from WhatsApp.
  const plain = (t: string) => !STATE.test(t) && !COMPANY.test(t);
  const extraName =
    rest.length > 2 && plain(rest[0].text) && rest.some((r) => COMPANY.test(r.text)) && rest.some((r) => STATE.test(r.text));
  const nameFirst =
    (open("name") && rest.length > 1 && !STATE.test(rest[0].text)) || (extraName && open("company")) ? take(0) : "";
  if (nameFirst) found.name = nameFirst;
  if (open("company")) {
    let i = rest.findLastIndex((r) => COMPANY.test(r.text));
    if (i < 0) i = rest.findLastIndex((r) => r.afterContact && !STATE.test(r.text));
    // Asked right after the name, so it is the next line that is not a place.
    if (i < 0 && (!open("name") || rest.length > 1)) i = rest.findIndex((r) => !STATE.test(r.text));
    if (i >= 0) found.company = take(i);
  }
  if (open("name") && rest.length && !STATE.test(rest[0].text)) found.name = take(0);
  if (open("city_state") && rest.length) found.city_state = rest.splice(0).map((r) => r.text).join(", ");
  return found;
}
