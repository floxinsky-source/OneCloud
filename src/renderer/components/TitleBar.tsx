// Своё безрамочное окно: логотип, поиск с горячей клавишей Ctrl+K и кнопки окна.
// Профиль и навигация живут в NavBar ниже; здесь только шапка окна.
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { api } from "../api";
import { useApp } from "../store";
import {
  CloseIcon,
  MaximizeIcon,
  MinimizeIcon,
  RestoreIcon,
  SearchIcon,
  StarLogo,
} from "./Icons";

export function TitleBar() {
  const query = useApp((s) => s.query);
  const setQuery = useApp((s) => s.setQuery);
  const handleLink = useApp((s) => s.handleLink);
  const runSearch = useApp((s) => s.runSearch);
  const setPage = useApp((s) => s.setPage);
  const [maximized, setMaximized] = useState(false);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void api().isMaximized().then(setMaximized);
    return api().onMaximizedChanged(setMaximized);
  }, []);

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
              }
              if (e.key === "Escape") inputRef.current?.blur();
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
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
                inputRef.current?.focus();
              }}
            >
              <CloseIcon size={13} />
            </button>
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
