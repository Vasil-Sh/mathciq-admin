// Pure helpers for the Dashboard data blocks (plans, recent payments,
// retention, churn risk, attention alerts). No invented numbers: every
// value comes from /admin/stats, /admin/users, /admin/parsers or
// /admin/support-tickets.
import { api } from "@/lib/apiClient";
import { getDaysUntilExpiry, parseDate } from "@/lib/adminUtils";
import { isoDate, shortDate } from "@/lib/subscriptions";
import type { AdminUserOverview } from "@/types";

export const INACTIVE_DAYS = 14;
export const LOSS_STREAK = 5;

export const plural = (n: number, one: string, few: string, many: string) =>
  n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many;

export const initials = (name: string) => name.replace(/^@/, "").slice(0, 2).toUpperCase();

/** Telegram deep link from a stored handle ("@name", "name" or a t.me URL). */
export function telegramLink(handle?: string | null): string | null {
  const h = (handle || "").trim().replace(/^https?:\/\/t\.me\//, "").replace(/^@/, "");
  return /^[A-Za-z0-9_]{3,}$/.test(h) ? `https://t.me/${h}` : null;
}

const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const daysSince = (value: string) => { const d = parseDate(value); return d ? Math.floor((today().getTime() - d.getTime()) / 864e5) : null; };

export const PLAN_ORDER = ["pro", "basic", "trial"] as const;
export const PLAN_NAMES: Record<string, string> = { pro: "Pro", basic: "Базова", trial: "Пробний" };
export const PLAN_COLORS: Record<string, string> = { pro: "#5b8cff", basic: "#a3c0ff", trial: "#3a4253" };
export const planOf = (u: Pick<AdminUserOverview, "plan" | "priceMonth">) =>
  u.plan === "pro" || u.plan === "basic" ? u.plan : u.plan === "trial" || !Number(u.priceMonth) ? "trial" : Number(u.priceMonth) >= 600 ? "pro" : "basic";
export const isPaidPlan = (u: AdminUserOverview) => planOf(u) !== "trial";
const isActive = (u: AdminUserOverview) => u.role === "user" && getDaysUntilExpiry(u.endDate) >= 0;

/** "Pro · 600 ₴" / "Пробний" for one user. */
export function planText(u?: AdminUserOverview | null, price?: number | string): string {
  const p = u ? planOf(u) : Number(price) ? "basic" : "trial";
  const amount = Number(u?.priceMonth ?? price) || 0;
  return p === "trial" ? PLAN_NAMES.trial : `${PLAN_NAMES[p]}${amount ? ` · ${Math.round(amount).toLocaleString("uk-UA")} ₴` : ""}`;
}

export interface PlanRow { plan: string; label: string; count: number }

/** Active users by plan; the label carries the most common price of that plan. */
export function activePlans(overview: AdminUserOverview[]): PlanRow[] {
  const active = overview.filter(isActive);
  return PLAN_ORDER.map((plan) => {
    const list = active.filter((u) => planOf(u) === plan);
    const prices = new Map<number, number>();
    list.forEach((u) => { const p = Number(u.priceMonth) || 0; if (p) prices.set(p, (prices.get(p) || 0) + 1); });
    const price = [...prices.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    return { plan, label: plan === "trial" || !price ? PLAN_NAMES[plan] : `${PLAN_NAMES[plan]} · ${price.toLocaleString("uk-UA")} ₴`, count: list.length };
  }); // усі тарифи, навіть з 0 — щоб на кільці було видно всі три кола
}

/** "сьогодні" / "вчора" / "8 лист." for a YYYY-MM-DD date. */
export function relDay(value: string): string {
  const t = isoDate(today());
  const y = new Date(today()); y.setDate(y.getDate() - 1);
  if (value === t) return "сьогодні";
  if (value === isoDate(y)) return "вчора";
  return shortDate(value);
}

/** "18 хв тому" / "3 год тому" / "2 дні тому" for an ISO timestamp. */
export function ago(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "";
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return `${m} хв тому`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} год тому`;
  const d = Math.round(h / 24);
  return `${d} ${plural(d, "день", "дні", "днів")} тому`;
}

const tenure = (u: AdminUserOverview) => {
  const start = parseDate(u.startDate || u.createdAt), end = parseDate(u.endDate);
  if (!start || !end) return "";
  const months = Math.round((end.getTime() - start.getTime()) / (30.4 * 864e5));
  return months < 1 ? "з нами менше місяця" : `з нами ${months} міс.`;
};

export interface ChurnedRow { user: AdminUserOverview; ended: string; tenure: string }

/** Expired users who never extended (same rule as stats.retention.churned), latest first. */
export function churnedUsers(overview: AdminUserOverview[]): ChurnedRow[] {
  return overview
    .filter((u) => u.role === "user" && getDaysUntilExpiry(u.endDate) < 0 && getDaysUntilExpiry(u.endDate) > -999 && !(u.extensions > 0))
    .sort((a, b) => b.endDate.localeCompare(a.endDate))
    .map((user) => ({ user, ended: shortDate(user.endDate), tenure: tenure(user) }));
}

export interface RiskRow { user: AdminUserOverview; idleDays: number | null; streak: number; inactive: boolean; losing: boolean; daysLeft: number }

/** Active paid users with no bets for N+ days or M+ losses in a row (thresholds from Settings). */
export function churnRisk(overview: AdminUserOverview[], inactiveDays = INACTIVE_DAYS, lossStreak = LOSS_STREAK): RiskRow[] {
  return overview
    .filter((u) => isActive(u) && isPaidPlan(u))
    .map((user) => {
      const idleDays = daysSince(user.lastBetDate || user.startDate || user.createdAt);
      const streak = Number(user.lossStreak) || 0;
      return { user, idleDays, streak, inactive: idleDays !== null && idleDays >= inactiveDays, losing: streak >= lossStreak, daysLeft: getDaysUntilExpiry(user.endDate) };
    })
    .filter((r) => r.inactive || r.losing)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

export const idleText = (r: RiskRow) =>
  r.user.lastBetDate ? `${r.idleDays} ${plural(r.idleDays || 0, "день", "дні", "днів")} без ставок` : `${r.idleDays} ${plural(r.idleDays || 0, "день", "дні", "днів")} без жодної ставки`;
export const streakText = (n: number) => `${n} ${plural(n, "програш", "програші", "програшів")} поспіль`;

// ── Attention sources ──

export interface ParserState { name: string; open: boolean; failures: number; failures24h: number; lastFailure: string; lastSuccess?: string; paused?: boolean; pausedBy?: string; pausedAt?: string; pausedUntil?: string; askedAt?: string; week?: { day: string; ok: number; fail: number; reasons?: { message: string; n: number; first: string; last: string }[] }[]; odds?: { used: number; budget: number; calls?: Record<string, number>; accountAt?: number; refreshCost?: number; fallback?: number; scheduled: number; priced: number; matched: number; fixturesAt: string; oddsAt: string; nextOddsAt?: string; unmatched?: OddsMiss[] }; pages?: { pages: number; added: number; empty?: number; checked?: number; agreed?: number; trusted?: boolean; off?: string[]; mode?: "auto" | "on" | "off" }; pandascore?: { at: string; nextAt: string; callsThisHour: number; cs2: number; dota2: number; aliases?: number; waiting?: boolean; added: { cs2: number; dota2: number } }; cito?: { used: number; left: number; budget: number; upcoming: number; recent: number; added: number; upcomingAt: string; recentAt: string; nextAt: string }; polymarket?: { at: string; nextAt: string; cs2: number; dota2: number; priced: number; matched: number }; azuro?: { at: string; nextAt: string; cs2: number; dota2: number; priced: number; matched: number; sports?: string[] } }
/** A priced OddsPapi match that found none of ours; `ours` = our match at that time sharing one team. */
export interface OddsMiss { game: "cs2" | "dota2"; odds: { team1: string; team2: string; start: string; tournament: string; coeff1: number; coeff2: number }; ours: { team1: string; team2: string; start: string } | null }
export interface SupportTicket { id: string; username: string; subject: string; createdAt: string }

export const PARSER_NAMES: Record<string, string> = {
  hltv_scraper: "HLTV",
  tipsgg_fetch_cs2_matches: "Tips.gg · CS2",
  tipsgg_fetch_dota2_matches: "Tips.gg · Dota 2",
  liquipedia: "Liquipedia",
  oddspapi: "OddsPapi",
  cito: "Cito",
  polymarket: "Polymarket",
  pandascore: "PandaScore",
  opendota: "OpenDota",
};

/**
 * Parser health from its circuit-breaker state:
 * down = breaker open (source not answering); flaky = closed, but failed within the last 30 min
 * (retries keep it "closed" while errors keep coming — it must not read as «Працює»).
 */
export type ParserHealth = "down" | "flaky" | "ok";
export const FLAKY_WINDOW_MIN = 30;
export function parserHealth(p: ParserState, now = Date.now()): ParserHealth {
  if (p.paused) return "ok"; // зупинено вручну — це рішення адміна, а не збій: без «!» і без «Потребує уваги»
  if (p.open) return "down";
  const t = p.lastFailure ? Date.parse(p.lastFailure) : NaN;
  // a success after the failure: the parser recovered — not «зі збоями»
  const ok = p.lastSuccess ? Date.parse(p.lastSuccess) : NaN;
  if (Number.isFinite(t) && Number.isFinite(ok) && ok > t) return "ok";
  return Number.isFinite(t) && now - t < FLAKY_WINDOW_MIN * 60_000 ? "flaky" : "ok";
}
export const PARSER_ISSUE: Record<"down" | "flaky" | "idle", string> = { down: "не відповідає", flaky: "працює зі збоями", idle: "не повертає матчів" };

export async function fetchParsers(): Promise<ParserState[]> {
  return (await fetchParsersFull()).parsers;
}

/** A score Liquipedia and another source disagree on, or a match closed by PandaScore + Cito while Liquipedia was silent. */
export interface ScoreIssue { kind: "conflict" | "closed"; id: string; game: "cs2" | "dota2"; team1: string; team2: string; start: string; tournament: string; ours: string; theirs: { source: "pandascore" | "cito"; score: string }[]; at: string }

export const resolveScoreIssue = (kind: ScoreIssue["kind"], id: string) => api.delete(`/admin/score-issues/${kind}/${encodeURIComponent(id)}`);

export async function fetchParsersFull(): Promise<{ parsers: ParserState[]; scoreIssues: ScoreIssue[] }> {
  const data = await api.get<{ parsers: ParserState[]; scoreIssues?: ScoreIssue[] }>("/admin/parsers");
  return { parsers: data.parsers || [], scoreIssues: data.scoreIssues || [] };
}

export async function fetchOpenTickets(): Promise<SupportTicket[]> {
  const data = await api.get<{ tickets: SupportTicket[] }>("/admin/support-tickets?status=open");
  return data.tickets || [];
}

/** "1 рік" / "6 міс." / "14 днів" for a self-limitation period. */
export function periodLabel(days: number): string {
  if (days >= 365 && days % 365 === 0) { const y = days / 365; return `${y} ${plural(y, "рік", "роки", "років")}`; }
  if (days >= 30 && days % 30 === 0) return `${days / 30} міс.`;
  return `${days} ${plural(days, "день", "дні", "днів")}`;
}
