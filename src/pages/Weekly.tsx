import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import PillTrack from "@/components/PillTrack";
import { useOnline } from "@/hooks/useMediaOnline";
import { fetchParsers, parserHealth, PARSER_NAMES, type ParserState } from "@/lib/dashboardInsights";
import { plural } from "@/lib/dashboardInsights";
import { fetchWeekly, type Weekly as W } from "@/lib/predictionsApi";
import "@/styles/v3-predictor.css";

/** «Тижневий звіт» (design «Тижневий звіт»): one week — my bank, the predictor, the channels of the week, reading the posts, the data sources. */
const range = (w: number) => {
  const to = new Date(Date.now() - w * 7 * 86_400_000), from = new Date(to.getTime() - 6 * 86_400_000);
  const d = (x: Date, m = true) => x.toLocaleDateString("uk-UA", { day: "numeric", ...(m ? { month: "short" } : {}), timeZone: "Europe/Kyiv" });
  return from.getMonth() === to.getMonth() ? `${d(from, false)}–${d(to)}` : `${d(from)} – ${d(to)}`;
};
const pct = (v: number | null | undefined) => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toLocaleString("uk-UA", { maximumFractionDigits: 1 })}%`);
const tone = (v: number | null | undefined) => (v == null || v === 0 ? "" : v > 0 ? "is-ok" : "is-bad");

export default function Weekly() {
  const online = useOnline();
  const [w, setW] = useState(0);
  const [d, setD] = useState<W | null>(null);
  const [parsers, setParsers] = useState<ParserState[] | null>(null);
  const [err, setErr] = useState("");
  const load = (k: number) => { setD(null); fetchWeekly(k).then((x) => { setD(x); setErr(""); }).catch((e) => setErr((e as Error).message)); };
  useEffect(() => { load(w); }, [w]);
  useEffect(() => { fetchParsers().then(setParsers).catch(() => setParsers([])); }, []);
  const cur = d?.mine.currency === "USD" ? "$" : "₴";
  return (
    <div className="v3-page v3-pay v3-pr">
      <section className="v3-hero v3-hero-row">
        <div><h1 className="v3-title">Тижневий звіт</h1><p className="v3-subtitle">Що було за тиждень: канали, предиктор, гроші, розпізнавання</p></div>
        <div className="v3-chips"><button type="button" className="v3-chip v3-pr-ic" disabled={!online} onClick={() => load(w)} aria-label="Оновити"><RefreshCw size={15} aria-hidden="true" /></button></div>
      </section>
      <div className="v3-pay-tabs v3-mx-tabs v3-pr-tabs" role="tablist" aria-label="Тиждень">
        <PillTrack active={w} />
        {[0, 1, 2].map((k) => <button key={k} type="button" role="tab" aria-selected={w === k} className={`v3-pay-tab${w === k ? " is-on" : ""}`} onClick={() => setW(k)}><span>{range(k)}</span></button>)}
      </div>
      {err && !d ? <div className="v3-dcard v3-uerror" role="alert"><span className="v3-uerror-ico" aria-hidden="true">!</span><strong>Не вдалося завантажити</strong><code className="v3-uerror-code">{err}</code></div>
      : !d ? <div className="v3-pr-list" aria-hidden="true">{[0, 1, 2].map((i) => <div key={i} className="v3-pr-card v3-pr-pad is-skel"><span className="v3-skel v3-skel-light" /><span className="v3-skel v3-skel-light" /></div>)}</div>
      : <div className="v3-pr-report">
        <div className="v3-pr-two">
          <div className="v3-pr-bank"><span>Мій банк за тиждень</span><b>{d.mine.won + d.mine.lost ? `${d.mine.profit > 0 ? "+" : d.mine.profit < 0 ? "−" : ""}${Math.abs(Math.round(d.mine.profit)).toLocaleString("uk-UA")} ${cur}` : "—"}</b><small>{d.mine.won + d.mine.lost ? `ROI ${pct(d.mine.roi)} · ${d.mine.won}–${d.mine.lost}` : "ставок не було"}</small></div>
          <div className="v3-pr-card v3-pr-pad v3-pr-kpi"><span>Предиктор</span><strong className={tone(d.predictor.tips.roi)}>{d.predictor.tips.won + d.predictor.tips.lost ? `${d.predictor.tips.won}–${d.predictor.tips.lost}` : "—"}</strong><small>{d.predictor.tips.won + d.predictor.tips.lost ? `поради · ROI ${pct(d.predictor.tips.roi)}` : `${d.predictor.matches} ${plural(d.predictor.matches, "матч", "матчі", "матчів")}, порад не було`}</small></div>
        </div>
        <div className="v3-pr-card"><div className="v3-pr-rh v3-pr-padh"><b>Канали тижня</b><small>3+ прогнози</small></div>
          {!d.channels.length ? <p className="v3-pr-foot">За тиждень жоден канал не мав 3+ розрахованих прогнозів.</p>
            : d.channels.slice(0, 6).map((c) => <div key={c.handle} className="v3-pr-myr"><span><b>{c.title}</b><small>{c.won}–{c.lost}{c.clv != null ? ` · CLV ${pct(c.clv)}` : ""}{c.inPredictor ? "" : " · не впливає на предиктор"}</small></span><b className={`v3-wk-v ${tone(c.roi)}`}>{pct(c.roi)}</b></div>)}</div>
        <div className="v3-pr-card v3-pr-pad"><b>Предиктор</b>
          <span className="v3-pr-w is-3"><span><small>Фаворит вигравав</small><b>{d.predictor.favourite != null ? `${d.predictor.favourite}%` : "—"}</b></span><span><small>CLV порад</small><b className={tone(d.predictor.clv)}>{pct(d.predictor.clv)}</b></span><span><small>Brier</small><b>{d.predictor.brier != null ? String(d.predictor.brier).replace(".", ",") : "—"}</b></span></span>
          <span className="v3-pr-note">{d.predictor.matches} {plural(d.predictor.matches, "матч", "матчі", "матчів")} зіграно{d.predictor.best ? ` · найкраще — ${d.predictor.best.kind} (${d.predictor.best.won}–${d.predictor.best.lost})` : ""}{d.predictor.worst ? `, найгірше — ${d.predictor.worst.kind} (${d.predictor.worst.won}–${d.predictor.worst.lost})` : ""}.</span></div>
        <div className="v3-pr-card"><div className="v3-pr-rh v3-pr-padh"><b>Розпізнавання постів</b></div>
          <div className="v3-pr-myr"><span><b>Прочитано правильно</b><small>{d.reading.posts} {plural(d.reading.posts, "пост", "пости", "постів")} · перевірено {d.reading.checked}</small></span><b className={`v3-wk-v ${d.reading.right != null && d.reading.right >= 90 ? "is-ok" : ""}`}>{d.reading.right != null ? `${d.reading.right}%` : "—"}</b></div>
          <div className="v3-pr-myr"><span><b>Ви виправили</b><small>{d.reading.topFix ? `найчастіше «${d.reading.topFix}»` : "постів, які ШІ прочитав неправильно"}</small></span><b className="v3-wk-v">{d.reading.fixed}</b></div>
          <div className="v3-pr-myr"><span><b>Розбіжності з рахунком</b><small>{d.reading.mismatchesOpen ? `${d.reading.mismatches - d.reading.mismatchesOpen} розібрано, ${d.reading.mismatchesOpen} чекає` : "усі розібрано"}</small></span><b className={`v3-wk-v ${d.reading.mismatchesOpen ? "is-warn" : ""}`}>{d.reading.mismatches}</b></div></div>
        {!!parsers?.length && <div className="v3-pr-card"><div className="v3-pr-rh v3-pr-padh"><b>Джерела даних</b><small>зараз</small></div>
          {parsers.map((p) => { const h = parserHealth(p); return <div key={p.name} className="v3-pr-myr"><span><b>{PARSER_NAMES[p.name] || p.name}</b><small>{p.paused ? "зупинено вручну" : h === "down" ? "не відповідає" : h === "flaky" ? "зі збоями за 30 хв" : "відповідає"}</small></span><b className={`v3-wk-v ${p.paused ? "" : h === "ok" ? "is-ok" : "is-bad"}`}>{p.paused ? "зупинено" : h === "ok" ? "працює" : h === "down" ? "не працює" : "збої"}</b></div>; })}</div>}
      </div>}
    </div>
  );
}
