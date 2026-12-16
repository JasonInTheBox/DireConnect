import Link from "next/link";
import type { ReactNode } from "react";
import { AudienceDemo, LoyaltyDemo, StepsShowcase } from "@/components/landing/landing-demos";
import { MobileNav, NavAuthLinks, RedirectIfSignedIn } from "@/components/landing/landing-islands";
import { BrandMark } from "@/components/ui/brand";
import { buttonClasses } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icons";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { CAMPAIGN_LIMITS } from "@/lib/campaignLimits";
import { pageTitle } from "@/lib/pageTitle";
import { INVITE_EMAIL, INVITE_MAILTO } from "@/lib/signupStatus";

// Server component: the page is pre-rendered; auth-aware bits and demos are client islands.

const REPO = "https://github.com/JasonInTheBox/DireConnect";
const EMAIL = INVITE_EMAIL;
const TRY_MAIL = INVITE_MAILTO;
const HELP_MAIL = `mailto:${EMAIL}?subject=${encodeURIComponent("Helping build DireConnect")}`;
const WRAP = "mx-auto w-full max-w-7xl px-4 sm:px-8";
const BIG = "h-12 px-6 text-base";
const H2 = "display mt-3 text-4xl text-ink sm:text-5xl";
const LEAD = "mt-5 max-w-2xl text-lg text-muted sm:text-xl";
const LINK = "underline decoration-line-strong underline-offset-4 transition-colors hover:text-ink hover:decoration-accent";

const NAV: Array<[string, string]> = [
  ["How it works", "#how-it-works"],
  ["Features", "#features"],
  ["Loyalty", "#loyalty"],
  ["Coming next", "#coming-next"],
  ["Explore", "/customer/explore"],
];

const STEPS = [
  {
    title: "Set up your business",
    text: "One login can run several businesses, each with its own dashboard.",
    scene: (
      <div className="space-y-2">
        <p className="mb-4 text-sm text-muted">Your businesses</p>
        <SceneBusiness name="Corner Bakery" detail="42 customers" active />
        <SceneBusiness name="Riverside Florist" detail="18 customers" />
        <p className="flex items-center gap-2 px-3 pt-2 font-medium text-accent">
          <Icon name="plus" /> Create business
        </p>
      </div>
    ),
  },
  {
    title: "Add customers who opted in",
    text: "Record whether each customer agreed to hear from you.",
    scene: (
      <div>
        <div className="flex items-center gap-2 rounded-control border border-line-strong px-3 py-2.5 text-muted">
          <Icon name="search" /> Search by name, email or phone
        </div>
        <div className="mt-3 divide-y divide-line">
          <SceneCustomer name="Ada Lovelace" email="ada@example.com" optedIn />
          <SceneCustomer name="Grace Hopper" email="grace@example.com" optedIn />
          <SceneCustomer name="Alan Turing" email="alan@example.com" />
          <SceneCustomer name="Katherine Johnson" email="katherine@example.com" optedIn />
        </div>
      </div>
    ),
  },
  {
    title: "Write a campaign",
    text: "A guided wizard: basics, recipients, message, review.",
    scene: (
      <div>
        <ol className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {["Basics", "Recipients", "Message", "Review and send"].map((label, i) => (
            <li key={label} className="flex items-center gap-2">
              <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${i === 2 ? "bg-accent text-accent-ink" : "bg-sunken text-muted"}`}>{i + 1}</span>
              <span className={i === 2 ? "font-medium text-ink" : "text-muted"}>{label}</span>
            </li>
          ))}
        </ol>
        <p className="mt-6 text-sm font-medium text-ink">Subject</p>
        <p className="mt-1.5 rounded-control border border-line-strong px-3 py-2.5 text-ink">Autumn menu is here</p>
        <p className="mt-4 text-sm font-medium text-ink">Message</p>
        <p className="mt-1.5 rounded-control border border-line-strong px-3 py-2.5 text-ink">
          Pumpkin loaves and cardamom buns are back from Saturday. See you soon!
        </p>
      </div>
    ),
  },
  {
    title: "Send it and see who it reached",
    text: "Send now or schedule it, then follow every delivery.",
    scene: (
      <div>
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-lg font-semibold text-ink">Autumn menu is here</p>
            <span className="mt-1 inline-block rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-medium text-success">Sent</span>
          </div>
          <DeliveredMark />
        </div>
        <div className="mt-5 flex h-3 gap-1 overflow-hidden rounded-full">
          <span className="origin-left rounded-full bg-success [animation:fill_1.2s_ease-out_both]" style={{ flexGrow: 7 }} />
          <span className="rounded-full bg-danger" style={{ flexGrow: 1 }} />
          <span className="rounded-full bg-warning" style={{ flexGrow: 2 }} />
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-2">
          {[["Sent", 7], ["Failed", 1], ["Pending", 2]].map(([label, value]) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="text-2xl font-semibold text-ink tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <ul className="mt-5 divide-y divide-line text-sm">
          <SceneLog name="Ada Lovelace" status="Sent" tone="bg-success-soft text-success" />
          <SceneLog name="Katherine Johnson" status="Pending" tone="bg-warning-soft text-warning" />
          <SceneLog name="Mary Jackson" status="Failed" tone="bg-danger-soft text-danger" />
        </ul>
      </div>
    ),
  },
];

export default function Home() {
  return (
    <div className="paper-hero min-h-screen bg-canvas">
      <title>{pageTitle("")}</title>
      <RedirectIfSignedIn />

      <header className="sticky top-0 z-20 bg-canvas/90 backdrop-blur-md">
        <div className={`${WRAP} flex h-16 items-center justify-between gap-4`}>
          <Link href="/" aria-label="DireConnect home" className="rounded-control">
            <BrandMark />
          </Link>
          <nav aria-label="Site" className="hidden items-center gap-8 text-[15px] text-muted md:flex">
            {NAV.map(([label, href]) => (
              <a key={href} href={href} className="transition-colors hover:text-ink">
                {label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <NavAuthLinks />
            <MobileNav links={NAV} />
          </div>
        </div>
        {/* The airmail edge: the page reads as one envelope. */}
        <div aria-hidden="true" className="airmail-edge h-1.5" />
      </header>

      <main>
        <section className={`${WRAP} grid min-h-[calc(100svh-4.5rem)] items-center gap-12 pb-12 pt-28 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:gap-20 lg:pt-12`}>
          <div className="min-w-0">
            <h1 className="display text-5xl leading-[1.04] text-ink [overflow-wrap:break-word] sm:text-6xl xl:text-7xl">
              Write to the regulars who asked
            </h1>
            <p className="mt-6 max-w-lg text-xl text-muted">
              Keep a customer list with their consent, send short email campaigns, and reward repeat visits with a loyalty program they can check themselves.
            </p>
            <div className="mt-10 flex flex-wrap gap-3">
              <a href={TRY_MAIL} className={buttonClasses({ variant: "primary", className: `${BIG} shadow-float` })}>
                <Icon name="send" /> Ask for an invite
              </a>
              <a href="#how-it-works" className={buttonClasses({ variant: "secondary", className: BIG })}>
                See how it works
              </a>
            </div>
            <p className="mt-6 max-w-md text-sm text-muted">
              Accounts are by invitation and free while DireConnect is being tested. The button opens an email to {EMAIL}.
            </p>
            <p className="mt-3 text-sm text-muted">
              Visiting as a customer?{" "}
              <a href="/customer/explore" className={`font-medium text-ink ${LINK}`}>
                Explore verified businesses
              </a>{" "}
              or{" "}
              <a href="/customer/login" className={`font-medium text-ink ${LINK}`}>
                open the customer portal
              </a>
              .
            </p>
          </div>
          <div className="min-w-0">
            <AudienceDemo />
            <p className="mt-3 text-center text-sm text-muted">Flip a switch: only customers who said yes get the email.</p>
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-20 border-y border-line bg-sunken/60 py-28">
          <div className={WRAP}>
            <h2 className={H2}>From your list to their inbox</h2>
            <p className={LEAD}>Four steps, each one a screen in the app.</p>
            <div className="mt-14">
              <StepsShowcase steps={STEPS} />
            </div>
          </div>
        </section>

        <section id="features" className="scroll-mt-20 py-28">
          <div className={WRAP}>
            <h2 className={H2}>Careful with every letter</h2>
            <p className={LEAD}>Built so a small business can email its customers without spamming anyone.</p>
            <div className="mt-14 grid gap-12 md:grid-cols-3 md:gap-10">
              <FeatureGroup icon="users" title="Consent comes first">
                <Feature title="Consent on every customer">
                  Customers without consent or an email address are skipped, and the review step says why. Import or export lists cleanly with CSV.
                </Feature>
                <Feature title="One-click unsubscribe">
                  Every email carries a one-click link, and customers can also pause or resume emails anytime from the Customer Portal.
                </Feature>
              </FeatureGroup>
              <FeatureGroup icon="search" title="Check before it goes">
                <Feature title="Preview & send a test first">
                  See the exact names of everyone who will receive a campaign, and send a [Test] preview to your own inbox before launching.
                </Feature>
                <Feature title="Send now, later, or cancel">
                  Send right away, schedule for a better time, cancel queued sends back to draft, or duplicate past campaigns.
                </Feature>
              </FeatureGroup>
              <FeatureGroup icon="dashboard" title="See where it landed">
                <Feature title="Results & one-click retry">
                  Sent, failed and pending counts, with a plain reason for every failure and one-click retry for failed recipients.
                </Feature>
                <Feature title="Small on purpose">
                  While testing: up to {CAMPAIGN_LIMITS.maxRecipientsPerCampaign} recipients a campaign and{" "}
                  {CAMPAIGN_LIMITS.maxEmailsPerRecipientPer24Hours} email per customer a day.
                </Feature>
              </FeatureGroup>
            </div>
          </div>
        </section>

        <section id="loyalty" className="scroll-mt-20 border-y border-line bg-surface py-28">
          <div className={`${WRAP} grid items-center gap-16 lg:grid-cols-[1fr_0.9fr]`}>
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-success">Now live · Business loyalty console</p>
              <h2 className={H2}>Give regulars a reason to come back</h2>
              <p className={LEAD}>
                Turn your customer list into a point-based loyalty program you can run right from the shop counter.
              </p>
              <ul className="mt-10 space-y-6">
                <Highlight icon="star" title="Rewards you design">
                  Build your own rewards catalog with point thresholds, usage terms, exclusions, end dates, and per-customer limits.
                </Highlight>
                <Highlight icon="check" title="Quick counter awards & 6-char codes">
                  Award points in seconds at the register and fulfill customer redemptions by entering their 6-character claim code.
                </Highlight>
                <Highlight icon="building" title="Printable counter QR poster">
                  Print a sign-up poster for your counter so walk-in customers can join your list and check their balance from their phone.
                </Highlight>
              </ul>
            </div>
            <div className="mx-auto w-full max-w-md">
              <LoyaltyDemo />
              <p className="mt-3 text-center text-sm text-muted">
                Try it: record visits, unlock a reward, and issue a 6-character claim code.
              </p>
            </div>
          </div>
        </section>

        <section id="customer-portal" className="scroll-mt-20 border-b border-line bg-canvas py-28">
          <div className={`${WRAP} grid items-center gap-16 lg:grid-cols-[0.95fr_1.05fr]`}>
            <div className="order-2 mx-auto w-full max-w-lg lg:order-1">
              <CustomerPortalPreview />
            </div>
            <div className="order-1 lg:order-2">
              <p className="text-sm font-semibold uppercase tracking-wider text-success">Now live · Customer portal &amp; directory</p>
              <h2 className={H2}>A home for your customers, too</h2>
              <p className={LEAD}>
                Customers can browse verified local businesses, check their points, claim rewards, and manage their own email consent—without calling you to ask.
              </p>
              <ul className="mt-10 space-y-6">
                <Highlight icon="search" title="Public verified business directory">
                  Businesses are verified before appearing in Explore, where customers can search by name or category and scan QR storefronts.
                </Highlight>
                <Highlight icon="user" title="Self-service cards &amp; activity history">
                  Regulars view per-business loyalty cards, read full reward details, generate claim codes, and review their points history.
                </Highlight>
                <Highlight icon="users" title="Two-way email consent controls">
                  Customers stay in control with per-business and bulk email subscription toggles synced directly with your audience list.
                </Highlight>
              </ul>
              <div className="mt-10 flex flex-wrap gap-3">
                <a href="/customer/explore" className={buttonClasses({ variant: "primary", className: BIG })}>
                  <Icon name="search" /> Explore businesses
                </a>
                <a href="/customer/login" className={buttonClasses({ variant: "secondary", className: BIG })}>
                  Customer portal log in
                </a>
              </div>
            </div>
          </div>
        </section>

        <section id="coming-next" className="scroll-mt-20 border-b border-line bg-surface py-28">
          <div className={WRAP}>
            <p className="text-sm font-semibold uppercase tracking-wider text-pop-strong">Coming next · not released yet</p>
            <h2 className={H2}>What we are building next</h2>
            <p className={LEAD}>
              Now that email campaigns, loyalty rewards, and the customer portal are live, here is what is next on the roadmap.
            </p>
            <ul className="mt-14 grid gap-8 md:grid-cols-2 lg:grid-cols-3">
              <Planned icon="send" title="SMS notifications, once funded">
                Text messages cost money to send, so SMS waits until the project has funding. Consent tracking is already built in.
              </Planned>
              <Planned icon="users" title="Word-of-mouth &amp; referrals">
                Let regulars invite a friend and reward both sides when a new customer visits for the first time.
              </Planned>
              <Planned icon="clock" title="Automated messages">
                Welcome notes, birthday treats, and gentle win-back reminders sent automatically on your schedule.
              </Planned>
              <Planned icon="edit" title="Rich email templates &amp; formatting">
                Reusable layouts and styled sections so seasonal announcements look polished with less effort.
              </Planned>
              <Planned icon="star" title="POS, QR receipts &amp; wallet passes">
                Connect with point-of-sale tools or tuck customer loyalty cards straight into Apple and Google Wallet.
              </Planned>
            </ul>
          </div>
        </section>

        <section id="get-involved" className="scroll-mt-20 bg-sunken">
          <div aria-hidden="true" className="airmail-edge h-1.5" />
          <div className={`${WRAP} grid gap-14 py-28 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center`}>
            <div>
              <h2 className={H2}>Write to us</h2>
              <p className={LEAD}>
                DireConnect is a personal, non-commercial project. Running a small business, or want to help build it? Say hello.
              </p>
              <p className="mt-6 text-lg text-ink">
                <a href={`mailto:${EMAIL}`} className={`font-semibold ${LINK}`}>
                  {EMAIL}
                </a>
              </p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <Card title="Run a small business?" text="Tell us about it and we will set up a free account to test with your customers.">
                <a href={TRY_MAIL} className={buttonClasses({ variant: "primary", className: BIG })}>
                  <Icon name="send" /> Ask for an invite
                </a>
              </Card>
              <Card title="Build or design?" text="Next.js, Express, Prisma, BullMQ, Supabase and Resend. Automated messages, referrals, and email templates are up next.">
                <a href={HELP_MAIL} className={buttonClasses({ variant: "secondary", className: BIG })}>
                  Email to collaborate
                </a>
                <a href={REPO} className={`mt-3 block text-muted ${LINK}`}>
                  Read the code on GitHub
                </a>
              </Card>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-canvas">
        <div className={`${WRAP} grid gap-10 py-14 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]`}>
          <div>
            <BrandMark />
            <p className="mt-4 max-w-xs text-muted">Customer lists, careful email campaigns, and loyalty rewards for small businesses.</p>
          </div>
          <FooterLinks
            title="Product"
            links={[
              ["How it works", "#how-it-works"],
              ["Features", "#features"],
              ["Loyalty", "#loyalty"],
              ["Customer portal", "#customer-portal"],
              ["Coming next", "#coming-next"],
            ]}
          />
          <FooterLinks
            title="Portals"
            links={[
              ["Explore directory", "/customer/explore"],
              ["Customer log in", "/customer/login"],
              ["Business log in", "/login"],
            ]}
          />
          <FooterLinks title="Project" links={[["Contact", `mailto:${EMAIL}`], ["GitHub", REPO], ["Get involved", "#get-involved"]]} />
        </div>
        <div className={`${WRAP} border-t border-line py-6 text-sm text-muted`}>
          DireConnect is a non-commercial project.
        </div>
      </footer>
    </div>
  );
}

function FeatureGroup({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <div className="border-t-2 border-ink pt-6">
      <h3 className="flex items-center gap-2.5 text-xl font-semibold text-ink">
        <Icon name={icon} className="h-5 w-5 text-pop" />
        {title}
      </h3>
      <ul className="mt-6 space-y-6">{children}</ul>
    </div>
  );
}

function Feature({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li>
      <p className="font-semibold text-ink">{title}</p>
      <p className="mt-1 text-base text-muted">{children}</p>
    </li>
  );
}

/** A postmark stamped on the delivered campaign. Decorative: the "Sent" badge carries the meaning. */
function DeliveredMark() {
  return (
    <span
      aria-hidden="true"
      className="flex h-20 w-20 shrink-0 rotate-[-12deg] flex-col items-center justify-center rounded-full border-[3px] border-double border-pop/70 font-[family-name:var(--font-display)] text-[10px] font-semibold tracking-wide text-pop"
    >
      <span>DELIVERED</span>
      <span className="mt-0.5 border-y border-pop/50 px-1 text-[9px]">NOV 2026</span>
    </span>
  );
}

function Highlight({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-container bg-accent-soft text-accent">
        <Icon name={icon} />
      </span>
      <div>
        <h3 className="text-lg font-semibold text-ink">{title}</h3>
        <p className="mt-1 text-base text-muted">{children}</p>
      </div>
    </li>
  );
}

function CustomerPortalPreview() {
  return (
    <div className="overflow-hidden rounded-container border border-line bg-surface shadow-float">
      <div aria-hidden="true" className="airmail-edge h-1.5" />
      <div className="p-6 sm:p-7">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-ink">Customer portal</p>
            <p className="text-sm text-muted">Your enrolled businesses &amp; rewards</p>
          </div>
          <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success">Verified directory</span>
        </div>

        <div className="mt-5 flex items-center gap-2 rounded-control border border-line-strong bg-canvas/70 px-3 py-2 text-sm text-muted">
          <Icon name="search" /> Search verified local businesses...
        </div>

        <ul className="mt-5 space-y-3">
          <li className="rounded-control border border-line bg-canvas/50 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-accent font-semibold text-accent-ink">
                  C
                </span>
                <div>
                  <p className="font-semibold text-ink">Corner Bakery</p>
                  <p className="text-xs text-muted">Bakery · Verified storefront</p>
                </div>
              </div>
              <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-medium text-success">Emails on</span>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-sm">
              <span className="font-medium text-ink tabular-nums">80 / 100 pts</span>
              <span className="text-muted">20 pts to Free coffee</span>
            </div>
          </li>

          <li className="rounded-control border border-line bg-canvas/50 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-sunken font-semibold text-ink">
                  R
                </span>
                <div>
                  <p className="font-semibold text-ink">Riverside Florist</p>
                  <p className="text-xs text-muted">Florist · Verified storefront</p>
                </div>
              </div>
              <span className="rounded-full bg-sunken px-2.5 py-0.5 text-xs font-medium text-muted">Emails paused</span>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-sm">
              <span className="font-medium text-ink tabular-nums">120 pts</span>
              <span className="font-mono text-xs font-semibold tracking-wider text-accent">Code: RF8M2K</span>
            </div>
          </li>
        </ul>
      </div>
    </div>
  );
}

function Planned({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-container bg-pop-soft text-pop-strong">
        <Icon name={icon} />
      </span>
      <div>
        <h3 className="text-lg font-semibold text-ink">{title}</h3>
        <p className="mt-1 text-base text-muted">{children}</p>
      </div>
    </li>
  );
}

function Card({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex flex-col rounded-container bg-surface p-7 shadow-card">
      <h3 className="text-xl font-semibold text-ink">{title}</h3>
      <p className="mb-6 mt-2 flex-1 text-base text-muted">{text}</p>
      <div>{children}</div>
    </div>
  );
}

function FooterLinks({ title, links }: { title: string; links: Array<[string, string]> }) {
  return (
    <div>
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      <ul className="mt-3 space-y-2">
        {links.map(([label, href]) => (
          <li key={label}>
            <a href={href} className="text-muted transition-colors hover:text-ink">{label}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SceneBusiness({ name, detail, active = false }: { name: string; detail: string; active?: boolean }) {
  return (
    <div className={`flex items-center gap-3 rounded-control px-3 py-3 ${active ? "bg-accent-soft" : "border border-line"}`}>
      <span className="flex h-10 w-10 items-center justify-center rounded-control bg-accent font-semibold text-accent-ink">{name[0]}</span>
      <span>
        <span className={`block font-semibold ${active ? "text-accent" : "text-ink"}`}>{name}</span>
        <span className="block text-sm text-muted">{detail}</span>
      </span>
    </div>
  );
}

function SceneCustomer({ name, email, optedIn = false }: { name: string; email: string; optedIn?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <span className="min-w-0">
        <span className="block font-medium text-ink">{name}</span>
        <span className="block truncate text-sm text-muted">{email}</span>
      </span>
      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${optedIn ? "bg-success-soft text-success" : "bg-sunken text-muted"}`}>
        {optedIn ? "Email opted in" : "Not opted in"}
      </span>
    </div>
  );
}

function SceneLog({ name, status, tone }: { name: string; status: string; tone: string }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <span className="text-ink">{name}</span>
      <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${tone}`}>{status}</span>
    </li>
  );
}
