// Граница ошибок React: если любой компонент упадёт (например, кривой объект текстов
// из старого кэша), вместо белого экрана пользователь увидит аккуратную заглушку
// в стиле приложения с кнопкой «Перезагрузить».
import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // в консоль — для devtools; в main не гоняем, чтобы не шуметь в логах релиза
    console.error("[ErrorBoundary]", error, info.componentStack);
  }

  private reload = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div
        className="h-full w-full flex items-center justify-center p-8"
        style={{ background: "radial-gradient(120% 90% at 50% 0%, rgba(225, 6, 19, 0.14), rgba(5, 5, 5, 1) 70%)" }}
      >
        <div className="glass glow-ring w-full max-w-[520px] p-7 text-center">
          <div className="text-[40px] leading-none mb-3"><svg width="1em" height="1em" viewBox="0 0 24 24" fill="currentColor" style={{ display: "inline", verticalAlign: "-0.12em" }}><path d="M12 2 1 21h22ZM11 9h2v6h-2Zm0 8h2v2h-2Z" /></svg></div>
          <div className="text-[18px] font-extrabold mb-2">Что-то сломалось на экране</div>
          <div className="text-[13px] text-white/60 leading-relaxed mb-1">
            Интерфейс восстановится после перезагрузки приложения. Музыка и настройки не пострадают.
          </div>
          <div className="mt-4 mb-5 rounded-xl bg-white/[0.05] border border-white/[0.08] p-3 text-left text-[11.5px] font-mono text-white/50 break-words max-h-28 overflow-y-auto thin-scroll">
            {String(error.message || error).slice(0, 500)}
          </div>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              className="btn-accent px-6 py-2.5 rounded-xl text-[13px] font-bold"
              onClick={this.reload}
            >
              Перезагрузить
            </button>
          </div>
        </div>
      </div>
    );
  }
}
