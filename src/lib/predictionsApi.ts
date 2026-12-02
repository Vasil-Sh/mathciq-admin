import { api, getApiBase } from "@/lib/apiClient";
import { absLogo } from "@/lib/matchesModel";

export type Verdict = "value" | "safe" | "skip" | "none";
/** One bet on the match: our chance, its price (if any), the edge (p × c − 1). */
export interface Market { key: string; label: string; sub: string; pick: 1 | 2 | null; p: number; c: number | null; src: string | null; edge: number | null }
export interface Prediction {
  matchId: string; game: "cs2" | "dota2"; team1: string; team2: string; start: string; type: string | null; tier: string | null; tournament: string | null;
  logo1: string | null; logo2: string | null;
  /** Our chance for team 1 (0–1); the first one we gave; each source's chance for team 1. */
  p1: number; firstP1: number; elo: number | null; rank: number | null; market: number | null; pm: number | null; tg: number | null;
  /** The match win prices: the bookmakers' («book»), Azuro's or Polymarket's («pm»); the first ones we saw. */
  coeff1: number | null; coeff2: number | null; priceSrc: "book" | "azuro" | "pm" | null; open1: number | null; open2: number | null;
  verdict: Verdict; side: 1 | 2 | null; edge: number | null; flags: string[];
  /** Every bet on the match and the best one; trust 1–5, the ± range; the stake (% of the bank and the sum). */
  markets: Market[]; best: Market | null; conf: number | null; range: number | null; stakePct: number | null; stake: number | null;
  /** The price when we first recommended it and the last one before the start (CLV). */
  tipCoeff: number | null; closeCoeff: number | null;
  /** A match being played: the maps' score, the map now played, our chance now. */
  live?: { score1: number; score2: number; map: number; p1: number } | null;
}
export interface Risk { bank: number; currency?: "UAH" | "USD"; kelly: number; maxPct: number; minEdge: number; minConf: number; perDay: number; noBo1: boolean; noAgainstMove: boolean }
export interface PredictionsReport {
  upcoming: Prediction[];
  settled: number;
  brier: number | null; brierMarket: number | null;
  calibration: { from: number; to: number; n: number; said: number | null; won: number | null }[];
  byVerdict: Partial<Record<"value" | "safe", { n: number; won: number; winrate: number | null; roi: number | null }>>;
  clv: { n: number; better: number; avg: number } | null;
  misses: { unlucky: number; wrong: number };
  last: { matchId: string; team1: string; team2: string; start: string; label: string | null; verdict: string | null; coeff: number | null; close: number | null; won: boolean | null }[];
  risk: Risk;
  /** The Telegram channels as a source: their agreement against the market, their chance's Brier against the market's, their weight. */
  channels?: { agreement: { n: number; won: number; market: number | null } | null; brier: { n: number; tg: number; market: number } | null; weight: number };
  weights: Record<"market" | "elo" | "rank" | "pm" | "tg", number>; learned: boolean;
}
export interface PredictionDetail {
  matchId: string;
  /** Each map: both teams' win rate and games (3 months), the likely veto («пік NAVI», «бан G2», «вирішальна»), team one's chance there. */
  maps: { map: string; a: number | null; aN: number; b: number | null; bN: number; tag?: string | null; p?: number | null }[];
  likely?: string[];
  form: { a: ("W" | "L")[]; b: ("W" | "L")[] };
  tired: { a: boolean; b: boolean };
  roster?: { a: string | null; b: string | null };
  patch?: { name: string; fresh: boolean } | null;
  /** The Telegram channels' tips on the match (the good ones first) and whether 3+ good ones agree, with how often that came in. */
  tg?: { channels: { handle: string; title: string; postId: number; at: string; market: string; pick: string | null; odds: number | null; side: 0 | 1 | 2; roi: number | null; clv: number | null; n: number; good: boolean }[];
    agreement: { side: 1 | 2; n: number; of: number; rate: { n: number; won: number } } | null } | null;
}
/** The long history: OpenDota (Dota 2), Liquipedia (CS2), transfers, the Dota patch. */
export interface ArchiveStatus {
  dota2: { matches: number; oldest: string | null; done: boolean; error: string | null };
  cs2: { matches: number; oldest: string | null; withMaps: number; tournaments: number; total: number; error: string | null };
  transfers30d: number; patch: { name: string; date: number | null } | null; running: boolean; lastAt: number | null;
}
const API_BASE = getApiBase();
export const fetchPredictions = async () => {
  const r = await api.get<PredictionsReport>("/admin/predictions");
  return { ...r, upcoming: r.upcoming.map((p) => ({ ...p, markets: p.markets || [], logo1: absLogo(p.logo1, API_BASE), logo2: absLogo(p.logo2, API_BASE) })) };
};
export const fetchPrediction = (id: string) => api.get<PredictionDetail>(`/admin/predictions/${encodeURIComponent(id)}`);
export const saveRisk = (r: Partial<Risk>) => api.put<Risk>("/admin/predictions/risk", r);
export const fetchArchive = () => api.get<ArchiveStatus>("/admin/predictions/archive");
export const runArchive = () => api.post<{ ok: boolean }>("/admin/predictions/archive", {});

/** «Мої ставки»: the admin's own bets, apart from the predictor's advice. */
export interface MyLeg { matchId: string; game: string; team1: string; team2: string; start: string | null; key: string; label: string; odds: number; closeOdds: number | null; result: "Win" | "Loss" | null }
export interface MyBet { id: number; matchId: string; game: string; team1: string; team2: string; start: string | null; key: string; label: string; odds: number; stake: number; currency: string; advised: boolean; closeOdds: number | null; result: "Win" | "Loss" | null; legs?: MyLeg[] | null }
export interface MySum { n: number; won: number; lost: number; open: number; openStake: number; profit: number; staked: number; roi: number | null; clv: number | null; clvN: number }
export interface MyBets { bets: MyBet[]; start: number; currency: string; bank: number; all: MySum; advised: MySum; own: MySum }
export const fetchMyBets = () => api.get<MyBets>("/admin/my-bets");
export const addMyBet = (b: { matchId?: string; key?: string; odds?: number; stake: number; legs?: { matchId: string; key: string; odds: number }[] }) => api.post<MyBet>("/admin/my-bets", b);
export const saveMyBank = (b: { bank: number; currency: "UAH" | "USD" }) => api.put<{ bank: number; currency: "UAH" | "USD" }>("/admin/my-bank", b);
export const deleteMyBet = (id: number) => api.delete<{ ok: true }>(`/admin/my-bets/${id}`);

/** «Тижневий звіт». */
export interface Weekly {
  from: string; to: string;
  mine: MySum & { currency: string };
  predictor: { matches: number; favourite: number | null; brier: number | null; tips: { won: number; lost: number; roi: number | null }; clv: number | null; best: { kind: string; won: number; lost: number; roi: number } | null; worst: { kind: string; won: number; lost: number; roi: number } | null };
  channels: { handle: string; title: string; won: number; lost: number; roi: number | null; clv: number | null; inPredictor: boolean }[];
  reading: { posts: number; checked: number; right: number | null; fixed: number; topFix: string | null; mismatches: number; mismatchesOpen: number };
}
export const fetchWeekly = (w: number) => api.get<Weekly>(`/admin/weekly?w=${w}`);
