"use client";

import { useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icons";

const PEOPLE = [
  { name: "Ada", last: "Lovelace", optedIn: true },
  { name: "Grace", last: "Hopper", optedIn: true },
  { name: "Alan", last: "Turing", optedIn: false },
  { name: "Katherine", last: "Johnson", optedIn: true },
  { name: "Hedy", last: "Lamarr", optedIn: false },
];

/** Mirrors the real rule: only customers who agreed to email receive a campaign. */
export function AudienceDemo() {
  const [optedIn, setOptedIn] = useState(PEOPLE.map((person) => person.optedIn));
  const recipients = PEOPLE.filter((_, i) => optedIn[i]);

  return (
    <div className="rounded-container border border-line bg-surface shadow-float">
      <div className="flex items-center justify-between gap-4 border-b border-line px-6 py-4">
        <div>
          <p className="font-semibold text-ink">Autumn menu is here</p>
          <p className="text-sm text-muted">Corner Bakery, review and send</p>
        </div>
        <p className="text-right" aria-live="polite">
          <span key={recipients.length} className="block text-4xl font-semibold leading-none text-accent tabular-nums [animation:rise_300ms_ease-out]">
            {recipients.length}
          </span>
          <span className="text-sm text-muted">{recipients.length === 1 ? "recipient" : "recipients"}</span>
        </p>
      </div>

      <ul className="divide-y divide-line px-6">
        {PEOPLE.map((person, i) => (
          <li key={person.name} className="flex items-center justify-between gap-3 py-2.5">
            <span className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden="true"
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold transition-colors duration-200 ${optedIn[i] ? "bg-accent-soft text-accent" : "bg-sunken text-muted"}`}
              >
                {person.name[0]}
                {person.last[0]}
              </span>
              <span className={`truncate transition-colors duration-200 ${optedIn[i] ? "text-ink" : "text-muted line-through decoration-line-strong"}`}>
                {person.name} {person.last}
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={optedIn[i]}
              aria-label={`${person.name} ${person.last} agreed to emails`}
              onClick={() => setOptedIn((current) => current.map((value, j) => (j === i ? !value : value)))}
              className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ${optedIn[i] ? "bg-accent" : "bg-muted/70"}`}
            >
              <span
                className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-surface shadow-card transition-transform duration-200 ease-out ${optedIn[i] ? "translate-x-5" : "translate-x-0"}`}
              />
            </button>
          </li>
        ))}
      </ul>

      <div className="m-4 mt-2 rounded-control bg-canvas p-4">
        <p className="text-ink">Hi {recipients[0]?.name ?? "there"},</p>
        <p className="mt-1 text-sm text-muted">Pumpkin loaves and cardamom buns are back from Saturday. See you soon!</p>
        <p className="mt-3 text-xs text-muted underline underline-offset-2">Unsubscribe</p>
      </div>
    </div>
  );
}

type Step = { title: string; text: string; scene: ReactNode };

/** "How it works" as four tabs, each showing its screen. */
export function StepsShowcase({ steps }: { steps: Step[] }) {
  const [active, setActive] = useState(0);
  const panel = useRef<HTMLDivElement>(null);

  // Stacked on phones and tablets, the panel sits below all four steps: bring the change into view.
  function choose(i: number) {
    setActive(i);
    if (window.matchMedia("(max-width: 1023px)").matches) {
      const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      panel.current?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "nearest" });
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
      <div role="tablist" aria-label="How it works" aria-orientation="vertical" className="grid gap-2">
        {steps.map((step, i) => {
          const selected = i === active;
          return (
            <button
              key={step.title}
              type="button"
              role="tab"
              id={`step-tab-${i}`}
              aria-selected={selected}
              aria-controls="step-panel"
              tabIndex={selected ? 0 : -1}
              onClick={() => choose(i)}
              onKeyDown={(event) => {
                const move = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
                if (move) {
                  event.preventDefault();
                  const next = (active + move + steps.length) % steps.length;
                  setActive(next);
                  document.getElementById(`step-tab-${next}`)?.focus();
                }
              }}
              className={`flex cursor-pointer gap-4 rounded-container px-5 py-4 text-left transition-[background-color,box-shadow] duration-200 ${selected ? "bg-surface shadow-card" : "hover:bg-surface/60"}`}
            >
              <span
                aria-hidden="true"
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold transition-colors duration-200 ${selected ? "bg-accent text-accent-ink" : "bg-sunken text-muted"}`}
              >
                {i + 1}
              </span>
              <span>
                <span className="block text-lg font-semibold text-ink">{step.title}</span>
                <span className="block text-muted">{step.text}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div ref={panel} className="scroll-mt-24 overflow-hidden rounded-container border border-line bg-surface shadow-float">
        {/* The envelope edge: each step is a letter on its way. */}
        <div aria-hidden="true" className="airmail-edge h-1.5" />
        <div
          role="tabpanel"
          id="step-panel"
          aria-labelledby={`step-tab-${active}`}
          className="grid p-6 sm:p-8"
        >
        {/* Every scene shares one grid cell, so the panel keeps the tallest scene's height. */}
        {steps.map((step, i) => (
          <div
            key={step.title}
            aria-hidden={i !== active}
            className={`[grid-area:1/1] ${i === active ? "[animation:rise_300ms_ease-out]" : "invisible"}`}
          >
            {step.scene}
          </div>
        ))}
        </div>
      </div>
    </div>
  );
}

const GOAL = 100;
const PER_VISIT = 20;
const SAMPLE_CLAIM_CODES = ["CB4K9P", "RM7T2X", "NK5W8H"];

/** Interactive demo of the live loyalty card & 6-character claim-code flow; nothing here is saved. */
export function LoyaltyDemo() {
  const [points, setPoints] = useState(60);
  const [claimCode, setClaimCode] = useState<string | null>(null);
  const [codeIndex, setCodeIndex] = useState(0);
  const unlocked = points >= GOAL;

  function handleAction() {
    if (claimCode) {
      setClaimCode(null);
      setPoints(0);
      setCodeIndex((current) => (current + 1) % SAMPLE_CLAIM_CODES.length);
      return;
    }
    if (unlocked) {
      setClaimCode(SAMPLE_CLAIM_CODES[codeIndex]);
      return;
    }
    setPoints((current) => Math.min(GOAL, current + PER_VISIT));
  }

  const badgeText = claimCode ? "Code issued" : unlocked ? "Ready to claim" : "Live feature";

  return (
    <div className="rounded-[16px] bg-gradient-to-br from-reward to-reward-deep p-6 text-white shadow-float">
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold">Corner Bakery rewards</p>
        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-reward-deep">{badgeText}</span>
      </div>

      {claimCode ? (
        <div className="mt-6" aria-live="polite">
          <p className="text-sm font-medium text-white/85">Free coffee · 100 pts redeemed</p>
          <div className="mt-3 rounded-control border border-white/30 bg-white/15 px-4 py-3 text-center backdrop-blur-xs">
            <p className="text-xs uppercase tracking-wider text-white/80">Claim code</p>
            <p className="mt-1 font-mono text-3xl font-bold tracking-[0.22em] text-white">{claimCode}</p>
          </div>
          <p className="mt-3 min-h-6 text-sm text-white/95">Show this 6-character code at the counter to fulfill.</p>
        </div>
      ) : (
        <>
          <p className="mt-6 text-5xl font-semibold tabular-nums" aria-live="polite">
            {Math.min(points, GOAL)} <span className="text-lg font-medium">/ {GOAL} points</span>
          </p>
          <div className="mt-4 h-3 overflow-hidden rounded-full bg-white/25">
            <div
              className="h-full origin-left rounded-full bg-white transition-transform duration-500"
              style={{ transform: `scaleX(${Math.min(points, GOAL) / GOAL})` }}
            />
          </div>
          <p className="mt-3 min-h-6 text-sm text-white">
            {unlocked ? "Free coffee unlocked! Claim your code to redeem at the counter." : `${GOAL - points} points to a free coffee`}
          </p>
        </>
      )}

      <button
        type="button"
        onClick={handleAction}
        className="mt-5 inline-flex h-11 cursor-pointer items-center gap-2 rounded-control bg-white px-4 font-medium text-reward transition-transform hover:-translate-y-0.5 active:translate-y-0"
      >
        <Icon name={claimCode ? "check" : unlocked ? "star" : "plus"} />
        {claimCode ? "Fulfill & start new card" : unlocked ? "Claim reward code" : `Record a visit (+${PER_VISIT})`}
      </button>
    </div>
  );
}
