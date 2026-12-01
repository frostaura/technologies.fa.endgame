import { Component, type ReactNode } from "react";
import { ui } from "./ui.ts";

/**
 * Holds a page that fails while it draws: the site's header and footer stay painted around it, and
 * the page says plainly that it did not load, with a way to try again — never a blank white window.
 * `resetKey` (the address) clears it, so moving to another page tries afresh.
 */
export class PageError extends Component<{ children: ReactNode; resetKey: string }, { failed: string | null }> {
  state = { failed: null as string | null };

  static getDerivedStateFromError(): { failed: string } {
    return { failed: "failed" };
  }

  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: null });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className={`${ui.container} py-12`}>
        <div role="alert" className={`${ui.card} max-w-read p-6`} data-testid="page-error">
          <p className="font-display text-xl font-semibold text-ink">This page did not finish loading</p>
          <p className="mt-2 text-sm text-ink-body">Something on it failed to draw. Nothing you have done is lost: your progress is kept on this device.</p>
          <p className="mt-5">
            <button type="button" className={ui.primary} onClick={() => window.location.reload()}>Try again</button>
          </p>
        </div>
      </div>
    );
  }
}
