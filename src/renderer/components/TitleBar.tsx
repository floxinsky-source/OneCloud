// Своё безрамочное окно: логотип, поиск с горячей клавишей Ctrl+K и живыми подсказками,
// кнопки окна. Профиль и навигация живут в NavBar ниже; здесь только шапка окна.
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight, CircleUserRound } from "lucide-react";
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

import { SC_LINK } from "../store/slices/search";
import { Cover } from "./Cover";

export function TitleBar() {
  const profile = useApp(s=>s.profile??s.librarySource);
  const canBack = useApp(s=>s.backStack.length > 0);
  const canGo = useApp(s=>s.fwdStack.length > 0);
  const query = useApp((s) => s.query);
  const setQuery = useApp((s) => s.setQuery);
  const handleLink = useApp((s) => s.handleLink);
  const runSearch = useApp((s) => s.runSearch);
  const setPage = useApp((s) => s.setPage);
  const [maximized, setMaximized] = useState(false);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [highlight,selectHint]=useState(-1);
  const byLine=useApp(s=>s.lineSearch);
  const tab=useApp(s=>s.searchTab);
  useEffect(()=>selectHint(-1),[query,tab,focused]);
  const found=useApp(s=>s.searchTab==="tracks"?s.results.tracks?.items:undefined);
  const hints=focused && !byLine && query.trim().length>=3 ? (found?.slice(0,4)??[]) as ScTrack[] : [];

  useEffect(() => {
    void api().isMaximized().then(setMaximized);
    return api().onMaximizedChanged(setMaximized);
  }, []);

  // Подсказки используют результаты основного поиска без второго запроса.
  // Ctrl+K — фокус в поиск из любого места приложения
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code==="KeyK") {
        if (document.querySelector('[aria-modal=true]')) return;
        if (useApp.getState().fullscreen) useApp.getState().setFullscreen(false);
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="drag oc-top">
      <button className="oc-wordmark" aria-label="OneCloud · Главная" onClick={()=>setPage("home")}>
        <StarLogo size={35}/><span>OneCloud</span>
      </button>
      <div className="oc-history">
        <button className="oc-icon" aria-label="Назад" disabled={!canBack} onClick={()=>useApp.getState().goBack()}><ChevronLeft size={19}/></button>
        <button className="oc-icon" aria-label="Вперёд" disabled={!canGo} onClick={()=>useApp.getState().goForward()}><ChevronRight size={19}/></button>
      </div>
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
            id="oc-search" aria-label="Поиск музыки" role="combobox" aria-autocomplete="list"
            aria-controls={hints.length?"oc-hints":undefined} aria-expanded={hints.length>0}
            aria-activedescendant={hints[highlight]?"oc-hint-"+hints[highlight].id:undefined}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing)return;
              if (hints.length && (e.key==="ArrowDown"||e.key==="ArrowUp")){
                e.preventDefault();
                selectHint(prev=>e.key==="ArrowDown"?(prev+1)%hints.length:prev<=0?hints.length-1:prev-1);
                return;
              }
              if (e.key === "Enter") {
                e.preventDefault();
                if (hints[highlight]){
                  useApp.getState().playTrack(hints[highlight]);
                  inputRef.current?.blur();
                  return;
                }
                // ссылка — resolve; обычный запрос — ищем сразу, не ждём дебаунс
                const q = e.currentTarget.value.trim();
                if (SC_LINK.test(q)) void handleLink();
                else if (q) {
                  if(useApp.getState().page!=="search")setPage("search");
                  const st=useApp.getState();
                  if(!st.results[st.searchTab])void runSearch();
                }
                inputRef.current?.blur();
              }
              if (e.key === "Escape") {
                e.stopPropagation();
                inputRef.current?.blur();
              }
            }}
            onFocus={() => setFocused(true)}
            onBlur={()=>setFocused(false)}
            placeholder={byLine?"Вставь строчку из песни":tab==="playlists"?"Плейлист или ссылка SoundCloud":tab==="users"?"Найди исполнителя":"Треки, артисты, плейлисты или ссылка"}
            className="w-full h-9 rounded-xl bg-white/[0.06] border border-white/[0.08] pl-9 pr-16 text-[13px] text-white placeholder-white/35 outline-none focus:border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] focus:bg-white/[0.09] transition"
          />
          {!focused && !query && (
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded-md border border-white/[0.14] text-[10px] font-bold text-white/45 tabular-nums">
              Ctrl K
            </span>
          )}
          {query && (
            <button
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white" aria-label="Очистить поиск"
              onClick={() => {
                setQuery("");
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
              tabIndex={-1} onMouseDown={(e)=>e.preventDefault()} onClick={()=>{
                void handleLink();
                inputRef.current?.blur();
              }}
            >
              <LinkIcon size={16} className="text-[rgb(var(--oc-accent-rgb,225,6,19))]" />
              <span className="text-[13px] font-semibold text-white/85 truncate">Открыть ссылку SoundCloud</span>
            </button>
          )}
          {focused && hints.length > 0 && !SC_LINK.test(query.trim()) && (
            <div role="listbox" id="oc-hints" aria-label="Подсказки" className="absolute left-0 right-0 top-[calc(100%+6px)] rounded-xl bg-[#0e0e10]/97 border border-white/[0.12] overflow-hidden z-50 shadow-[0_12px_40px_rgba(0,0,0,0.6)]">
              {hints.map((t,i) => (
                <button
                  key={t.id} role="option" aria-selected={i===highlight} id={"oc-hint-"+t.id}
                  onPointerEnter={()=>selectHint(i)}
                  className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-white/[0.07] transition"
                  tabIndex={-1} onMouseDown={(e)=>e.preventDefault()} onClick={()=>{
                    useApp.getState().playTrack(t);
                    inputRef.current?.blur();
                  }}
                >
                  <Cover url={t.artwork_url} id={t.id} className="w-9 h-9 rounded-lg shrink-0" size="t120x120"/>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[12.5px] font-bold text-white/90 truncate">{t.title}</span>
                    <span className="block text-[11px] text-white/45 truncate">{t.user?.username}</span>
                  </span>
                </button>
              ))}
              <button
                className="w-full px-3 py-2 text-left text-[12px] font-semibold text-white/55 hover:text-white hover:bg-white/[0.07] transition border-t border-white/[0.08]"
                tabIndex={-1} onMouseDown={(e)=>e.preventDefault()} onClick={()=>{
                  setPage("search");
                  inputRef.current?.blur();
                }}
              >
                Показать все результаты
              </button>
            </div>
          )}
        </motion.div>
      </div>

      <button className="oc-profile" aria-label="Аккаунты и сервисы" onClick={()=>useApp.getState().openAccounts()}>
        {profile?.avatar_url ? <img alt="" src={profile.avatar_url}/> : <CircleUserRound size={18}/>}
        <span>{profile?.username ?? "Аккаунты"}</span>
      </button>
      {/* кнопки окна */}
      <div className="flex items-center gap-1 no-drag ml-1">
        <WinButton onClick={() => api().minimize()} title="Свернуть">
          <MinimizeIcon size={15} />
        </WinButton>
        <WinButton onClick={() => api().toggleMaximize()} title={maximized ? "Восстановить" : "Развернуть"}>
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
      aria-label={title}
      onClick={onClick}
      className={`p-2 rounded-lg text-white/60 transition ${
        danger ? "hover:bg-[rgb(var(--oc-accent-rgb,225,6,19))] hover:text-white" : "hover:bg-white/[0.09] hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}
