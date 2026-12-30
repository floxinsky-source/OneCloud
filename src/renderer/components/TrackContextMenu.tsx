// Контекстное меню трека (правый клик или кнопка «...»): играть, играть следующим,
// в очередь, в плейлист, лайк, страница трека/артиста, метаданные (теги/оценка/заметка),
// «Поделиться в Telegram», открыть на SoundCloud, скопировать ссылку.
// Появление с анимацией, закрытие по клику вне / Esc / скроллу.
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "../api";
import { useApp } from "../store";
import {
  EditIcon,
  ExternalIcon,
  HeartIcon,
  ListPlusIcon,
  MusicNoteIcon,
  PlayIcon,
  PlusIcon,
  QueueIcon,
} from "./Icons";

const WIDTH = 240;

function Item({
  icon,
  label,
  danger,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] transition ${
        danger ? "text-[rgb(var(--oc-accent-rgb,225,6,19))] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.12)]" : "text-white/85 hover:bg-white/[0.08]"
      }`}
      onClick={onClick}
    >
      <span className={danger ? "text-[rgb(var(--oc-accent-rgb,225,6,19))]" : "text-white/55"}>{icon}</span>
      {label}
    </button>
  );
}

export function TrackContextMenu() {
  const menu = useApp((s) => s.menu);
  const closeMenu = useApp((s) => s.closeMenu);
  const liked = useApp((s) => (s.menu ? Boolean(s.likedIds[s.menu.track.id]) : false));
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const ref = useRef<HTMLDivElement>(null);

  // позиция с «откидыванием» от краёв окна
  useLayoutEffect(() => {
    if (!menu) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const x = Math.min(menu.x + 6, w - WIDTH - 12);
    const y = Math.min(menu.y + 4, h - (ref.current?.offsetHeight??430) - 12);
    setPos({ x: Math.max(10, x), y: Math.max(10, y) });
  }, [menu]);

  // закрытие: клик вне, Esc (в App), скролл страниц
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) closeMenu();
    };
    const onScroll=(e:WheelEvent)=>{ if(!ref.current?.contains(e.target as Node))closeMenu(); };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("wheel", onScroll, { passive: true });
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("wheel", onScroll);
    };
  }, [menu, closeMenu]);

  if (!menu) return null;
  const st = () => useApp.getState();
  const t = menu.track;
  // «Играть» ставит в очередь весь список, из которого вызвали меню (поиск/плейлист/секция),
  // чтобы после трека «следующий» продолжал по списку, а не упирался в единственный трек
  const playList = menu.list?.length ? menu.list : [t];
  const playAt = menu.list?.length ? Math.max(0, menu.list.findIndex((x) => x.id === t.id)) : 0;

  const act = (fn: () => void) => () => {
    closeMenu();
    fn();
  };

  return (
    <AnimatePresence>
      {menu && (
        <motion.div
          key="ctx-menu"
          ref={ref}
          initial={{ opacity: 0, scale: 0.94, y: -6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -6 }}
          transition={{ type: "spring", stiffness: 480, damping: 30 }}
          aria-label="Меню трека" className="oc-track-menu fixed z-[80] glass glass-blur rounded-2xl p-1.5 shadow-[0_16px_50px_rgba(0,0,0,0.6)]"
          style={{ left: pos.x, top: pos.y, width: WIDTH }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className="px-3 py-2 text-[12px] font-bold text-white/70 truncate border-b border-white/[0.06] mb-1">
            {t.title}
          </div>
          <Item icon={<PlayIcon size={15} />} label="Играть" onClick={act(() => st().playNow(playList, playAt))} />
          <Item
            icon={<QueueIcon size={15} className="rotate-180" />}
            label="Играть следующим"
            onClick={act(() => st().playNext(t))}
          />
          <Item icon={<PlusIcon size={15} />} label="Добавить в очередь" onClick={act(() => st().addToQueue(t))} />
            <Item
              icon={<ListPlusIcon size={15} />}
              label="Добавить в плейлист"
              onClick={act(() => st().openPicker(t))}
            />

          <Item
            icon={<HeartIcon size={15} filled={liked} />}
            label={liked ? "Убрать лайк" : "Лайк"}
            onClick={act(() => void st().toggleLike(t))}
          />
          <Item
            icon={<EditIcon size={15} />}
            label="Заметка / теги / оценка"
            onClick={act(() => st().openMetaModal(t))}
          />
          <div className="h-px bg-white/[0.06] my-1" />
          <Item
            icon={<MusicNoteIcon size={15} />}
            label="Страница трека"
            onClick={act(() => void st().openTrackPage(t))}
          />
          {t.user?.id > 0 && (
            <Item
              icon={<ExternalIcon size={15} />}
              label="Страница артиста"
              onClick={act(() => void st().openArtistPage(t.user.id))}
            />
          )}
          <Item
            icon={<ExternalIcon size={15} />}
            label="Поделиться в Telegram"
            onClick={act(() => {
              const url = `https://t.me/share/url?url=${encodeURIComponent(t.permalink_url)}&text=${encodeURIComponent(t.user.username + " — " + t.title)}`;
              api().openExternal(url);
            })}
          />
          <div className="h-px bg-white/[0.06] my-1" />
          <Item
            icon={<ExternalIcon size={15} />}
            label="Открыть на SoundCloud"
            onClick={act(() => t.permalink_url && window.onecloud.openExternal(t.permalink_url))}
          />
          <Item
            icon={<ExternalIcon size={15} />}
            label="Копировать ссылку"
            onClick={act(() => {
              void navigator.clipboard
                .writeText(t.permalink_url)
                .then(() => st().toast("Ссылка скопирована", "success"))
                .catch(() => st().toast("Не удалось скопировать ссылку", "error"));
            })}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
