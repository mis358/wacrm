import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Privacy Policy | Dropco Multilub Systems',
  description: 'How Dropco Multilub Systems Private Limited handles personal information on WhatsApp.',
}

const EMAIL = 'mis@dropco.com'

const SECTIONS: { title: string; before?: string; items?: string[]; after?: string[] }[] = [
  {
    title: 'Information we collect',
    items: [
      'Your WhatsApp phone number and profile name.',
      'The messages, photos, documents, voice notes and other files you send us.',
      'Message details, such as the time sent and whether a message was delivered or read.',
      'Details you choose to give us, such as your name, company, email address and product requirements.',
      'Notes, tags and enquiry or order details that our team adds to your record.',
    ],
    after: [
      'Please do not send us passwords, bank PINs, card details or government ID numbers on WhatsApp.',
    ],
  },
  {
    title: 'How we use it',
    items: [
      'To answer your questions and provide quotations, products, service and support.',
      'To send updates about your enquiries and orders.',
      'To send offers or product news, where you have agreed to receive them.',
      'To keep business records, improve our service and meet legal obligations.',
    ],
  },
  {
    title: 'Who we share it with',
    before: 'We do not sell your personal information. We share it only with:',
    items: [
      'Service providers that run our messaging system. These are Meta (WhatsApp Business Platform), Supabase (database and file storage) and Hostinger (application hosting).',
      'Government authorities or other parties, where the law requires it.',
    ],
    after: ['Meta also handles WhatsApp messages under its own terms and privacy policy.'],
  },
  {
    title: 'Where it is stored',
    after: [
      'Our customer database is hosted in India. Our service providers may process or back up some information in other countries.',
    ],
  },
  {
    title: 'How long we keep it',
    after: [
      'We keep your information while we are dealing with your enquiry, order or service request, and afterwards only for as long as we need it for the purposes described above. We may keep some records longer where the law requires it.',
    ],
  },
  {
    title: 'How we protect it',
    after: [
      'Access to our customer system requires a login and is limited to authorised staff. Data is encrypted while it travels between your browser, our system and our providers. No system is completely secure, but we work to protect your information and respond to problems promptly.',
    ],
  },
  {
    title: 'Your choices and rights',
    before: 'You can ask us to:',
    items: [
      'tell you what personal information we hold about you;',
      'correct or update it;',
      'delete it, unless we must keep it by law;',
      'stop sending you promotional messages.',
    ],
    after: [
      'You can also withdraw your consent at any time. To stop promotional messages, reply STOP on WhatsApp or email us.',
    ],
  },
  {
    title: 'How to delete your data',
    after: [
      `Email ${EMAIL} with the subject “Delete my data” and include the WhatsApp number you used to contact us. We may ask you to confirm that the number is yours before we delete anything.`,
    ],
  },
  {
    title: 'Children',
    after: [
      'Our products and services are for businesses. We do not knowingly collect information from anyone under 18.',
    ],
  },
  {
    title: 'Changes to this policy',
    after: ['We will post any changes on this page and update the effective date.'],
  },
]

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-12 text-foreground">
      <h1 className="text-3xl font-bold">Privacy Policy</h1>
      <p className="mt-4 font-semibold">Dropco Multilub Systems Private Limited</p>
      <p className="mt-1 text-muted-foreground">Effective date: 31 December 2026</p>
      <p className="mt-6 leading-7">
        This policy explains how Dropco Multilub Systems Private Limited (“Dropco”, “we”) handles
        personal information when you contact us on WhatsApp or when we message you there.
      </p>
      {SECTIONS.map((section) => (
        <section key={section.title} className="mt-8 leading-7">
          <h2 className="text-xl font-semibold">{section.title}</h2>
          {section.before && <p className="mt-3">{section.before}</p>}
          {section.items && (
            <ul className="mt-3 list-disc space-y-2 pl-6">
              {section.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          {section.after?.map((text) => (
            <p key={text} className="mt-3">
              {text}
            </p>
          ))}
        </section>
      ))}
      <section className="mt-8 leading-7">
        <h2 className="text-xl font-semibold">Contact us</h2>
        <p className="mt-3">For privacy questions or complaints:</p>
        <address className="mt-3 not-italic">
          Dropco Multilub Systems Private Limited
          <br />
          Plot No. 152, Sector 58, Behind JCB India Ltd., Faridabad 121004, Haryana, India
          <br />
          Email:{' '}
          <a className="underline" href={`mailto:${EMAIL}`}>
            {EMAIL}
          </a>
        </address>
      </section>
    </main>
  )
}
