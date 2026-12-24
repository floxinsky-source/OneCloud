// Своё безрамочное окно: логотип, поиск с горячей клавишей Ctrl+K и живыми подсказками,
// кнопки окна. Профиль и навигация живут в NavBar ниже; здесь только шапка окна.
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { api } from "../api";
import { useApp } from "../store";
import {
  CloseIcon,
  LinkIcon,
  MaximizeIcon,
  MinimizeIcon,
  RestoreIcon,
  SearchIcon,
  StarLogo,
} from "./Icons";
import type { ScTrack } from "../../shared/types";

const SC_LINK = /^https:\/\/(www\.|m\.)?soundcloud\.com\//;

export function TitleBar() {
  const query = useApp((s) => s.query);
  const setQuery = useApp((s) => s.setQuery);
  const handleLink = useApp((s) => s.handleLink);
  const runSearch = useApp((s) => s.runSearch);
  const setPage = useApp((s) => s.setPage);
  const [maximized, setMaximized] = useState(false);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // живые подсказки: топ-4 трека по мере ввода (дебаунс 300мс, кэш по запросу)
  const [hints, setHints] = useState<ScTrack[]>([]);
  const hintsReqRef = useRef(0);

  useEffect(() => {
    void api().isMaximized().then(setMaximized);
    return api().onMaximizedChanged(setMaximized);
  }, []);

  // живые подсказки под поиском
  useEffect(() => {
    const q = query.trim();
    if (!focused || q.length < 3 || SC_LINK.test(q)) {
      setHints([]);
      return;
    }
    const req = ++hintsReqRef.current;
    const timer = window.setTimeout(() => {
      void api()
        .search(q, "tracks")
        .then((r) => {
          if (hintsReqRef.current !== req) return;
          setHints((r.tracks ?? []).slice(0, 4));
        })
        .catch(() => {
          if (hintsReqRef.current === req) setHints([]);
        });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query, focused]);

  // Ctrl+K — фокус в поиск из любого места приложения
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="drag liquid liquid-deep relative z-40 h-12 shrink-0 flex items-center gap-3 px-4 border-b border-white/[0.08]">
      {/* логотип */}
      <button className="flex items-center gap-2.5 no-drag" onClick={() => setPage("home")}>
        <StarLogo size={24} />
        <span className="font-extrabold text-[15px] tracking-wide text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.4)]">
          OneCloud <span className="text-[rgb(var(--oc-accent-rgb,225,6,19))] font-semibold">music</span>
        </span>
      </button>

      {/* поиск по центру: раскрывается при фокусе */}
      <div className="flex-1 flex justify-center">
        <motion.div
          className="no-drag relative"
          animate={{ width: focused ? "min(560px, 90%)" : "min(460px, 80%)" }}
          transition={{ type: "spring", stiffness: 380, damping: 32 }}
        >
          <SearchIcon size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                // ссылка — resolve; обычный запрос — ищем сразу, не ждём дебаунс
                const q = e.currentTarget.value.trim();
                if (/^https:\/\/(www\.|m\.)?soundcloud\.com\//.test(q)) void handleLink();
                else if (q) void runSearch();
                setHints([]);
                inputRef.current?.blur();
              }
              if (e.key === "Escape") {
                setHints([]);
                inputRef.current?.blur();
              }
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => {
              // задержка, чтобы клик по подсказке успел сработать до скрытия списка
              window.setTimeout(() => setFocused(false), 140);
            }}
            placeholder="Трек, плейлист, артист или ссылка SoundCloud…"
            className="w-full h-9 rounded-xl bg-white/[0.06] border border-white/[0.08] pl-9 pr-16 text-[13px] text-white placeholder-white/35 outline-none focus:border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] focus:bg-white/[0.09] transition"
          />
          {!focused && !query && (
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded-md border border-white/[0.14] text-[10px] font-bold text-white/45 tabular-nums">
              Ctrl K
            </span>
          )}
          {query && (
            <button
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
              onClick={() => {
                setQuery("");
                setHints([]);
                inputRef.current?.focus();
              }}
            >
              <CloseIcon size={13} />
            </button>
          )}

          {/* живые подсказки: топ-4 трека или «открыть ссылку» */}
          {focused && SC_LINK.test(query.trim()) && (
            <button
              className="absolute left-0 right-0 top-[calc(100%+6px)] flex items-center gap-3 px-3 py-2.5 rounded-xl bg-[#0e0e10]/97 border border-white/[0.12] text-left hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] transition z-50"
              onMouseDown={(e) => {
                e.preventDefault();
                void handleLink();
                inputRef.current?.blur();
              }}
            >
              <LinkIcon size={16} className="text-[rgb(var(--oc-accent-rgb,225,6,19))]" />
              <span className="text-[13px] font-semibold text-white/85 truncate">Открыть ссылку SoundCloud</span>
            </button>
          )}
          {focused && hints.length > 0 && !SC_LINK.test(query.trim()) && (
            <div className="absolute left-0 right-0 top-[calc(100%+6px)] rounded-xl bg-[#0e0e10]/97 border border-white/[0.12] overflow-hidden z-50 shadow-[0_12px_40px_rgba(0,0,0,0.6)]">
              {hints.map((t) => (
                <button
                  key={t.id}
                  className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-white/[0.07] transition"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    useApp.getState().playTrack(t);
                    setHints([]);
                    inputRef.current?.blur();
                  }}
                >
                  <img
                    src={t.artwork_url?.replace("-large.", "-t120x120.") ?? ""}
                    alt=""
                    className="w-9 h-9 rounded-lg object-cover bg-[#101012] shrink-0"
                    loading="lazy"
                  />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[12.5px] font-bold text-white/90 truncate">{t.title}</span>
                    <span className="block text-[11px] text-white/45 truncate">{t.user?.username}</span>
                  </span>
                </button>
              ))}
              <button
                className="w-full px-3 py-2 text-left text-[12px] font-semibold text-white/55 hover:text-white hover:bg-white/[0.07] transition border-t border-white/[0.08]"
                onMouseDown={(e) => {
                  e.preventDefault();
                  void runSearch();
                  setPage("search");
                  setHints([]);
                  inputRef.current?.blur();
                }}
              >
                Показать все результаты →
              </button>
            </div>
          )}
        </motion.div>
      </div>

      {/* кнопки окна */}
      <div className="flex items-center gap-1 no-drag ml-1">
        <WinButton onClick={() => api().minimize()} title="Свернуть">
          <MinimizeIcon size={15} />
        </WinButton>
        <WinButton onClick={() => api().toggleMaximize()} title="Развернуть">
          {maximized ? <RestoreIcon size={15} /> : <MaximizeIcon size={14} />}
        </WinButton>
        <WinButton danger onClick={() => api().close()} title="Закрыть">
          <CloseIcon size={15} />
        </WinButton>
      </div>
    </header>
  );
}

function WinButton({
  children,
  onClick,
  title,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
  danger?: boolean;
}) {
  return (
    <button
      title={title}
      onClick={onClick}
      className={`p-2 rounded-lg text-white/60 transition ${
        danger ? "hover:bg-[rgb(var(--oc-accent-rgb,225,6,19))] hover:text-white" : "hover:bg-white/[0.09] hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}
