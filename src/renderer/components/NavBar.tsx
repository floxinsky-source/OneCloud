// Горизонтальная навигация под шапкой: разделы с иконками, активный пункт — красная
// «таблетка», которая перетекает между пунктами (Framer Motion layoutId, spring).
// Слева — назад/вперёд по истории переходов, справа — аватар/ник или кнопка «Войти».
import { motion } from "framer-motion";
import { useState } from "react";
import { api } from "../api";
import { bigArtwork } from "../lib/format";
import { useApp, type Page } from "../store";
import { Spinner } from "./Icons";
import {
  ChartIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  CloseIcon,
  FeedIcon,
  HeartIcon,
  HomeIcon,
  ListPlusIcon,
  LogoutIcon,
  MusicNoteIcon,
  QueueIcon,
  SearchIcon,
  SettingsIcon,
} from "./Icons";

interface NavItem {
  key: Page | "queue";
  label: string;
  icon: (size: number) => React.ReactNode;
}

const ITEMS: NavItem[] = [
  { key: "home", label: "Главная", icon: (s) => <HomeIcon size={s} /> },
  { key: "feed", label: "Лента", icon: (s) => <FeedIcon size={s} /> },
  { key: "search", label: "Поиск", icon: (s) => <SearchIcon size={s} /> },
  { key: "charts", label: "Чарты", icon: (s) => <ChartIcon size={s} /> },
  { key: "likes", label: "Лайки", icon: (s) => <HeartIcon size={s} /> },
  { key: "playlists", label: "Плейлисты", icon: (s) => <MusicNoteIcon size={s} /> },
  { key: "mine", label: "Мои плейлисты", icon: (s) => <ListPlusIcon size={s} /> },
  { key: "history", label: "История", icon: (s) => <ClockIcon size={s} /> },
  { key: "queue", label: "Очередь", icon: (s) => <QueueIcon size={s} /> },
  { key: "settings", label: "Настройки", icon: (s) => <SettingsIcon size={s} /> },
];

function NavPillButton({
  item,
  active,
  onClick,
}: {
  item: NavItem;
  active: boolean;
  onClick: () => void;
}) {
  // «Очередь» — тоггл, не страница: у него свой бейдж без layoutId, чтобы не конфликтовать
  // с активным пунктом страницы (layoutId должен быть уникален на экране)
  const isQueue = item.key === "queue";
  return (
    <button
      className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12.5px] font-semibold whitespace-nowrap transition-colors ${
        active ? "text-white" : "text-white/55 hover:text-white/90"
      }`}
      onClick={onClick}
    >
      {active && !isQueue && (
        <motion.span
          layoutId="nav-pill"
          className="absolute inset-0 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.2)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.55)]"
          style={{ boxShadow: "0 0 18px rgba(var(--oc-accent-rgb, 225, 6, 19),0.35), inset 0 0 12px rgba(var(--oc-accent-rgb, 225, 6, 19),0.12)" }}
          transition={{ type: "spring", stiffness: 420, damping: 32 }}
        />
      )}
      {active && isQueue && (
        <span
          className="absolute inset-0 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.2)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.55)]"
          style={{ boxShadow: "0 0 18px rgba(var(--oc-accent-rgb, 225, 6, 19),0.35), inset 0 0 12px rgba(var(--oc-accent-rgb, 225, 6, 19),0.12)" }}
        />
      )}
      <span className="relative z-10 flex items-center gap-1.5">
        {item.icon(active ? 15 : 14)}
        {item.label}
      </span>
    </button>
  );
}

export function NavBar() {
  const page = useApp((s) => s.page);
  const queueOpen = useApp((s) => s.queueOpen);
  const profile = useApp((s) => s.profile);
  const backLen = useApp((s) => s.backStack.length);
  const fwdLen = useApp((s) => s.fwdStack.length);
  const goBack = useApp((s) => s.goBack);
  const goForward = useApp((s) => s.goForward);
  const setPage = useApp((s) => s.setPage);
  const toggleQueue = useApp((s) => s.toggleQueue);
  const doLogin = useApp((s) => s.doLogin);
  const doLogout = useApp((s) => s.doLogout);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);

  return (
    <nav className="liquid liquid-deep relative z-40 shrink-0 h-11 flex items-center gap-2 px-3 border-b border-white/[0.06]">
      {/* назад / вперёд */}
      <div className="flex items-center gap-0.5 mr-1">
        <motion.button
          className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/[0.08] transition disabled:opacity-25 disabled:hover:bg-transparent"
          title="Назад"
          disabled={!backLen}
          onClick={goBack}
          whileTap={{ scale: 0.88 }}
        >
          <ChevronLeftIcon size={16} />
        </motion.button>
        <motion.button
          className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/[0.08] transition disabled:opacity-25 disabled:hover:bg-transparent"
          title="Вперёд"
          disabled={!fwdLen}
          onClick={goForward}
          whileTap={{ scale: 0.88 }}
        >
          <ChevronRightIcon size={16} />
        </motion.button>
      </div>

      {/* разделы */}
      <div className="flex items-center gap-0.5 overflow-x-auto thin-scroll">
        {ITEMS.map((item) => {
          const active = item.key === "queue" ? queueOpen : item.key === page;
          return (
            <NavPillButton
              key={item.key}
              item={item}
              active={active}
              onClick={() => {
                if (item.key === "queue") toggleQueue();
                else setPage(item.key as Page);
              }}
            />
          );
        })}
      </div>

      <div className="flex-1" />

      {/* профиль */}
      <div className="relative no-drag shrink-0">
        {profile ? (
          <button
            className="flex items-center gap-2 rounded-xl p-1 pr-2.5 hover:bg-white/[0.07] transition"
            onClick={() => setMenuOpen((v) => !v)}
          >
            <img
              src={bigArtwork(profile.avatar_url, "t50x50") ?? ""}
              alt=""
              className="w-7 h-7 rounded-full object-cover bg-[#101012]"
            />
            <span className="text-[12.5px] font-semibold text-white/90 max-w-[130px] truncate">
              {profile.username}
            </span>
          </button>
        ) : (
          <button
            className="flex items-center gap-2 h-8 px-3.5 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.8)] hover:bg-[rgb(var(--oc-accent-rgb,225,6,19))] text-[12.5px] font-semibold transition disabled:opacity-60"
            onClick={() => {
              setLoginBusy(true);
              void doLogin().finally(() => setLoginBusy(false));
            }}
          >
            {loginBusy ? <Spinner size={13} /> : null}
            Войти
          </button>
        )}
        {menuOpen && profile && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.16 }}
              className="absolute right-0 top-10 w-56 glass glass-blur rounded-2xl p-2 z-50"
            >
              <div className="px-3 py-2 text-[12px] text-white/50 truncate">
                {profile.full_name && profile.full_name !== profile.username ? `${profile.full_name} · ` : ""}
                @{profile.username}
              </div>
              <button
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] text-white/80 hover:bg-white/[0.07] transition"
                onClick={() => {
                  setMenuOpen(false);
                  if (profile.permalink_url) api().openExternal(profile.permalink_url);
                }}
              >
                <LogoutIcon size={16} className="rotate-180" />
                Профиль SoundCloud
              </button>
              <button
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] text-[rgb(var(--oc-accent-rgb,225,6,19))] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.1)] transition"
                onClick={() => {
                  setMenuOpen(false);
                  void doLogout();
                }}
              >
                <CloseIcon size={15} />
                Выйти
              </button>
            </motion.div>
          </>
        )}
      </div>
    </nav>
  );
}
