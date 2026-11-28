import { Component, type ReactNode } from "react";
import { reportClientError } from "@/lib/serverErrorsApi";

/** A screen's code file is gone: the admin was deployed while this tab was open (old file names). Not a bug — reload once. */
export const isStaleChunk = (e: unknown) => /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk \S+ failed/i.test(String((e as Error)?.message ?? e));
export const reloadForNewVersion = () => {
  try { const t = Number(sessionStorage.getItem("mq-chunk-reload") || 0); if (Date.now() - t < 30_000) return false; sessionStorage.setItem("mq-chunk-reload", String(Date.now())); } catch { /* private mode */ }
  window.location.reload(); return true;
};

/**
 * Keeps the shell (header, menu) alive when a page throws while rendering.
 * Without it a single bad record turns the whole admin into a blank dark screen.
 */
export default class PageErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { if (isStaleChunk(error)) { reloadForNewVersion(); return; } console.error("[page]", error); reportClientError(error, window.location.pathname); }
  componentDidUpdate(prev: { resetKey: string }) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }); }
  render() {
    if (!this.state.error) return this.props.children;
    if (isStaleChunk(this.state.error)) return (
      <div className="v3-page">
        <div className="v3-dcard v3-uerror" role="status">
          <span className="v3-uerror-ico is-blue" aria-hidden="true">↻</span>
          <strong>Вийшла нова версія адмінки</strong>
          <span>Цей екран оновився, поки вкладка була відкрита. Перезавантажте сторінку — займе секунду.</span>
          <div><button type="button" className="v3-btn v3-btn-blue" onClick={() => window.location.reload()}>Перезавантажити</button></div>
        </div>
      </div>
    );
    return (
      <div className="v3-page">
        <div className="v3-dcard v3-uerror" role="alert">
          <span className="v3-uerror-ico" aria-hidden="true">!</span>
          <strong>Екран не вдалося показати</strong>
          <span>Щось у даних пішло не так. Інші розділи працюють — спробуйте ще раз або перейдіть в інший розділ.</span>
          <code className="v3-uerror-det">{this.state.error.message}</code>
          <div><button type="button" className="v3-btn v3-btn-blue" onClick={() => this.setState({ error: null })}>Спробувати ще раз</button></div>
        </div>
      </div>
    );
  }
}
