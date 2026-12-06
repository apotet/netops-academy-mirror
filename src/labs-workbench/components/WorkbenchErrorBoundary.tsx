import React from 'react';

interface WorkbenchErrorBoundaryProps {
  readonly resetKey: string;
  readonly labLabel: string;
  readonly children: React.ReactNode;
}

interface WorkbenchErrorBoundaryState {
  readonly error: Error | null;
}

export class WorkbenchErrorBoundary extends React.Component<
  WorkbenchErrorBoundaryProps,
  WorkbenchErrorBoundaryState
> {
  state: WorkbenchErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): WorkbenchErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error(`[NetOps Studio] Render error in ${this.props.labLabel}:`, error, info.componentStack);
  }

  componentDidUpdate(prevProps: WorkbenchErrorBoundaryProps): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  private handleRetry = (): void => {
    this.setState({ error: null });
  };

  private handleResetSavedState = (): void => {
    try {
      if (this.props.resetKey === 'linux-lab') {
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const key = window.localStorage.key(i);
          if (key && (key.startsWith('netops-linux-state-v2:') || key === 'netops-linux-active-scenario-v1')) {
            keysToRemove.push(key);
          }
        }
        keysToRemove.forEach((k) => window.localStorage.removeItem(k));
        const url = new URL(window.location.href);
        url.searchParams.delete('lab');
        window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      // ignore storage/history errors
    }
    this.setState({ error: null });
  };

  render(): React.ReactNode {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="rounded-lg border border-rose-300 dark:border-rose-800/80 bg-[#fffdf9] dark:bg-[#1b1916] p-5 sm:p-6 space-y-3 text-[#1c1917] dark:text-[#f5f0e6]"
      >
        <div className="space-y-1">
          <div className="text-xs font-mono uppercase tracking-wider text-rose-700 dark:text-rose-400">
            Защитный контур стенда · {this.props.labLabel}
          </div>
          <h2 className="text-lg font-semibold">
            Не удалось отобразить текущий сценарий
          </h2>
          <p className="text-sm text-[#57534e] dark:text-[#bfb7a9]">
            Сбой изолирован внутри рабочей области — остальные разделы и стенды остались доступны.
          </p>
        </div>
        <pre className="text-xs font-mono p-3 rounded border border-[#dcd4c6] dark:border-[#35312b] bg-[#f6f3ea] dark:bg-[#131210] text-rose-800 dark:text-rose-300 overflow-x-auto">
          {this.state.error.message || String(this.state.error)}
        </pre>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={this.handleRetry}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#1e3a8a] dark:border-sky-500 bg-[#1e3a8a] dark:bg-sky-600 text-white hover:opacity-90 cursor-pointer"
          >
            Повторить отображение
          </button>
          {this.props.resetKey === 'linux-lab' && (
            <button
              type="button"
              onClick={this.handleResetSavedState}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#cfc6b4] dark:border-slate-700 bg-[#fcfaf4] dark:bg-slate-900 text-stone-800 dark:text-slate-100 hover:bg-[#ede7da] dark:hover:bg-slate-800 cursor-pointer"
            >
              Сбросить сохранённое состояние Linux Lab
            </button>
          )}
        </div>
      </div>
    );
  }
}
