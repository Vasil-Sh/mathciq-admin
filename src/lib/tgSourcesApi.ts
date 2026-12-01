import { api } from "@/lib/apiClient";

export type TgStatus = "run" | "stop" | "err" | "block";
export interface TgChannel {
  handle: string; title: string | null; subscribers: number | null; game: "cs2" | "dota2" | "both"; isTest: boolean; paused: boolean; addedBy: string | null;
  lastPostAt: string | null; checkedAt: string | null; error: string | null; status: TgStatus;
  /** A private channel (handle «priv-<id>») read through our Telegram account: its invite hash. */
  invite?: string | null;
  /** Skill: CLV (its odds against the closing odds), its best / worst kind of bet, whom it copies. */
  /** Whether its tips go into the predictor's chance (20+ settled, ROI > 0) — and why not; «weak»: cut out on its own (−20 % on 50+, CLV < 0). */
  predictor?: { on: boolean; why: string | null; weak?: boolean };
  skill?: { clv: { avg: number; n: number; better?: number } | null; avgOdds?: number | null; best: { kind: string; n: number; roi: number } | null; worst: { kind: string; n: number; roi: number } | null; copies: { from: string; n: number } | null };
  /** The bookmakers its slips come from, most used first. */
  bookmakers?: string[];
  /** The currency of its slips set by the admin (a site's coins are roubles); null = as read. */
  currency?: string | null;
  /** Paused by the server (silent for 14 days) and failed reads in a row. */
  autoPaused?: string | null; fails?: number;
  posts7d: number; tips7d: number; unknown7d: number; recognized: number | null; settled: number; wins: number; winrate: number | null; roi: number | null; pending: number;
  users: string[]; days: number[];
  /** Saved posts still waiting to be read again (screenshots, a new reader). */
  rereading?: number;
  /** A running re-read / first read of a new channel: posts to read and read so far. */
  progress?: { total: number; done: number; kind: "reread" | "add" | "collect" | "archive" } | null;
  /** Real money from the bet slips, per currency (won → paid − staked, lost → −staked). */
  money?: { currency: string; profit: number; staked: number; bets: number; won?: number; lost?: number; wins?: number; losses?: number; open?: number; openBets?: number; profitUsd?: number | null; stakedUsd?: number | null; roi?: number | null; moneyWinrate?: number | null; biggest?: number | null }[];
  /** A high winrate (55%+) while the money is in the red — a few big stakes lost. */
  moneyWarn?: { winrate: number; profitUsd: number; currency?: string; profit?: number; biggest?: number | null; moneyWinrate?: number | null } | null;
  /** The 7 days of `days` by kind (the day sheet). */
  daysDetail?: { tips: number; unknown: number; info: number; repeats: number }[];
  /** All time: posts by kind, tips settled at 100 on the odds (profit in those units). */
  all?: { posts: number; tips: number; unknown: number; other: number; repeats: number; won: number; lost: number; pending: number; recognized: number | null; winrate: number | null; profit: number | null; roi: number | null; firstAt: string | null;
    ours?: { won: number; lost: number; roi: number | null; onlyOurs: number }; confirmed?: number; mismatches?: number; honesty?: number | null;
    live?: number; liveWon?: number; liveLost?: number; deleted?: number; edited?: number; deletedLost?: number; oddsHigh?: number;
    week?: { won: number; lost: number; roi: number | null; moneyRoi?: number | null } };
}
export interface TgList {
  channels: TgChannel[]; invites: { name: string; link: string; who: string[] }[]; days: string[];
  totals: { channels: number; running: number; posts24h: number; tips24h: number; recognized: number | null; unknown7d: number; queue?: number; settled30d: number; winrate30d: number | null; pending: number };
  /** How posts are read: the AI model (GEMINI_API_KEY on the server) or OCR, and how it went since the server started. */
  alerts?: { unknown: number; mismatches: number };
  /** The best channel of the last 7 days (ROI, ≥ 3 settled tips). */
  best?: { handle: string; title: string | null; roi: number; moneyRoi?: number | null; won: number; lost: number } | null;
  reader?: { ai: boolean; model: string | null; quota?: { used: number; limit: number; day: string; byModel: Record<string, number> };
    readers?: { id: string; label: string; model: string; hasKey: boolean; keyName: string; today: number; limit?: number | null; limitGuess?: boolean; ok: number; failed: number; restUntil: string | null; lastError: string | null; read30?: number; wrong30?: number; accuracy?: number | null }[];
    /** Requests not spent since the server started: by rules, a channel's template, a slip read before, posts read in one request. */
    saved?: { rules: number; template: number; cache: number; batch: number; slip?: number; caption?: number; since: string };
    /** The reference check: the posts the admin sorted, read again by every reader. */
    golden?: { at?: string; posts?: number; readers?: { id: string; label: string; ok: number; total: number; skipped: number; misses: string[] }[]; running: boolean; done: number; total: number }; aiCalls: number; aiFailed: number; aiError: string | null; ocrImages: number; ocrFailed: number; ocrAvgMs: number | null; ocrError: string | null };
  night: boolean; nextAt: string | null;
  /** Our Telegram account for private channels (TG_API_ID, TG_API_HASH, TG_SESSION on the server). */
  account?: { enabled: boolean; connectedAt: string | null; error: string | null };
  /** t.me limits our requests: the pause until (null when none), how often since the start. */
  tme?: { limitedUntil: string | null; limitedCount: number; lastStatus: number | null };
  /** «Сумнівно»: how many are open, and the «Перечитати сумнівні» run. */
  doubts?: { open: number; running: boolean; done: number; total: number };
  /** Readers over the last 7 days: posts read, corrected by the admin (or found wrong in a check), not read at all. */
  accuracy?: { posts: number; wrong: number; missed: number; checked: number; checkedOk: number; percent: number | null; checkedPercent: number | null;
    readers: { id: string; label: string; posts: number; wrong: number; missed: number; checked: number; percent: number | null }[] } | null;
}
export interface TgPost {
  handle: string; postId: number; postedAt: string; text: string; kind: "bet" | "other" | "unknown"; reason: string | null; game: string | null;
  matchId: string | null; team1: string | null; team2: string | null; market: string | null; pick: string | null; odds: number | null; result: "Win" | "Loss" | "Void" | null; score: string | null; fixedBy: string | null; title?: string | null;
  /** What the slip on the screenshot shows and the money on it. */
  slip?: string | null; stake?: number | null; currency?: string | null; payout?: number | null;
  /** Our own check: the result by our scores, who settled it, the channel's claim disproved, placed after the start, deleted / edited by the channel. */
  ourOdds?: number | null; oddsHigh?: boolean; claim?: { won?: number | null; total?: number | null; period?: string | null } | null;
  ourResult?: "Win" | "Loss" | null; settledBy?: "ours" | "slip" | "admin" | null; mismatch?: boolean; isLive?: boolean; deletedAt?: string | null; editedAt?: string | null;
  legs?: { team1: string; team2: string; market: string; pick: string | null; odds: number | null; result?: "Win" | "Loss" | null }[] | null;
  /** The match of our feed now: live / upcoming with its score. */
  live?: { status: string; score1: number | null; score2: number | null; start: string };
  /** Screenshots of the post (t.me CDN) and the text OCR read on them. */
  photos?: string[]; ocr?: string | null;
  /** How it was read: ai, ocr, slip (a slip OCR read in full), caption (the tip from the caption), template, rules, cache. */
  readBy?: string | null;
  /** One more bet of the post #partOf (an album of slips, several bet lines). */
  partOf?: number | null;
  /** Why the saved tip is doubtful (the caption, the slip or the money say something else). */
  doubt?: string | null;
  bookmaker?: string | null;
  /** The bookmaker's id of the bet on the slip, and the series score when the tip was posted during the match. */
  slipId?: string | null; liveScore?: string | null;
  /** In the queue: what to pick in one tap — a match of the team the post names, or one of two readers' readings (the fix to send). */
  suggest?: { label: string; sub: string; dim?: boolean; fix: { kind: "bet"; matchId: string; market: "Match Winner" | "Total" | "Handicap" | "Map" | "MapHandicap" | "MapTotal"; side?: 1 | 2; line?: number; over?: boolean; map?: number; odds?: number | null } }[];
  /** This post replies to the post #replyTo of the channel. */
  replyTo?: number | null;
}
export interface TgMatch { id: string; game: "cs2" | "dota2"; team1: string; team2: string; start: string; status?: string }
export type TgPreview = { ok: true; handle: string; title: string | null; subscribers: number | null; posts: number; tipLike: number; recognized: number; exists: boolean; private?: boolean; joined?: boolean } | { ok: false; error: string };

export const fetchTgSources = () => api.get<TgList>("/admin/tg-sources");
export const fetchTgPosts = (handle: string) => api.get<{ posts: TgPost[] }>(`/admin/tg-sources/${encodeURIComponent(handle)}/posts`).then((r) => r.posts);
export const fetchTgSample = () => api.get<{ posts: TgPost[] }>("/admin/tg-posts/sample").then((r) => r.posts);
export const checkTgPost = (handle: string, postId: number, ok: boolean) => api.post<{ ok: true }>(`/admin/tg-posts/${encodeURIComponent(handle)}/${postId}/check`, { ok });
export const fetchTgUnrecognized = () => api.get<{ posts: TgPost[] }>("/admin/tg-posts/unrecognized").then((r) => r.posts);
export const fetchTgMatches = (q: string) => api.get<{ matches: TgMatch[] }>(`/admin/tg-posts/matches?q=${encodeURIComponent(q)}`).then((r) => r.matches);
export const previewTgChannel = (link: string) => api.post<TgPreview>("/admin/tg-sources/preview", { link });
export const addTgChannel = (link: string, game: string, test: boolean) => api.post<{ ok: true; handle: string; added?: number; started?: boolean }>("/admin/tg-sources", { link, game, test });
export const addTgExtra = (handle: string, postId: number) => api.post<{ ok: true; postId: number }>(`/admin/tg-posts/${encodeURIComponent(handle)}/${postId}/extra`, {});
export const setTgCurrency = (handle: string, currency: string | null) => api.post<{ ok: true }>(`/admin/tg-sources/${encodeURIComponent(handle)}/currency`, { currency });
export const setTgPublic = (handle: string, shown: boolean) => api.post<{ ok: true }>(`/admin/tg-sources/${encodeURIComponent(handle)}/public`, { shown });
export const pauseTgChannel = (handle: string, paused: boolean) => api.post<{ ok: true }>(`/admin/tg-sources/${encodeURIComponent(handle)}/pause`, { paused });
export const refreshTgChannel = (handle: string) => api.post<{ ok: true; added?: number }>(`/admin/tg-sources/${encodeURIComponent(handle)}/refresh`);
export const rereadTgChannel = (handle: string) => api.post<{ ok: true; posts: number }>(`/admin/tg-sources/${encodeURIComponent(handle)}/reread`);
export const resolveTgPost = (handle: string, postId: number, who: "channel" | "ours") => api.post<{ ok: true }>(`/admin/tg-posts/${encodeURIComponent(handle)}/${postId}/resolve`, { who });
export const archiveTgChannel = (handle: string, pages = 5) => api.post<{ ok: true; pages: number }>(`/admin/tg-sources/${encodeURIComponent(handle)}/archive`, { pages });
export interface TgStats {
  /** «Профіль каналу»: tips by the hour (Kyiv), the usual and the biggest stake, the losses on odds 2.5+ and the ROI without them. */
  profile?: { hours: number[]; usualStake: number | null; biggestStake: number | null; currency: string | null; risky: { n: number; won: number; losses: number; riskyLosses: number; roiWithout: number | null } };
  /** The channel's money slip by slip in its main currency: the balance after each settled slip. */
  money?: { currency: string; points: { postId?: number; at: string; balance: number; big?: boolean }[] } | null;
  /** Stakes: the usual (median), the big ones (5×+), the biggest, the worst loss, the money winrate, and the winrate-vs-money warning. */
  risk?: { usual: number | null; total: number; big: { postId: number; stake: number; result: string; profit: number }[]; biggest: { postId: number; stake: number; result: string; profit: number }; worst: { postId: number; stake: number; result: string; profit: number } | null; moneyWinrate: number | null; warn: boolean } | null;
  chart: { day: string; claimed: number; ours: number }[];
  byGame: { name: string; won: number; lost: number; winrate: number; roi: number | null }[];
  byMarket: { name: string; won: number; lost: number; winrate: number; roi: number | null }[];
  /** By the odds band, the tournament's tier and weekdays / the weekend. */
  byOdds?: { name: string; won: number; lost: number; winrate: number; roi: number | null }[];
  byTier?: { name: string; won: number; lost: number; winrate: number; roi: number | null }[];
  byWeekday?: { name: string; won: number; lost: number; winrate: number; roi: number | null }[];
  /** What the channel does with lost tips; score — 100 minus their share of the settled tips (null on fewer than 5). */
  honesty?: { deletedAfterLoss: number; editedAfterLoss: number; claimedWin: number; notClosed: number; score: number | null };
  /** The tips' odds against the price just before the match: the mean gain in %, the share at a better price. */
  clv?: { n: number; avg: number; better: number } | null;
  streaks: { best: number; worst: number; current: number };
  /** The stake after a lost slip against the one after a won slip; chasing — 30%+ more after a loss. */
  /** Newest first, the current month always there: tips, winrate, ROI (1 unit a tip), the slips' money in the main currency. */
  months?: { month: string; won: number; lost: number; winrate: number | null; roi: number | null; money: number | null; slips: number; moneyRoi: number | null }[];
  chase?: { afterLoss: number; afterWin: number; nLoss: number; nWin: number; rise: number; chasing: boolean } | null;
  summaries: { at: string; period: string | null; claimed: { won: number | null; total: number | null }; ours: { won: number; total: number } }[];
}
export const fetchTgStats = (handle: string) => api.get<TgStats>(`/admin/tg-sources/${encodeURIComponent(handle)}/stats`);
export const runTgGolden = () => api.post<{ ok: true; running: boolean }>("/admin/tg-sources/golden");
export interface TgSlip { postId: number; postedAt: string; kind: string; reason: string | null; result: "Win" | "Loss" | "Void" | null; slip: string | null; stake: number | null; currency: string | null; payout: number | null; odds: number | null; team1: string | null; team2: string | null; pick: string | null; market: string | null; readBy: string | null; counted: boolean; profit: number | null; why: string | null; /** A tip without a sum: in the winrate, not in the money. */ noStake?: boolean }
export const fetchTgSlips = (handle: string) => api.get<{ slips: TgSlip[] }>(`/admin/tg-sources/${encodeURIComponent(handle)}/slips`).then((r) => r.slips);
/** The posts' search and filter: text, result, bookmaker, the stake, the game. */
export interface TgPostQuery { q?: string; result?: "Win" | "Loss" | "open" | "Void"; book?: string; stake?: "with" | "without" | "big"; game?: "cs2" | "dota2" }
const qsOf = (x?: TgPostQuery) => Object.entries(x || {}).filter(([, v]) => v).map(([k, v]) => `&${k}=${encodeURIComponent(String(v))}`).join("");
export const fetchTgPostsPage = (handle: string, filter: string, before?: string, query?: TgPostQuery) => api.get<{ posts: TgPost[]; more?: boolean }>(`/admin/tg-sources/${encodeURIComponent(handle)}/posts?filter=${filter}${before ? `&before=${encodeURIComponent(before)}` : ""}${qsOf(query)}`);
/** The channel's posts (the same search and filter) as a CSV file for Excel / Google Sheets. */
export const exportTgCsv = (handle: string, query?: TgPostQuery) => api.download(`/admin/tg-sources/${encodeURIComponent(handle)}/export.csv?x=1${qsOf(query)}`);
export const rereadTgPost = (handle: string, postId: number) => api.post<{ ok: true }>(`/admin/tg-posts/${encodeURIComponent(handle)}/${postId}/reread`);
export const bulkTgInfo = (items: { handle: string; postId: number }[]) => api.post<{ ok: true; n: number }>("/admin/tg-posts/bulk", { items });
export interface TgCandidateCh { handle: string; seenIn: string[]; mentions: number; lastAt: string }
export const fetchTgCandidates = () => api.get<{ candidates: TgCandidateCh[] }>("/admin/tg-sources/candidates").then((r) => r.candidates);
export const dismissTgCandidate = (h: string) => api.delete(`/admin/tg-sources/candidates/${encodeURIComponent(h)}`);
export const rereadTgDoubtful = () => api.post<{ ok: true }>("/admin/tg-posts/reread-doubtful");
export const deleteTgChannel = (handle: string) => api.delete<{ ok: true }>(`/admin/tg-sources/${encodeURIComponent(handle)}`);
export const fixTgPost = (handle: string, postId: number, body: { kind: "other"; reason?: "Повтор" | "Опитування" | "Підсумок" | "Повернення" | null } | { kind: "bet"; matchId: string; market: "Match Winner" | "Total" | "Handicap" | "Map" | "MapHandicap" | "MapTotal"; side?: 1 | 2; line?: number; over?: boolean; map?: number; odds?: number | null; remember?: boolean; result?: "auto" | "pending" | "Win" | "Loss" | "Void"; stake?: number | null; currency?: string | null }) =>
  api.post<{ ok: true }>(`/admin/tg-posts/${encodeURIComponent(handle)}/${postId}`, body);

/** «Хто в кого копіює»: one channel posts the same bet later than another (3+ times). */
export interface TgCopies { edges: { copier: string; copierTitle: string; src: string; srcTitle: string; n: number; mins: number; share: number }[]; sources: { handle: string; title: string; for: number }[]; copiers: { handle: string; title: string }[] }
export const fetchTgCopies = () => api.get<TgCopies>("/admin/tg-sources/copies");
