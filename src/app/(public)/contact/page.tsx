import type { Metadata } from "next";
import { publicMeta } from "@/lib/public-meta";
import { Icon, type IconName } from "@/components/icons";
import { BrandGradient, GlowCard } from "@/components/premium";
import { CONTACT } from "../company";
import { ContactForm } from "./contact-form";

export const metadata: Metadata = publicMeta({
  title: "Contact Us",
  path: "/contact",
  description: "Contact the PitchGix team about support, a technical issue, a campaign or your account. Send a message, email, call or chat on WhatsApp.",
});

const CHANNELS: { icon: IconName; label: string; value: string; href: string; external?: boolean }[] = [
  { icon: "mailboxes", label: "Email", value: CONTACT.email, href: `mailto:${CONTACT.email}` },
  { icon: "phone", label: "Phone", value: CONTACT.phone.label, href: CONTACT.phone.href },
  { icon: "replyDesk", label: "WhatsApp", value: "Chat with our team", href: CONTACT.whatsapp, external: true },
];

const mapsUrl = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
const newTab = { target: "_blank", rel: "noopener noreferrer" } as const;

export default function ContactPage() {
  return (
    <div className="space-y-14 sm:space-y-16">
      <section aria-labelledby="contact-title"
        className="relative isolate overflow-hidden rounded-3xl border border-[var(--pgx-card-border)] bg-gradient-to-b from-brand-50/70 to-surface p-4 shadow-[var(--pgx-card-shadow)] sm:p-8 lg:p-10">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12">
          <div className="flex flex-col px-2 pt-4 sm:px-0 lg:pt-2">
            <p className="text-xs font-semibold uppercase tracking-[.12em] text-brand-700">Contact us</p>
            <h1 id="contact-title" className="mt-3 text-4xl font-bold tracking-[-0.03em] text-slate-900 sm:text-5xl">
              How can we <BrandGradient>help you?</BrandGradient>
            </h1>
            <p className="mt-4 max-w-md text-base leading-7 text-slate-600">
              Ask about a campaign, your account or something that isn&apos;t working. Send the form, or reach the team directly.
            </p>
            <ul className="mt-8 grid flex-1 auto-rows-fr gap-3 sm:grid-cols-3 lg:grid-cols-1">
              {CHANNELS.map((c) => (
                <li key={c.label}>
                  <a href={c.href} {...(c.external ? newTab : {})}
                    className="group flex h-full items-center gap-3.5 rounded-2xl border border-[var(--pgx-card-border)] bg-surface p-4 transition-colors hover:border-brand-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 sm:max-lg:flex-col sm:max-lg:items-start">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><Icon name={c.icon} size={19} /></span>
                    <span className="min-w-0">
                      <span className="block text-xs text-slate-500">{c.label}</span>
                      <span className="block text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">{c.value}</span>
                    </span>
                    <Icon name={c.external ? "external" : "arrowRight"} size={16} className="ml-auto shrink-0 text-slate-400 transition-colors group-hover:text-brand-700 max-lg:hidden" />
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <GlowCard className="flex flex-col p-5 sm:p-7"><ContactForm /></GlowCard>
        </div>
      </section>

      <section aria-labelledby="offices-title">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.12em] text-brand-700">Where we are</p>
            <h2 id="offices-title" className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Our offices</h2>
          </div>
          <ul aria-label="Social media" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {CONTACT.social.map((s) => (
              <li key={s.label}><a href={s.href} {...newTab} className="font-medium text-slate-600 hover:text-brand-700 hover:underline">{s.label}</a></li>
            ))}
          </ul>
        </div>
        <ul className="grid divide-y divide-line rounded-2xl border border-[var(--pgx-card-border)] bg-surface shadow-[var(--pgx-card-shadow)] md:grid-cols-3 md:divide-x md:divide-y-0">
          {CONTACT.offices.map((o) => (
            <li key={o.name} className="flex flex-col p-5 sm:p-6">
              <h3 className="font-semibold text-slate-900">{o.name}</h3>
              <p className="mt-0.5 text-xs text-slate-500">{o.place}</p>
              <address className="mb-4 mt-3 text-sm not-italic leading-6 text-slate-600">{o.address}</address>
              <a href={mapsUrl(o.address)} {...newTab} aria-label={`Open the ${o.name} in Google Maps`}
                className="mt-auto inline-flex items-center gap-1.5 self-start text-sm font-semibold text-brand-700 hover:underline">
                <Icon name="pin" size={15} />Open in Maps
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
