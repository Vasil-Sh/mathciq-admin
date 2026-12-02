import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Check, Filter, Layers, LayoutGrid, List, Pencil, Plus, RefreshCw, ShieldCheck, Target, Trash2, TrendingUp, X } from "lucide-react";
import { toast } from "sonner";
import PillTrack from "@/components/PillTrack";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useOnline } from "@/hooks/useMediaOnline";
import { plural } from "@/lib/dashboardInsights";
import { addMyBet, deleteMyBet, saveMyBank, fetchArchive, fetchMyBets, fetchPrediction, fetchPredictions, runArchive, saveRisk, type ArchiveStatus, type MyBets, type MySum, type Market, type Prediction, type PredictionDetail, type PredictionsReport, type Risk } from "@/lib/predictionsApi";
import "@/styles/v3-predictor.css";

// «Предиктор» (design: the «Предиктор» page of the canvas) — for each match the best bet among all of them, how sure, how much;
// the learning and the prices as two tiles; the sections as on «Матчі»; days, the game filter and list / cards; the report; the risk limits.
type Tab = "value" | "safe" | "all" | "mine" | "report";
type Day = "today" | "tomorrow" | "later";
const LEARN_AFTER = 100;
const VIEW_KEY = "v3-pr-view";
const pc = (v: number | null | undefined) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const kf = (v: number | null | undefined) => (v == null ? "—" : v.toFixed(2).replace(".", ","));
const sg = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v * 100))}%`;
const kyiv = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Europe/Kyiv" });
const hm = (iso: string) => new Date(iso).toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Kyiv" });
const dayOf = (iso: string): Day => { const d = kyiv(new Date(iso)), t = kyiv(new Date()), tm = kyiv(new Date(Date.now() + 86_400_000)); return d === t ? "today" : d === tm ? "tomorrow" : "later"; };
const DAY_LABEL: Record<Day, string> = { today: "Сьогодні", tomorrow: "Завтра", later: "Далі" };
const VERDICT: Record<Prediction["verdict"], [string, string]> = { value: ["Вигідний", "is-value"], safe: ["Надійний", "is-safe"], skip: ["Пропустити", "is-skip"], none: ["Немає кф", "is-none"] };
const GAME = (g: string) => (g === "dota2" ? "Dota 2" : "CS2");

function Logo({ src, name, big }: { src: string | null; name: string; big?: boolean }) {
  const [bad, setBad] = useState(false);
  return src && !bad ? <img className={`v3-pr-logo${big ? " is-big" : ""}`} src={src} alt="" loading="lazy" onError={() => setBad(true)} />
    : <span className={`v3-pr-logo is-ini${big ? " is-big" : ""}`} aria-hidden="true">{name.slice(0, 2).toUpperCase()}</span>;
}

/** A row of the list: time and game, both teams with our chance, the verdict and the best bet. */
function Row({ p, onOpen }: { p: Prediction; onOpen: () => void }) {
  const [vl, vc] = VERDICT[p.verdict], b = p.best, side = b?.pick ?? null;
  return (
    <button type="button" className="v3-pr-row" onClick={onOpen}>
      <span className="v3-pr-time"><b>{hm(p.start)}</b><small>{GAME(p.game)}</small></span>
      <span className="v3-pr-teams">
        <span className={side === 1 ? "is-pick" : ""}><Logo src={p.logo1} name={p.team1} /><em>{p.team1}</em></span><b className="is-t1">{pc(p.p1)}</b>
        <span className={side === 2 ? "is-pick" : ""}><Logo src={p.logo2} name={p.team2} /><em>{p.team2}</em></span><b className="is-t2">{pc(1 - p.p1)}</b>
      </span>
      <span className="v3-pr-vcol"><span className={`v3-pr-v ${vc}`}>{vl}</span>{b?.edge != null && p.verdict !== "none" && <small className={b.edge >= 0 ? "is-ok" : "is-bad"}>{sg(b.edge)}</small>}</span>
      {b && b.c != null && p.verdict !== "none" && <span className={`v3-pr-best ${vc}`}><Target size={13} strokeWidth={2.2} aria-hidden="true" /><span><b>{b.label}</b> · кф {kf(b.c)}</span></span>}
    </button>
  );
}

/** A card of the cards view: verdict and game, the chance between the logos, the best bet and its edge. */
/** The likeliest series score from the map chance: BO3 → 2:0 / 2:1 / 1:2 / 0:2; BO1 → 1:0 / 0:1; otherwise the favourite's side. */
function likelyScore(p: Prediction): string {
  const m = (k: string) => p.markets.find((x) => x.key === k)?.p;
  const w1 = m("win1") ?? p.p1, a20 = m("m2-0:1"), b20 = m("m2-0:2");
  if (a20 != null && b20 != null) {
    const opts: [string, number][] = [["2 : 0", a20], ["2 : 1", w1 - a20], ["1 : 2", 1 - w1 - b20], ["0 : 2", b20]];
    return opts.sort((x, y) => y[1] - x[1])[0][0];
  }
  const bo = Number(/BO(\d)/i.exec(p.type || "")?.[1] || 0);
  if (bo === 3 || bo === 5) {
    // one-map chance q that gives the series chance w1 (BO3: q²(3−2q)), then the likeliest final score
    const need = (bo + 1) / 2, series = (q: number) => { let t = 0; for (let k = 0; k < need; k++) t += binom(need - 1 + k, k) * q ** need * (1 - q) ** k; return t; };
    let lo = 0, hi = 1;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (series(mid) < w1) lo = mid; else hi = mid; }
    const q = (lo + hi) / 2, opts: [string, number][] = [];
    for (let k = 0; k < need; k++) { opts.push([`${need} : ${k}`, binom(need - 1 + k, k) * q ** need * (1 - q) ** k]); opts.push([`${k} : ${need}`, binom(need - 1 + k, k) * (1 - q) ** need * q ** k]); }
    // a tie goes to the closer score (2:1 rather than 2:0) on the favourite's side
    return opts.sort((x, y) => y[1] - x[1] || (w1 >= 0.5 ? x[0].localeCompare(y[0]) : y[0].localeCompare(x[0])))[0][0];
  }
  return w1 >= 0.5 ? "1 : 0" : "0 : 1";
}
const binom = (n: number, k: number) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; };
/** Team one's and team two's chance as on «Ставки»: green and red parts with the % at both ends. */
function Split({ p1, big }: { p1: number; big?: boolean }) {
  const a = Math.round(p1 * 100);
  return <span className={`v3-pr-wl${big ? " is-big" : ""}`} aria-label={`${a}% проти ${100 - a}%`}><small className="is-w">{a}%</small><span className="v3-pr-wlb">{a > 0 && <span style={{ width: `${a}%` }} />}{a < 100 && <i />}</span><small className="is-l">{100 - a}%</small></span>;
}

function Tile({ p, onOpen }: { p: Prediction; onOpen: () => void }) {
  const [vl, vc] = VERDICT[p.verdict], b = p.best, side = b?.pick ?? null;
  return (
    <button type="button" className="v3-pr-tile" onClick={onOpen}>
      <span className="v3-pr-tile-top"><span className={`v3-pr-v ${vc}`}>{vl}</span><span className={`v3-pr-game is-${p.game}`}>{GAME(p.game)}</span></span>
      <small className="v3-pr-tile-meta">{DAY_LABEL[dayOf(p.start)].toLowerCase()} {hm(p.start)}{p.type ? ` · ${p.type}` : ""}</small>
      <span className="v3-pr-tile-mid"><Logo src={p.logo1} name={p.team1} big /><span className="v3-pr-tile-score"><b>{likelyScore(p)}</b><small>прогноз</small></span><Logo src={p.logo2} name={p.team2} big /></span>
      <span className="v3-pr-tile-names"><em className={side === 1 ? "is-pick" : ""}>{p.team1}</em><em className={side === 2 ? "is-pick" : ""}>{p.team2}</em></span>
      <Split p1={p.p1} />
      {b && b.c != null && p.verdict !== "none" ? <span className="v3-pr-tile-foot"><small><b>{b.label.replace(` ${p.team1}`, "").replace(` ${p.team2}`, "")}</b> · {kf(b.c)}</small>{b.edge != null && <strong className={b.edge >= 0 ? "is-ok" : "is-bad"}>{sg(b.edge)}</strong>}</span>
        : <span className="v3-pr-tile-foot"><small>кф ще немає</small></span>}
    </button>
  );
}

const TG_COLORS = ["#2aa3e0", "#7c3aed", "#e5484d", "#f97316", "#0ea5e9", "#1f9d55", "#334155"];
/** A channel's bet in a few words: «Перемога NAVI», «Карта 2 · NAVI», «Фора NAVI −1,5», «Тотал більше 2,5». */
const tgMarket = (m: string, pick: string | null) => {
  const x = /^Map (\d) Winner/.exec(m), h = /^Handicap ([+-][\d.]+)/.exec(m), t = /^Total Maps (Over|Under) ([\d.]+)/.exec(m);
  const n = (v: string) => v.replace("-", "−").replace(".", ",");
  return m === "Match Winner" ? `Перемога ${pick || ""}` : x ? `Карта ${x[1]} · ${pick || ""}` : h ? `Фора ${pick || ""} ${n(h[1])}` : t ? `Тотал ${t[1] === "Over" ? "більше" : "менше"} ${n(t[2])}` : `${m}${pick ? ` · ${pick}` : ""}`;
};
/** «40 хв тому», «за 2 год» — when the channel posted it. */
const ago = (at: string) => { const m = Math.round((Date.now() - Date.parse(at)) / 60_000); return m < 60 ? `${Math.max(1, m)} хв тому` : m < 48 * 60 ? `${Math.round(m / 60)} год тому` : `${Math.round(m / 1440)} дн тому`; };
const WHY_SRC: [keyof Pick<Prediction, "market" | "elo" | "rank" | "pm" | "tg">, string, number][] = [["market", "Букмекери", 0], ["elo", "Форма (Elo)", 1], ["rank", "Рейтинг", 2], ["pm", "Polymarket", 3], ["tg", "Telegram-канали", 4]];

/** The match sheet: the best decision; trust, range and stake; every bet; maps; context; where the chance comes from. */
function MatchSheet({ p, report, onClose }: { p: Prediction | null; report: PredictionsReport | null; onClose: () => void }) {
  const [d, setD] = useState<PredictionDetail | null>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => { setD(null); if (p) fetchPrediction(p.matchId).then(setD).catch(() => setD(null)); }, [p?.matchId]);
  if (!p) return null;
  const b = p.best, [vl, vc] = VERDICT[p.verdict], w = report?.weights;
  const wKey: Record<string, keyof NonNullable<typeof w>> = { market: "market", elo: "elo", rank: "rank", pm: "pm", tg: "tg" };
  const sorted = [...p.markets].sort((x, y) => (y.edge ?? -9) - (x.edge ?? -9));
  const move = (o: number | null, c: number | null) => o && c && Math.abs(c / o - 1) >= 0.03 ? `${kf(o)} → ${kf(c)}` : null;
  const mv1 = move(p.open1, p.coeff1), mv2 = move(p.open2, p.coeff2);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="v3-sheet v3-pay-sheet v3-pr-sheet">
        <DialogTitle className="sr-only">{p.team1} — {p.team2}</DialogTitle>
        <DialogDescription className="v3-pr-sheet-meta">{DAY_LABEL[dayOf(p.start)]} {hm(p.start)} · {GAME(p.game)}{p.type ? ` · ${p.type}` : ""}{p.tier ? ` · тір ${p.tier}` : ""}{p.tournament ? ` · ${p.tournament}` : ""}</DialogDescription>
        <div className="v3-pr-hero">
          <div className="v3-pr-hero-row">
            <span className={b?.pick === 1 ? "is-pick" : ""}><Logo src={p.logo1} name={p.team1} big /><b>{p.team1}</b>{d?.form.a.length ? <small>{d.form.a.map((x) => (x === "W" ? "В" : "П")).join("")}</small> : null}</span>
            <span className="v3-pr-hero-p"><b>{likelyScore(p)}</b><small>прогноз</small></span>
            <span className={b?.pick === 2 ? "is-pick" : ""}><Logo src={p.logo2} name={p.team2} big /><b>{p.team2}</b>{d?.form.b.length ? <small>{d.form.b.map((x) => (x === "W" ? "В" : "П")).join("")}</small> : null}</span>
          </div>
          <Split p1={p.p1} big />
          {b && b.c != null && p.verdict !== "none" ? (
            <div className={`v3-pr-verdict ${vc}`}><span><b>{p.verdict === "value" || p.verdict === "safe" ? `${vl}: ` : "Найкраще з є: "}{b.label} за кф {kf(b.c)}.</b> {p.verdict === "skip" ? p.flags.slice(-2).join(", ") || "перевага замала" : `Наш шанс ${pc(b.p)}, у кф закладено ${pc(1 / b.c)}.`}</span>{b.edge != null && <strong>{sg(b.edge)}</strong>}</div>
          ) : <div className="v3-pr-verdict is-none"><span>Коефіцієнтів ще немає — шанс записано, щоб модель вчилась на результаті.</span></div>}
          <div className="v3-pr-meta3">
            <div><small>Довіра</small><span className="v3-pr-dots" aria-label={`${p.conf ?? 0} з 5`}>{[0, 1, 2, 3, 4].map((i) => <i key={i} className={i < (p.conf ?? 0) ? "is-on" : ""} />)}</span><small>{p.conf ?? "—"} з 5</small></div>
            <div><small>Точність</small><b>{p.range != null ? `± ${Math.round(p.range * 100)}%` : "—"}</b>{p.range != null && <small>{pc(Math.max(0, p.p1 - p.range))}–{pc(Math.min(1, p.p1 + p.range))}</small>}</div>
            <div><small>Ставка</small><b>{p.stakePct ? `${String(p.stakePct).replace(".", ",")}% банку` : "—"}</b><small>{p.stakePct && report ? `${report.risk.kelly === 0.25 ? "¼" : `${Math.round(report.risk.kelly * 100)}%`} Келлі · ${(p.stake ?? 0).toLocaleString("uk-UA")} ${report.risk.currency === "USD" ? "$" : "₴"}` : "не ставити"}</small></div>
          </div>
        </div>

        {p.markets.length > 0 && Date.parse(p.start) > Date.now() - 3 * 3_600_000 && <button type="button" className="v3-pr-mybet" onClick={() => setAdding(true)}><Plus size={16} aria-hidden="true" />Я поставив на цей матч</button>}
        {adding && <AddBetSheet p={p} currency={report?.risk.currency === "USD" ? "$" : "₴"} onClose={() => setAdding(false)} />}

        {sorted.length > 0 && <div className="v3-pr-card">
          <div className="v3-pr-mh"><b>Усі ставки на матч</b><small>шанс</small><small>кф</small><small>перевага</small></div>
          {sorted.map((m: Market) => (
            <div key={m.key} className={`v3-pr-mr${b?.key === m.key && m.c != null ? " is-best" : ""}`}>
              <span><b>{m.label}{b?.key === m.key && m.c != null && <em>найкраще</em>}</b><small>{m.sub}{m.src ? ` · ${m.src === "book" ? "букмекери" : m.src === "pm" ? "Polymarket" : m.src === "azuro" ? "Azuro" : m.src}` : ""}</small></span>
              <b>{pc(m.p)}</b>
              <span className="v3-pr-mc">{m.c != null ? <>{kf(m.c)}<small>{pc(1 / m.c)}</small></> : <small>немає</small>}</span>
              <b className={m.edge == null ? "" : m.edge >= 0.05 ? "is-ok" : m.edge >= 0 ? "" : "is-bad"}>{m.edge != null ? sg(m.edge) : "—"}</b>
            </div>
          ))}
          <p className="v3-pr-foot">Шанси на фори, тотали й карти — з шансу виграти одну карту. Ціни — від букмекерів і Telegram-каналів.</p>
        </div>}

        <div className="v3-pr-card">
          <div className="v3-pr-mh is-maps"><b>Карти й вето</b><small>{p.team1}</small><small>{p.team2}</small><small>прогноз</small></div>
          {d?.maps.length ? d.maps.map((m) => (
            <div key={m.map} className="v3-pr-mapr"><span><b>{m.map}</b><small>{m.aN} і {m.bN} карт за 3 міс.</small></span><b className={(m.a ?? 0) > (m.b ?? 0) ? "is-a" : ""}>{m.a != null ? `${m.a}%` : "—"}</b><b className={(m.b ?? 0) > (m.a ?? 0) ? "is-b" : ""}>{m.b != null ? `${m.b}%` : "—"}</b>
              {m.tag ? <em className={`v3-pr-mtag ${m.tag.startsWith("пік") ? "is-pick" : m.tag.startsWith("бан") ? "is-ban" : "is-dec"}`}>{m.tag}</em> : <em />}</div>
          )) : <p className="v3-pr-foot">{d ? (p.game === "dota2" ? "У Dota 2 одна мапа — тут лише ігри серії, вето немає." : "Даних про карти цих команд ще мало — вони додаються з історії Liquipedia.") : "Завантажуємо…"}</p>}
          {d?.likely && d.likely.length > 1 && <p className="v3-pr-foot">Ймовірні карти: {d.likely.join(" → ")}. Пік — найкраща карта команди за 3 місяці, бан — та, яку вона майже не грає; на карті 1 шанс береться і з неї.</p>}
        </div>

        {(d || mv1 || mv2) && <div className="v3-pr-card v3-pr-ctx"><b>Контекст</b><div>
          {d?.roster?.a && <span className="is-warn">{p.team1}: {d.roster.a}</span>}
          {d?.roster?.b && <span className="is-warn">{p.team2}: {d.roster.b}</span>}
          {d?.patch && <span className={d.patch.fresh ? "is-warn" : ""}>Патч {d.patch.name}{d.patch.fresh ? " · новий" : ""}</span>}
          {d?.tired.a && <span className="is-warn">{p.team1} грали вчора</span>}
          {d?.tired.b && <span className="is-warn">{p.team2} грали вчора</span>}
          {d && !d.tired.a && !d.tired.b && <span className="is-ok">Обидві команди відпочили</span>}
          {mv1 && <span className="is-warn">Кф {p.team1} {mv1}</span>}
          {mv2 && <span className="is-warn">Кф {p.team2} {mv2}</span>}
          {p.flags.filter((f) => !/лімітом|довіра|BO1 вимкнено|грали вчора|стендін|зміна складу|новий патч/.test(f)).map((f) => <span key={f}>{f}</span>)}
        </div></div>}

        {!!d?.tg?.channels.length && (() => { const t = d.tg!, ag = t.agreement, name = (s: 0 | 1 | 2) => (s === 1 ? p.team1 : s === 2 ? p.team2 : ""); return (
          <div className="v3-pr-card v3-pr-tgc">
            <div className="v3-pr-tgh"><b>Канали Telegram про матч</b><small>{t.channels.length} {t.channels.length === 1 ? "канал" : t.channels.length < 5 ? "канали" : "каналів"}</small></div>
            {ag && <div className="v3-pr-agree"><b>{ag.n} з {ag.of}</b><span><b>Збіг: {ag.n} канали з плюсовим ROI за {name(ag.side)}.</b>{ag.rate.n >= 3 ? ` Такий збіг раніше заходив ${ag.rate.won} з ${ag.rate.n} (${Math.round((ag.rate.won / ag.rate.n) * 100)}%).` : " Історії таких збігів ще мало."}</span></div>}
            {t.channels.map((c) => (
              <div key={c.handle} className={`v3-pr-tgr${c.good ? "" : " is-weak"}`}>
                <span className="v3-pr-tgav" style={{ background: TG_COLORS[[...c.handle].reduce((a, x) => a + x.charCodeAt(0), 0) % TG_COLORS.length] }}>{(c.title || c.handle).replace(/[^\p{L}\p{N}]/gu, "").slice(0, 2).toUpperCase()}</span>
                <span className="v3-pr-tgn"><b>{c.title}</b><small>{c.n >= 5 && c.roi != null ? `ROI ${c.roi > 0 ? "+" : c.roi < 0 ? "−" : ""}${Math.abs(c.roi)}%` : `мало прогнозів (${c.n})`}{c.clv != null ? ` · CLV ${c.clv > 0 ? "+" : c.clv < 0 ? "−" : ""}${Math.abs(c.clv).toLocaleString("uk-UA")}%` : ""}</small></span>
                <span className="v3-pr-tgp"><b className={c.side === 1 ? "is-a" : c.side === 2 ? "is-b" : ""}>{tgMarket(c.market, c.pick)}{c.odds ? ` · ${c.odds.toFixed(2).replace(".", ",")}` : ""}</b><small>{ago(c.at)}</small></span>
              </div>
            ))}
            <p className="v3-pr-foot">Канали з плюсовим ROI на 20+ прогнозах ідуть у шанс з вагою за їхнім ROI.</p>
          </div>); })()}

        <div className="v3-pr-card">
          <div className="v3-pr-mh is-src"><b>З чого шанс</b><small>{p.team1}</small><small>{p.team2}</small><small>вага</small></div>
          {WHY_SRC.filter(([k]) => p[k] != null).map(([k, l]) => (
            <div key={k} className="v3-pr-sr"><b>{l}</b><b className="is-a">{pc(p[k])}</b><b className="is-b">{pc(1 - (p[k] as number))}</b><small>{w ? Math.round((w[wKey[k]] || 0) * 100) : "—"}</small></div>
          ))}
          <div className="v3-pr-sr is-sum"><b>Разом</b><b className="is-a">{pc(p.p1)}</b><b className="is-b">{pc(1 - p.p1)}</b><small>—</small></div>
          {Math.abs(p.firstP1 - p.p1) >= 0.01 && <p className="v3-pr-foot">Перша оцінка — {pc(p.firstP1)}, зараз {pc(p.p1)}.</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** «Звідки дані»: how many matches each price source and each strength source covers. */
function SourcesSheet({ r, onClose }: { r: PredictionsReport; onClose: () => void }) {
  const u = r.upcoming, n = (f: (p: Prediction) => boolean) => u.filter(f).length;
  const tgN = n((p) => p.markets.some((m) => m.src?.startsWith("Telegram")) || p.tg != null);
  const rows: [string, string, string, number][] = [
    [n((p) => p.priceSrc === "book") ? "ok" : "bad", "Букмекери (OddsPapi)", "Переможець матчу", n((p) => p.priceSrc === "book")],
    [n((p) => p.pm != null) ? "ok" : "n", "Polymarket", "Ринок прогнозів · кожні 15 хв", n((p) => p.pm != null)],
    [tgN ? "ok" : "n", "Telegram-канали", "Медіана кф із постів і квитків — і на фори, тотали, карти", tgN],
    [n((p) => p.priceSrc === "azuro") ? "ok" : "n", "Azuro", "Блокчейн-букмекер", n((p) => p.priceSrc === "azuro")],
  ];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="v3-sheet v3-pay-sheet v3-pr-sheet">
        <DialogTitle>Звідки дані</DialogTitle>
        <DialogDescription>Без ціни модель лише записує шанс, вердикту не дає. Що більше джерел — то більше матчів отримають «Вигідний» чи «Надійний».</DialogDescription>
        <div className="v3-pr-card"><b className="v3-pr-ch">Ціни · {n((p) => p.markets.some((m) => m.c != null))} з {u.length} матчів</b>
          {rows.map(([t, l, s, c]) => <div key={l} className="v3-pr-srcr"><i className={`is-${t}`} /><span><b>{l}</b><small>{s}</small></span><b>{c}</b></div>)}</div>
        <div className="v3-pr-card"><b className="v3-pr-ch">Сила команд</b>
          <div className="v3-pr-srcr"><i className={n((p) => p.elo != null) > u.length / 2 ? "is-ok" : "is-warn"} /><span><b>Форма (Elo)</b><small>Наші матчі + історія за 2 роки · потрібно 5+ ігор на команду</small></span><b>{n((p) => p.elo != null)} з {u.length}</b></div>
          <div className="v3-pr-srcr"><i className={n((p) => p.rank != null) ? "is-ok" : "is-warn"} /><span><b>Рейтинг</b><small>HLTV для CS2 · наш рейтинг для Dota 2</small></span><b>{n((p) => p.rank != null)} з {u.length}</b></div></div>
        <HistoryCard />
      </DialogContent>
    </Dialog>
  );
}

/** «Історія»: the long history the model learns form and maps from — how far each loader got, and a run now. */
function HistoryCard() {
  const online = useOnline();
  const [a, setA] = useState<ArchiveStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => fetchArchive().then(setA).catch(() => setA(null));
  useEffect(() => { void load(); const t = setInterval(() => void load(), 15_000); return () => clearInterval(t); }, []);
  const since = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("uk-UA", { month: "short", year: "numeric" }) : null);
  const run = async () => { setBusy(true); try { await runArchive(); toast.success("Завантажуємо історію", { description: "Dota — кілька хвилин, CS2 — по турніру раз на 4 хв, щоб Liquipedia не обмежила" }); setTimeout(() => void load(), 3_000); } catch (e) { toast.error("Не вдалося запустити", { description: (e as Error).message }); } finally { setBusy(false); } };
  if (!a) return <div className="v3-pr-card"><b className="v3-pr-ch">Історія матчів</b><p className="v3-pr-foot">Завантажуємо…</p></div>;
  const d = a.dota2, c = a.cs2;
  return (
    <div className="v3-pr-card"><b className="v3-pr-ch">Історія матчів{a.running ? " · вантажиться" : ""}</b>
      <div className="v3-pr-srcr"><i className={d.error ? "is-bad" : d.done ? "is-ok" : "is-warn"} /><span><b>Dota 2 · OpenDota</b><small>{d.error ? d.error : d.done ? `2 роки завантажено${since(d.oldest) ? ` · з ${since(d.oldest)}` : ""} · нові ігри раз на 6 год` : `вантажимо назад у часі${since(d.oldest) ? ` · вже з ${since(d.oldest)}` : ""}`}</small></span><b>{d.matches.toLocaleString("uk-UA")}</b></div>
      <div className="v3-pr-srcr"><i className={c.error ? "is-bad" : c.total && c.tournaments >= c.total ? "is-ok" : "is-warn"} /><span><b>CS2 · Liquipedia</b><small>{c.error ? c.error : `турнірів ${c.tournaments} з ${c.total || "…"} · S і A за рік, B за 4 міс. · з картами ${c.withMaps.toLocaleString("uk-UA")}`}</small></span><b>{c.matches.toLocaleString("uk-UA")}</b></div>
      <div className="v3-pr-srcr"><i className={a.transfers30d ? "is-ok" : "is-warn"} /><span><b>Зміни складів</b><small>Liquipedia · за 30 днів · стендіни теж{a.patch ? ` · патч Dota ${a.patch.name}` : ""}</small></span><b>{a.transfers30d}</b></div>
      <button type="button" className="v3-pr-histbtn" disabled={!online || busy || a.running} onClick={() => void run()}>{a.running ? "Вантажиться…" : "Завантажити зараз"}</button>
    </div>
  );
}

/** Hidden while the model learns (37/100 «дивіться, не ставте»): back with true. */
const RISK_SHEET = false;
/** «Ризик і банк»: the bank, the part of Kelly, the caps, the protections. */
function RiskSheet({ risk, onClose, onSaved }: { risk: Risk; onClose: () => void; onSaved: () => void }) {
  const online = useOnline();
  const [f, setF] = useState<Risk>(risk);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Risk>(k: K, v: Risk[K]) => setF((x) => ({ ...x, [k]: v }));
  const numF = (k: "bank" | "maxPct" | "minEdge" | "perDay", l: string, sub: string, suf: string) => (
    <label className="v3-pr-fld"><span><b>{l}</b><small>{sub}</small></span><span className="v3-pr-in"><input inputMode="decimal" value={String(f[k])} onChange={(e) => set(k, Number(e.target.value.replace(",", ".").replace(/[^\d.]/g, "")) || 0)} aria-label={l} />{suf && <em>{suf}</em>}</span></label>
  );
  const tog = (k: "noBo1" | "noAgainstMove", l: string, sub: string) => (
    <label className="v3-pr-fld"><span><b>{l}</b><small>{sub}</small></span><input type="checkbox" role="switch" className="v3-pr-sw" checked={f[k]} onChange={(e) => set(k, e.target.checked)} /></label>
  );
  const save = async () => {
    setBusy(true);
    try { await saveRisk(f); toast.success("Збережено — вердикти перерахуються протягом 10 хв"); onSaved(); onClose(); }
    catch (e) { toast.error(`Не вдалося зберегти: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="v3-sheet v3-pay-sheet v3-pr-sheet">
        <DialogTitle>Ризик і банк</DialogTitle>
        <DialogDescription>Модель радить, скільки ставити, і відсікає все, що не проходить ці межі.</DialogDescription>
        <div className="v3-pr-card"><b className="v3-pr-ch">Банк</b>
          <label className="v3-pr-fld"><span><b>Банк</b><small>від нього рахується розмір ставки</small></span>
            <span className="v3-pr-seg" role="group" aria-label="Валюта">{(["UAH", "USD"] as const).map((c) => <button key={c} type="button" className={(f.currency ?? "UAH") === c ? "is-on" : ""} aria-pressed={(f.currency ?? "UAH") === c} onClick={() => set("currency", c)}>{c === "UAH" ? "₴" : "$"}</button>)}</span>
            <span className="v3-pr-in"><input inputMode="decimal" value={String(f.bank)} onChange={(e) => set("bank", Number(e.target.value.replace(",", ".").replace(/[^\d.]/g, "")) || 0)} aria-label="Банк" /><em>{f.currency === "USD" ? "$" : "₴"}</em></span></label>
          <label className="v3-pr-fld"><span><b>Частка Келлі</b><small>повний Келлі занадто ризиковий</small></span>
            <span className="v3-pr-seg" role="group" aria-label="Частка Келлі">{[0.1, 0.25, 0.5].map((k) => <button key={k} type="button" className={f.kelly === k ? "is-on" : ""} aria-pressed={f.kelly === k} onClick={() => set("kelly", k)}>{k === 0.25 ? "¼" : k === 0.5 ? "½" : "⅒"}</button>)}</span></label>
          {numF("maxPct", "Макс. на одну ставку", "навіть за великої переваги", "%")}</div>
        <div className="v3-pr-card"><b className="v3-pr-ch">Що показувати</b>
          {numF("minEdge", "Мін. перевага", "для BO1 і тіру C/D — вдвічі більше", "%")}
          <label className="v3-pr-fld"><span><b>Мін. довіра</b><small>з 5</small></span>
            <span className="v3-pr-seg" role="group" aria-label="Мінімальна довіра">{[1, 2, 3, 4, 5].map((k) => <button key={k} type="button" className={f.minConf === k ? "is-on" : ""} aria-pressed={f.minConf === k} onClick={() => set("minConf", k)}>{k}</button>)}</span></label>
          {numF("perDay", "Ставок на день", "найкращі за перевагою", "")}</div>
        <div className="v3-pr-card"><b className="v3-pr-ch">Захист</b>
          {tog("noBo1", "Без BO1", "одна карта — багато випадковості")}
          {tog("noAgainstMove", "Не проти руху кф", "кф на нашу сторону росте — ринок іде від нас")}
          <p className="v3-pr-foot">Одна ставка на матч — завжди: модель показує лише найкращу.</p></div>
        <button type="button" className="v3-pr-save" disabled={!online || busy} onClick={save}>{busy ? "Зберігаємо…" : "Зберегти"}</button>
      </DialogContent>
    </Dialog>
  );
}

function Report({ r }: { r: PredictionsReport }) {
  const v = r.byVerdict.value, s = r.byVerdict.safe;
  return (
    <div className="v3-pr-report">
      <div className="v3-pr-card v3-pr-pad"><div className="v3-pr-rh"><b>Чи бачимо ми раніше за ринок</b><small>CLV</small></div>
        {r.clv ? <><div className="v3-pr-clv"><strong className={r.clv.better >= 50 ? "is-ok" : "is-bad"}>{r.clv.better}%</strong><span>наших ставок мали кф кращий за фінальний · у середньому <b className={r.clv.avg >= 0 ? "is-ok" : "is-bad"}>{r.clv.avg >= 0 ? "+" : "−"}{Math.abs(r.clv.avg).toString().replace(".", ",")}%</b></span></div>
          <i className="v3-pr-bar is-clv" aria-hidden="true"><i style={{ width: `${r.clv.better}%` }} /></i></> : <p className="v3-pr-foot">Ще немає зіграних рекомендацій з ціною на закритті.</p>}
        <p className="v3-pr-foot">Найнадійніша ознака, що модель справді бачить перевагу: показує себе вже на 50 матчах, коли прибуток ще випадковий.</p></div>
      <div className="v3-pr-two">
        {([["Вигідні", v, TrendingUp], ["Надійні", s, ShieldCheck]] as const).map(([l, x, Ic]) => (
          <div key={l} className="v3-pr-card v3-pr-pad v3-pr-kpi"><span><Ic size={15} aria-hidden="true" />{l}</span>
            <strong className={x?.roi != null ? (x.roi >= 0 ? "is-ok" : "is-bad") : ""}>{x?.roi != null ? `${x.roi >= 0 ? "+" : "−"}${Math.abs(x.roi)}%` : "—"}</strong>
            <small>{x ? `${x.n} ${plural(x.n, "матч", "матчі", "матчів")} · вінрейт ${x.winrate}%` : "ще немає зіграних"}</small></div>
        ))}
      </div>
      <div className="v3-pr-card v3-pr-pad"><b>Чи збуваються наші відсотки</b><span className="v3-pr-note">Фаворит за нашою оцінкою — як часто він справді вигравав (· скільки матчів)</span>
        <div className="v3-pr-cal">{r.calibration.map((b) => (
          <span key={b.from} className="v3-pr-calr"><small>{b.from}–{b.to}%</small>
            <span className="v3-pr-calb" aria-hidden="true">{b.won != null && <i className={b.said != null && Math.abs(b.won - b.said) > 6 ? "is-off" : ""} style={{ width: `${b.won}%` }} />}{b.said != null && <em style={{ left: `${b.said}%` }} />}</span>
            <span><b>{b.n ? `${b.won}%` : "—"}</b> <small>· {b.n}</small></span></span>
        ))}</div>
        <span className="v3-pr-legend"><span><em />що ми казали</span><span><i />як вийшло</span><span><i className="is-off" />розходиться</span></span></div>
      <div className="v3-pr-card v3-pr-pad"><b>Розбір програшів</b>
        <div className="v3-pr-two is-tight"><div className="v3-pr-miss"><b>{r.misses.unlucky}</b><small>невезіння — ціна була кращою за фінальну</small></div><div className="v3-pr-miss is-warn"><b>{r.misses.wrong}</b><small>модель помилилась — кф пішов проти нас</small></div></div></div>
      <div className="v3-pr-card v3-pr-pad"><div className="v3-pr-rh"><b>Точність</b><small>менше — краще</small></div>
        <div className="v3-pr-two is-tight"><div className="v3-pr-acc"><small>Наша помилка</small><b>{r.brier ?? "—"}</b></div><div className="v3-pr-acc"><small>Букмекерів</small><b>{r.brierMarket ?? "—"}</b></div></div></div>
      {r.channels && (r.channels.agreement || r.channels.brier) && <div className="v3-pr-card v3-pr-pad"><div className="v3-pr-rh"><b>Канали Telegram у предикторі</b><small>{r.channels.brier ? `${r.channels.brier.n} матчів` : ""}</small></div>
        {r.channels.agreement && <div className="v3-pr-two is-tight"><div className="v3-pr-acc is-ok"><small>Збіг каналів заходив</small><b>{Math.round((r.channels.agreement.won / r.channels.agreement.n) * 100)}%</b><small>{r.channels.agreement.won} з {r.channels.agreement.n}</small></div>
          <div className="v3-pr-acc"><small>Ринок на тих матчах давав</small><b>{r.channels.agreement.market != null ? `${Math.round(r.channels.agreement.market * 100)}%` : "—"}</b><small>середній шанс за кф</small></div></div>}
        {r.channels.agreement?.market != null && (() => { const d = Math.round((r.channels!.agreement!.won / r.channels!.agreement!.n - r.channels!.agreement!.market!) * 100); return <span className="v3-pr-tgcmp"><b>Збіг {d >= 0 ? "кращий" : "гірший"} за ринок на {d >= 0 ? "+" : "−"}{Math.abs(d)} п.п.</b>{r.channels!.agreement!.n < 30 ? ` На ${r.channels!.agreement!.n} матчах — це ще мало; висновок надійний від 30.` : ""}</span>; })()}
        <span className="v3-pr-w is-3"><span><small>Вага каналів</small><b>{Math.round(r.channels.weight * 100)}%</b></span><span><small>Brier каналів</small><b>{r.channels.brier?.tg ?? "—"}</b></span><span><small>Brier ринку</small><b>{r.channels.brier?.market ?? "—"}</b></span></span>
        <span className="v3-pr-note">Вага підбирається сама на {LEARN_AFTER}+ розрахованих матчах — як і для інших джерел.</span></div>}
      <div className="v3-pr-card v3-pr-pad"><b>Кому модель довіряє</b>
        <span className="v3-pr-w">{([["market", "Букмекери"], ["elo", "Форма"], ["rank", "Рейтинг"], ["pm", "Polymarket"], ["tg", "Telegram"]] as const).map(([k, l]) => <span key={k}><small>{l}</small><b>{Math.round((r.weights[k] || 0) * 100)}</b></span>)}</span>
        <span className="v3-pr-note">{r.learned ? "Ваги підібрані за результатами зіграних матчів (оновлюються раз на 6 год)." : `Стартові ваги. Після ${LEARN_AFTER} зіграних матчів модель підбере їх сама: джерело, що влучало частіше, важитиме більше.`}</span></div>
      {r.last.length > 0 && <div className="v3-pr-card"><div className="v3-pr-rh v3-pr-padh"><b>Останні зіграні</b><small>в одиницях ставки</small></div>
        {r.last.map((x) => <div key={x.matchId} className="v3-pr-last"><span className={x.won ? "is-ok" : "is-bad"}>{x.won ? <Check size={13} strokeWidth={2.6} /> : <X size={13} strokeWidth={2.6} />}</span>
          <span><b>{x.team1} — {x.team2}</b><small>{new Date(x.start).toLocaleDateString("uk-UA", { day: "numeric", month: "short" })} · {x.verdict === "safe" ? "Надійний" : "Вигідний"} · {x.label} за {kf(x.coeff)}</small></span>
          <b className={x.won ? "is-ok" : "is-bad"}>{x.won ? `+${kf((x.coeff ?? 1) - 1)}` : "−1"}</b></div>)}</div>}
    </div>
  );
}

/** The express being put together (2–10 events of different matches): kept in the browser until saved. */
type SlipLeg = { matchId: string; team1: string; team2: string; start: string; key: string; label: string; odds: number };
const SLIP_KEY = "v3-pr-slip", SLIP_MAX = 10;
let slipCache: SlipLeg[] | null = null;
const slipSubs = new Set<() => void>();
const readSlip = (): SlipLeg[] => { if (slipCache) return slipCache; try { slipCache = JSON.parse(localStorage.getItem(SLIP_KEY) || "[]") as SlipLeg[]; } catch { slipCache = []; } return slipCache; };
const writeSlip = (v: SlipLeg[]) => { slipCache = v; try { localStorage.setItem(SLIP_KEY, JSON.stringify(v)); } catch { /* the browser keeps none */ } slipSubs.forEach((f) => f()); };
const useSlip = () => useSyncExternalStore((f) => { slipSubs.add(f); return () => slipSubs.delete(f); }, readSlip);

/** My bank's currency sign (each admin's own), read once. */
let myCur: string | null = null;
function useMyCurrency(fallback: string) {
  const [c, setC] = useState(myCur ?? fallback);
  useEffect(() => { if (!myCur) fetchMyBets().then((m) => { myCur = m.currency === "USD" ? "$" : "₴"; setC(myCur); }).catch(() => {}); }, []);
  return c;
}

/** «Я поставив»: an ordinar — one of the match's bets, the odds (the current price by default) and the sum; or an event added to the express.
 *  Kept apart from the predictor's advice. */
function AddBetSheet({ p, currency: cur0, onClose }: { p: Prediction; currency: string; onClose: () => void }) {
  const currency = useMyCurrency(cur0);
  const slip = useSlip();
  const [mode, setMode] = useState<"one" | "express">(slip.length ? "express" : "one");
  const online = useOnline();
  const ms = [...p.markets].sort((a, b) => (b.edge ?? -9) - (a.edge ?? -9));
  const [key, setKey] = useState(p.best?.key ?? ms[0]?.key ?? "");
  const m = ms.find((x) => x.key === key);
  const [odds, setOdds] = useState(m?.c ? String(m.c).replace(".", ",") : "");
  const [stake, setStake] = useState(p.stake ? String(p.stake) : "");
  const [busy, setBusy] = useState(false);
  const pick = (k: string) => { setKey(k); const x = ms.find((y) => y.key === k); if (x?.c) setOdds(String(x.c).replace(".", ",")); };
  const num = (v: string) => Number(v.replace(",", ".").replace(/[^\d.]/g, ""));
  const inSlip = slip.some((l) => l.matchId === p.matchId);
  const addLeg = () => {
    if (!m) return;
    writeSlip([...slip.filter((l) => l.matchId !== p.matchId), { matchId: p.matchId, team1: p.team1, team2: p.team2, start: p.start, key, label: m.label, odds: num(odds) }]);
    toast.success(inSlip ? "Подію замінено в експресі" : "Додано в експрес", { description: `${m.label} · кф ${odds}` });
    onClose();
  };
  const save = async () => {
    setBusy(true);
    try { await addMyBet({ matchId: p.matchId, key, odds: num(odds), stake: num(stake) }); toast.success("Ставку записано", { description: `${m?.label} · кф ${odds}` }); onClose(); }
    catch (e) { toast.error("Не вдалося", { description: (e as Error).message }); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="v3-sheet v3-pay-sheet v3-pr-sheet">
        <DialogTitle>Я поставив</DialogTitle>
        <DialogDescription className="v3-pr-sheet-meta">{p.team1} — {p.team2} · {DAY_LABEL[dayOf(p.start)].toLowerCase()} {hm(p.start)}{p.type ? ` · ${p.type}` : ""}</DialogDescription>
        <div className="v3-pr-seg2" role="radiogroup" aria-label="Тип ставки">{([["one", "Ординар"], ["express", `Експрес${slip.length ? ` · ${slip.length}` : ""}`]] as const).map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={mode === k} className={mode === k ? "is-on" : ""} onClick={() => setMode(k)}>{l}</button>)}</div>
        <small className="v3-pr-lab">На що</small>
        <div className="v3-pr-bopts">{ms.slice(0, 6).map((x) => (
          <button key={x.key} type="button" className={`v3-pr-bopt${key === x.key ? " is-on" : ""}`} aria-pressed={key === x.key} onClick={() => pick(x.key)}>
            <span><b>{x.label}</b><small>наш шанс {pc(x.p)}{p.best?.key === x.key && (p.verdict === "value" || p.verdict === "safe") ? ` · порада «${VERDICT[p.verdict][0]}»` : ""}</small></span><i aria-hidden="true" /></button>
        ))}</div>
        <div className="v3-pr-bin"><label><small>Кф</small><span><input inputMode="decimal" value={odds} onChange={(e) => setOdds(e.target.value)} aria-label="Кф" /></span></label>
          {mode === "one" && <label><small>Сума</small><span><input inputMode="decimal" value={stake} onChange={(e) => setStake(e.target.value)} aria-label="Сума" /><em>{currency}</em></span></label>}</div>
        {mode === "one" ? <>
          <p className="v3-pr-foot">Кф перед стартом запишемо самі — з нього рахується CLV. Результат закриється за рахунком матчу.</p>
          <button type="button" className="v3-pr-save" disabled={!online || busy || !key || !(num(odds) > 1) || !(num(stake) > 0)} onClick={() => void save()}>Зберегти ставку</button>
        </> : <>
          <p className="v3-pr-foot">{inSlip ? "Цей матч уже в експресі — подія заміниться." : `В експресі ${slip.length} з ${SLIP_MAX} подій.`} Суму вкажете, коли зберігатимете весь експрес.</p>
          <button type="button" className="v3-pr-save" disabled={!key || !(num(odds) > 1) || (!inSlip && slip.length >= SLIP_MAX)} onClick={addLeg}>{inSlip ? "Замінити в експресі" : "Додати в експрес"}</button>
        </>}
      </DialogContent>
    </Dialog>
  );
}

/** The express: its events (each can be removed), the total odds (they multiply), the sum — saved as one bet. */
function ExpressSheet({ currency: cur0, onClose }: { currency: string; onClose: () => void }) {
  const currency = useMyCurrency(cur0);
  const online = useOnline();
  const slip = useSlip();
  const [stake, setStake] = useState("");
  const [busy, setBusy] = useState(false);
  const total = slip.reduce((x, l) => x * l.odds, 1), sum = Number(stake.replace(",", ".").replace(/[^\d.]/g, ""));
  const save = async () => {
    setBusy(true);
    try { await addMyBet({ stake: sum, legs: slip.map((l) => ({ matchId: l.matchId, key: l.key, odds: l.odds })) }); writeSlip([]); toast.success("Експрес записано", { description: `${slip.length} подій · кф ${kf(total)}` }); onClose(); }
    catch (e) { toast.error("Не вдалося", { description: (e as Error).message }); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="v3-sheet v3-pay-sheet v3-pr-sheet">
        <DialogTitle>Експрес</DialogTitle>
        <DialogDescription className="v3-pr-sheet-meta">{slip.length} з {SLIP_MAX} подій · зайде, лише якщо зайдуть усі</DialogDescription>
        <div className="v3-pr-card">{slip.map((l) => (
          <div key={l.matchId} className="v3-pr-myr"><span><b>{l.team1} — {l.team2}</b><small>{l.label} · {DAY_LABEL[dayOf(l.start)].toLowerCase()} {hm(l.start)}</small></span><b className="v3-wk-v">{kf(l.odds)}</b>
            <button type="button" aria-label="Прибрати з експресу" onClick={() => writeSlip(slip.filter((x) => x.matchId !== l.matchId))}><X size={14} aria-hidden="true" /></button></div>
        ))}{!slip.length && <p className="v3-pr-foot">Порожньо. Відкрийте матч → «Я поставив» → «Експрес».</p>}</div>
        <div className="v3-pr-bin"><label><small>Загальний кф</small><span><b className="v3-pr-total">{slip.length ? kf(total) : "—"}</b></span></label>
          <label><small>Сума</small><span><input inputMode="decimal" value={stake} onChange={(e) => setStake(e.target.value)} aria-label="Сума" /><em>{currency}</em></span></label></div>
        {sum > 0 && slip.length >= 2 && <p className="v3-pr-foot">Можливий виграш — {Math.round(sum * total).toLocaleString("uk-UA")} {currency}.</p>}
        <button type="button" className="v3-pr-save" disabled={!online || busy || slip.length < 2 || !(sum > 0)} onClick={() => void save()}>{slip.length < 2 ? "Додайте ще подію" : "Зберегти експрес"}</button>
        {slip.length > 0 && <button type="button" className="v3-pr-clear" onClick={() => { writeSlip([]); onClose(); }}>Очистити експрес</button>}
      </DialogContent>
    </Dialog>
  );
}

/** My bank: the starting sum and its currency (each admin keeps theirs). */
function BankSheet({ m, onClose, onSaved }: { m: MyBets; onClose: () => void; onSaved: () => void }) {
  const online = useOnline();
  const [bank, setBank] = useState(String(m.start));
  const [cur, setCur] = useState<"UAH" | "USD">(m.currency === "USD" ? "USD" : "UAH");
  const [busy, setBusy] = useState(false);
  const n = Number(bank.replace(",", ".").replace(/[^\d.]/g, ""));
  const save = async () => {
    setBusy(true);
    try { await saveMyBank({ bank: n, currency: cur }); myCur = cur === "USD" ? "$" : "₴"; toast.success("Банк збережено"); onSaved(); onClose(); }
    catch (e) { toast.error("Не вдалося", { description: (e as Error).message }); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="v3-sheet v3-pay-sheet v3-pr-sheet">
        <DialogTitle>Мій банк</DialogTitle>
        <DialogDescription className="v3-pr-sheet-meta">Стартова сума: до неї додається те, що принесли ставки. Свій у кожного адміна.</DialogDescription>
        <div className="v3-pr-card">
          <label className="v3-pr-fld"><span><b>Валюта</b><small>як показувати суми</small></span>
            <span className="v3-pr-seg" role="group" aria-label="Валюта">{(["UAH", "USD"] as const).map((c) => <button key={c} type="button" className={cur === c ? "is-on" : ""} aria-pressed={cur === c} onClick={() => setCur(c)}>{c === "UAH" ? "₴" : "$"}</button>)}</span></label>
          <label className="v3-pr-fld"><span><b>Стартовий банк</b><small>скільки було на початку</small></span>
            <span className="v3-pr-in"><input inputMode="decimal" value={bank} onChange={(e) => setBank(e.target.value)} aria-label="Стартовий банк" /><em>{cur === "USD" ? "$" : "₴"}</em></span></label>
        </div>
        <button type="button" className="v3-pr-save" disabled={!online || busy || !(n >= 0) || !bank.trim()} onClick={() => void save()}>Зберегти</button>
      </DialogContent>
    </Dialog>
  );
}

const money = (v: number, cur: string) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v)).toLocaleString("uk-UA")} ${cur}`;
/** «Мої»: the bank, ROI, CLV, the advised bets against the others, the list (a bet is added from a match's sheet). */
function Mine({ onAll }: { onAll: () => void }) {
  const online = useOnline();
  const [m, setM] = useState<MyBets | null>(null);
  const [editBank, setEditBank] = useState(false);
  const load = () => fetchMyBets().then(setM).catch(() => setM({ bets: [], start: 0, currency: "UAH", bank: 0, all: { n: 0, won: 0, lost: 0, open: 0, openStake: 0, profit: 0, staked: 0, roi: null, clv: null, clvN: 0 }, advised: { n: 0, won: 0, lost: 0, open: 0, openStake: 0, profit: 0, staked: 0, roi: null, clv: null, clvN: 0 }, own: { n: 0, won: 0, lost: 0, open: 0, openStake: 0, profit: 0, staked: 0, roi: null, clv: null, clvN: 0 } }));
  useEffect(() => { void load(); }, []);
  if (!m) return <div className="v3-pr-list" aria-hidden="true"><div className="v3-pr-card v3-pr-pad is-skel"><span className="v3-skel v3-skel-light" /><span className="v3-skel v3-skel-light" /></div></div>;
  const cur = m.currency === "USD" ? "$" : "₴", a = m.all;
  const pct = (v: number | null) => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toLocaleString("uk-UA", { maximumFractionDigits: 1 })}%`);
  const side = (x: MySum) => `${pct(x.roi)} · ${x.won}–${x.lost}`;
  const del = async (id: number) => { try { await deleteMyBet(id); toast.success("Ставку видалено"); void load(); } catch (e) { toast.error("Не вдалося", { description: (e as Error).message }); } };
  return (
    <div className="v3-pr-report">
      {editBank && <BankSheet m={m} onClose={() => setEditBank(false)} onSaved={() => void load()} />}
      <div className="v3-pr-bank"><span>Мій банк<button type="button" className="v3-pr-bankedit" aria-label="Змінити банк і валюту" onClick={() => setEditBank(true)}><Pencil size={14} aria-hidden="true" />Змінити</button></span><b>{m.bank.toLocaleString("uk-UA", { maximumFractionDigits: 0 })} {cur}</b>
        <small>старт {m.start.toLocaleString("uk-UA")} {cur} · {money(a.profit, cur)} за {a.won + a.lost} {plural(a.won + a.lost, "ставку", "ставки", "ставок")}{a.open ? ` · у грі ${a.openStake.toLocaleString("uk-UA")} ${cur}` : ""}</small></div>
      <div className="v3-pr-three">
        <div className="v3-pr-card v3-pr-pad v3-pr-kpi"><span>ROI</span><strong className={a.roi != null && a.roi > 0 ? "is-ok" : a.roi != null && a.roi < 0 ? "is-bad" : ""}>{pct(a.roi)}</strong><small>на поставлене</small></div>
        <div className="v3-pr-card v3-pr-pad v3-pr-kpi"><span>CLV</span><strong className={a.clv != null && a.clv > 0 ? "is-ok" : a.clv != null && a.clv < 0 ? "is-bad" : ""}>{pct(a.clv)}</strong><small>кф проти фіналу</small></div>
        <div className="v3-pr-card v3-pr-pad v3-pr-kpi"><span>Ставки</span><strong>{a.won}–{a.lost}</strong><small>{a.open ? `${a.open} у грі` : "усі розраховані"}</small></div>
      </div>
      {a.n > 0 && <div className="v3-pr-card v3-pr-pad"><b>Я і предиктор</b>
        <div className="v3-pr-two is-tight"><div className="v3-pr-acc"><small>За порадою предиктора</small><b className={(m.advised.roi ?? 0) >= 0 ? "is-ok" : "is-bad"}>{side(m.advised)}</b></div><div className="v3-pr-acc"><small>Без поради (свої)</small><b className={(m.own.roi ?? 0) >= 0 ? "is-ok" : "is-bad"}>{side(m.own)}</b></div></div>
        <span className="v3-pr-note">Ставки, де предиктор радив «Вигідний» чи «Надійний», окремо від інших.</span></div>}
      <div className="v3-pr-card"><div className="v3-pr-rh v3-pr-padh"><b>Мої ставки</b><button type="button" className="v3-pr-add" onClick={onAll}><Plus size={14} aria-hidden="true" />Додати</button></div>
        {!m.bets.length ? <p className="v3-pr-foot">Ще немає. Відкрийте матч і натисніть «Я поставив на цей матч» — предиктор вестиме ваш банк, ROI і CLV окремо від своїх порад.</p>
          : m.bets.map((x) => (
            <div key={x.id} className="v3-pr-myr"><span><b>{x.legs ? x.team1 : `${x.team1} — ${x.team2}`}</b>{x.legs && <small className="v3-pr-legs">{x.legs.map((l) => <i key={l.matchId} className={l.result === "Win" ? "is-ok" : l.result === "Loss" ? "is-bad" : ""}>{l.team1} — {l.team2}: {l.label} {kf(l.odds)}</i>)}</small>}<small>{x.legs ? "загальний" : x.label} · кф {kf(x.odds)} · {x.stake.toLocaleString("uk-UA")} {cur}{x.closeOdds && x.start && Date.parse(x.start) < Date.now() ? ` · CLV ${pct(Math.round((x.odds / x.closeOdds - 1) * 1000) / 10)}` : ""}</small></span>
              <em className={x.result === "Win" ? "is-ok" : x.result === "Loss" ? "is-bad" : "is-wait"}>{x.result === "Win" ? "Виграш" : x.result === "Loss" ? "Програш" : "У грі"}</em>
              {!x.result && <button type="button" aria-label="Видалити ставку" disabled={!online} onClick={() => void del(x.id)}><Trash2 size={14} aria-hidden="true" /></button>}</div>
          ))}</div>
    </div>
  );
}

/** «Наживо»: the matches being played — the maps' score and our chance now (from the pre-match one and the maps left). */
function LiveCard({ list, onOpen }: { list: Prediction[]; onOpen: (id: string) => void }) {
  return (
    <div className="v3-pr-card v3-pr-live"><div className="v3-pr-dh"><b>Наживо</b><small>{list.length} {plural(list.length, "матч", "матчі", "матчів")} · шанс за рахунком карт</small></div>
      {list.map((p) => { const l = p.live!, up = l.p1 >= p.p1; return (
        <button key={p.matchId} type="button" className="v3-pr-liver" onClick={() => onOpen(p.matchId)}>
          <span className="v3-pr-liveh"><i aria-hidden="true" /><b>{p.team1}</b><strong>{l.score1} : {l.score2}</strong><b>{p.team2}</b><small>йде карта {l.map}</small></span>
          <span className="v3-pr-livep">Шанс {p.team1} <s>{pc(p.p1)}</s> → <b className={up ? "is-up" : "is-down"}>{pc(l.p1)}</b></span>
          <Split p1={l.p1} />
          {p.best && (p.verdict === "value" || p.verdict === "safe") && <small>{l.score1 + l.score2 ? (l.score1 > l.score2 ? `${p.team1} виграли ${l.score1 > 1 ? "карти" : "першу карту"}` : l.score2 > l.score1 ? `${p.team2} попереду по картах` : "Рівно по картах") : ""}{p.best ? ` · порада була: ${p.best.label}${p.best.c ? ` за ${kf(p.best.c)}` : ""}` : ""}</small>}
        </button>
      ); })}
    </div>
  );
}

export default function Predictor() {
  const online = useOnline();
  const [r, setR] = useState<PredictionsReport | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("value");
  const [day, setDay] = useState<Day>("today");
  const [game, setGame] = useState<"all" | "cs2" | "dota2">("all");
  const [filtOpen, setFiltOpen] = useState(false);
  const [view, setView] = useState<"list" | "grid">(() => { try { return localStorage.getItem(VIEW_KEY) === "grid" ? "grid" : "list"; } catch { return "list"; } });
  const [openId, setOpenId] = useState<string | null>(null);
  const [srcOpen, setSrcOpen] = useState(false);
  const [riskOpen, setRiskOpen] = useState(false);
  const load = async () => { setBusy(true); try { setR(await fetchPredictions()); setErr(""); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  useEffect(() => { void load(); }, []);
  const pickView = (v: "list" | "grid") => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* private mode */ } };

  const inTab = useMemo(() => {
    const u = (r?.upcoming || []).filter((p) => game === "all" || p.game === game);
    return tab === "value" ? u.filter((p) => p.verdict === "value") : tab === "safe" ? u.filter((p) => p.verdict === "safe") : u;
  }, [r, tab, game]);
  const dayN = (d: Day) => inTab.filter((p) => dayOf(p.start) === d).length;
  const list = useMemo(() => {
    const xs = inTab.filter((p) => dayOf(p.start) === day);
    return tab === "value" ? [...xs].sort((a, b) => (b.best?.edge ?? 0) - (a.best?.edge ?? 0)) : [...xs].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  }, [inTab, day, tab]);
  const count = (v: Prediction["verdict"]) => (r?.upcoming || []).filter((p) => (game === "all" || p.game === game) && p.verdict === v).length;
  const priced = (r?.upcoming || []).filter((p) => p.markets.some((m) => m.c != null)).length;
  const open = r?.upcoming.find((p) => p.matchId === openId) ?? null;
  const tabs: [Tab, string, number | null][] = [["value", "Вигідні", r ? count("value") : null], ["safe", "Надійні", r ? count("safe") : null], ["all", "Усі", r ? r.upcoming.filter((p) => game === "all" || p.game === game).length : null], ["mine", "Мої", null], ["report", "Звіт", null]];
  const liveList = (r?.upcoming || []).filter((p) => p.live && (game === "all" || p.game === game));
  const slip = useSlip();
  const [slipOpen, setSlipOpen] = useState(false);

  return (
    <div className="v3-page v3-pay v3-pr">
      <section className="v3-hero v3-hero-row">
        <div>
          <h1 className="v3-title">Предиктор</h1>
          <p className="v3-subtitle">{r ? `${r.upcoming.length} ${plural(r.upcoming.length, "матч", "матчі", "матчів")} на 48 год · зіграно ${r.settled}` : "Завантаження…"}</p>
        </div>
        <div className="v3-chips">
          <button type="button" className={`v3-chip v3-pr-ic${busy ? " is-busy" : ""}`} disabled={!online || busy} onClick={() => void load()} aria-label="Оновити"><RefreshCw size={15} aria-hidden="true" /></button>
        </div>
      </section>

      {err && !r ? <div className="v3-dcard v3-uerror" role="alert"><span className="v3-uerror-ico" aria-hidden="true">!</span><strong>Не вдалося завантажити</strong><code className="v3-uerror-code">{err}</code></div> : <>
        <section className="v3-pr-tiles" aria-label="Підсумки">
          <button type="button" className="v3-pr-tile1 is-blue" onClick={() => setTab("report")}>
            <span>Навчання</span><b>{r ? Math.min(r.settled, LEARN_AFTER) : "…"}<small> / {LEARN_AFTER}</small></b>
            <small>{r && r.settled >= LEARN_AFTER ? "модель перевірена результатами" : "зіграних матчів · дивіться, не ставте"}</small>
          </button>
          <button type="button" className="v3-pr-tile1" onClick={() => r && setSrcOpen(true)}>
            <span>Ціни</span><b>{r ? priced : "…"}<small> з {r?.upcoming.length ?? "…"}</small></b>
            <small>{r ? [r.upcoming.some((p) => p.priceSrc === "book") && "букмекери", r.upcoming.some((p) => p.pm != null) && "Polymarket", r.upcoming.some((p) => p.markets.some((m) => m.src?.startsWith("Telegram"))) && "Telegram"].filter(Boolean).join(", ") || "джерел цін зараз немає" : "…"}</small>
          </button>
        </section>

        <div className="v3-pay-tabs v3-mx-tabs v3-pr-tabs" role="tablist" aria-label="Розділи">
          <PillTrack active={tab} />
          {tabs.map(([k, l, n]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`v3-pay-tab${tab === k ? " is-on" : ""}`} onClick={() => setTab(k)}><span>{l}{n != null ? ` · ${n}` : ""}</span></button>)}
        </div>

        {tab !== "report" && tab !== "mine" && <div className="v3-pr-bar2">
          <div className="v3-pr-days" role="group" aria-label="День">{(["today", "tomorrow", "later"] as Day[]).map((d) => <button key={d} type="button" className={day === d ? "is-on" : ""} aria-pressed={day === d} onClick={() => setDay(d)}>{DAY_LABEL[d]}{r && <b>{dayN(d)}</b>}</button>)}</div>
          <button type="button" className={`v3-pr-fbtn${game !== "all" ? " is-on" : ""}`} aria-label="Фільтр: гра" aria-haspopup="dialog" onClick={() => setFiltOpen(true)}><Filter size={16} aria-hidden="true" /></button>
          <div className="v3-pr-view" role="group" aria-label="Вигляд"><button type="button" className={view === "list" ? "is-on" : ""} aria-pressed={view === "list"} aria-label="Списком" onClick={() => pickView("list")}><List size={15} aria-hidden="true" /></button><button type="button" className={view === "grid" ? "is-on" : ""} aria-pressed={view === "grid"} aria-label="Картками" onClick={() => pickView("grid")}><LayoutGrid size={15} aria-hidden="true" /></button></div>
        </div>}

        {!r ? <div className="v3-pr-list" aria-hidden="true">{[0, 1, 2].map((i) => <div key={i} className="v3-pr-card v3-pr-pad is-skel"><span className="v3-skel v3-skel-light" /><span className="v3-skel v3-skel-light" /></div>)}</div>
          : tab === "report" ? <Report r={r} />
          : tab === "mine" ? <Mine onAll={() => setTab("all")} />
          : <>
            {liveList.length > 0 && <LiveCard list={liveList} onOpen={setOpenId} />}
            {tab !== "all" && list.length > 0 && <p className="v3-pr-hint">{tab === "value" ? "Для кожного матчу модель перебирає всі ставки — перемогу, фори, тотали, карти — і показує найкращу. Вигідна — коли наш шанс вищий, ніж закладено в кф." : "Явний фаворит (70%+) за чесною ціною: без BO1, низького тіру й різкого руху кф. Це менший ризик, а не прибуток сам по собі."}</p>}
            {!list.length ? (
              <div className="v3-pr-card v3-pr-empty"><span aria-hidden="true"><Target size={22} /></span>
                <strong>{tab === "value" ? "Вигідних матчів зараз немає" : tab === "safe" ? "Надійних матчів зараз немає" : `${DAY_LABEL[day]} матчів немає`}</strong>
                <span>{tab === "all" ? "Прогнози з’являються, коли в стрічці є матчі на найближчі 48 год." : "Це нормально: модель відсікає матчі з ризиком і ті, де коефіцієнт не платить за шанс. Оновлюємо кожні 10 хв."}</span>
                {tab !== "all" && <button type="button" className="v3-pr-save is-inline" onClick={() => setTab("all")}>Дивитись усі {r.upcoming.length}</button>}
              </div>
            ) : view === "grid" ? <div className="v3-pr-grid">{list.map((p) => <Tile key={p.matchId} p={p} onOpen={() => setOpenId(p.matchId)} />)}</div>
              : <div className="v3-pr-card v3-pr-day"><div className="v3-pr-dh"><b>{DAY_LABEL[day]}</b><small>{list.length} {plural(list.length, "матч", "матчі", "матчів")}</small></div>{list.map((p) => <Row key={p.matchId} p={p} onOpen={() => setOpenId(p.matchId)} />)}</div>}
          </>}
      </>}

      {open && <MatchSheet p={open} report={r} onClose={() => setOpenId(null)} />}
      {slip.length > 0 && <button type="button" className="v3-pr-slipbar" onClick={() => setSlipOpen(true)}><Layers size={17} aria-hidden="true" /><span><b>Експрес · {slip.length} {plural(slip.length, "подія", "події", "подій")}</b><small>кф {kf(slip.reduce((x, l) => x * l.odds, 1))}{slip.length < 2 ? " · додайте ще подію" : ""}</small></span><em>Відкрити</em></button>}
      {slipOpen && <ExpressSheet currency={r?.risk.currency === "USD" ? "$" : "₴"} onClose={() => setSlipOpen(false)} />}
      {srcOpen && r && <SourcesSheet r={r} onClose={() => setSrcOpen(false)} />}
      {/* «Ризик і банк» прибрано, поки модель вчиться (до 100 зіграних матчів): RiskSheet лишається для повернення */}
      {RISK_SHEET && riskOpen && r && <RiskSheet risk={r.risk} onClose={() => setRiskOpen(false)} onSaved={() => void load()} />}
      <Dialog open={filtOpen} onOpenChange={setFiltOpen}>
        <DialogContent className="v3-sheet v3-pay-sheet v3-pr-sheet">
          <DialogTitle>Гра</DialogTitle>
          <DialogDescription className="sr-only">Які матчі показувати</DialogDescription>
          <div className="v3-pr-card">{(["all", "cs2", "dota2"] as const).map((g) => <button key={g} type="button" className={`v3-pr-opt${game === g ? " is-on" : ""}`} onClick={() => { setGame(g); setFiltOpen(false); }}><span>{g === "all" ? "Усі ігри" : GAME(g)}</span>{game === g && <Check size={18} aria-hidden="true" />}</button>)}</div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
