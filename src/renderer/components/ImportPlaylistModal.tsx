// «Импорт плейлиста»: вкладки Spotify / Яндекс Музыка / Текст / Файл.
// Разбор исходника (в main), сопоставление с SoundCloud (пачками по 3, с паузами),
// экран проверки «было → стало», выбор другого кандидата, создание локального
// плейлиста и «Лайкнуть найденные» (с лимитом скорости и отменой).
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../store";
import { formatMs } from "../lib/format";
import { Cover } from "./Cover";
import {
  CheckIcon,
  CloseIcon,
  ImportIcon,
  SearchIcon,
  Spinner,
} from "./Icons";
import type { ImportMatchResult, ImportTrackItem, ScTrack, ServiceId, ServicePlaylist } from "../../shared/types";

type Tab = "accounts" | "spotify" | "yandex" | "youtube" | "text" | "file";

/** плейлист из подключённого аккаунта */
interface AccPlaylist extends ServicePlaylist {
  service: ServiceId;
}
const SERVICE_LABEL: Partial<Record<ServiceId, string>> = { spotify: "Spotify", yandex: "Яндекс Музыка" };
type Phase = "input" | "matching" | "review";

interface Row {
  item: ImportTrackItem;
  result: ImportMatchResult | null;
  chosenId: number | null;
  checked: boolean;
  manual?: string; // ручной поисковый запрос для ненайденных
}

const TABS: { key: Tab; label: string; hint: string }[] = [
  { key: "accounts", label: "Мои аккаунты", hint: "Плейлисты из подключённых Spotify и Яндекс Музыки — выберите один и перенесите в OneCloud" },
  { key: "spotify", label: "Spotify", hint: "Ссылка на публичный плейлист open.spotify.com/playlist/…" },
  { key: "yandex", label: "Яндекс", hint: "Ссылка на публичный плейлист music.yandex.ru (users/<u>/playlists/<k> или playlists/<id>)" },
  { key: "youtube", label: "YouTube", hint: "Ссылка на публичный плейлист YouTube или YouTube Music (в адресе должно быть list=…, до ~100 видео)" },
  { key: "text", label: "Текст", hint: "Каждая строка — «Артист - Название» (скопируйте список из любого сервиса)" },
  { key: "file", label: "Файл", hint: "CSV/JSON/TXT: Exportify, TuneMyMusic, Soundiiz, простой список" },
];

export function ImportModal({
  open,
  onClose,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (title: string, tracks: ScTrack[]) => Promise<void> | void;
}) {
  const toast = useApp((s) => s.toast);
  const profile = useApp((s) => s.profile);

  const services = useApp((s) => s.services);
  const openAccounts = useApp((s) => s.openAccounts);
  const [tab, setTab] = useState<Tab>("accounts");
  const [accLists, setAccLists] = useState<AccPlaylist[]>([]);
  const [accLoading, setAccLoading] = useState(false);
  const [accError, setAccError] = useState("");
  const [picked, setPicked] = useState<AccPlaylist | null>(null);
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [fileHint, setFileHint] = useState("");
  const [phase, setPhase] = useState<Phase>("input");
  const [title, setTitle] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [expanded, setExpanded] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [liking, setLiking] = useState(false);
  const cancelRef = useRef(false);

  const connectedKey = services
    .filter((x) => x.connected && (x.id === "spotify" || x.id === "yandex"))
    .map((x) => x.id)
    .join(",");

  // списки плейлистов подключённых аккаунтов — при открытии вкладки «Мои аккаунты»
  useEffect(() => {
    if (!open || tab !== "accounts") return;
    const ids = connectedKey.split(",").filter(Boolean) as ServiceId[];
    if (!ids.length) {
      setAccLists([]);
      return;
    }
    let cancelled = false;
    setAccLoading(true);
    setAccError("");
    void Promise.allSettled(ids.map((id) => window.onecloud.servicesPlaylists(id))).then((res) => {
      if (cancelled) return;
      const all: AccPlaylist[] = [];
      const errs: string[] = [];
      res.forEach((r, i) => {
        if (r.status === "fulfilled") all.push(...r.value.map((p) => ({ ...p, service: ids[i] })));
        else errs.push(`${SERVICE_LABEL[ids[i]] ?? ids[i]}: ${(r.reason as Error).message}`);
      });
      setAccLists(all);
      setAccError(errs.join(" · "));
      setAccLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [open, tab, connectedKey]);

  const matchedRows = useMemo(() => rows.filter((r) => r.chosenId != null), [rows]);
  const foundCount = matchedRows.length;
  const notFound = rows.length - foundCount;

  const reset = () => {
    setPhase("input");
    setRows([]);
    setProgress({ done: 0, total: 0 });
    cancelRef.current = false;
  };

  const close = () => {
    cancelRef.current = true;
    onClose();
    setTimeout(reset, 200);
  };

  const collectItems = async (): Promise<{ title: string; items: ImportTrackItem[] }> => {
    if (tab === "spotify") return window.onecloud.importSpotify(url.trim());
    if (tab === "yandex") return window.onecloud.importYandex(url.trim());
    if (tab === "youtube") return window.onecloud.importYoutube(url.trim());
    if (tab === "accounts") {
      if (!picked) throw new Error("Выберите плейлист из списка");
      const r = await window.onecloud.servicesItems(picked.service, picked.id);
      return { title: r.title || picked.title, items: r.items };
    }
    if (tab === "text") {
      const items = await window.onecloud.importParseFile("list.txt", text);
      if (!items.length) throw new Error("Не нашлось ни одной строки «Артист - Название»");
      return { title: "Импорт из списка", items };
    }
    // file: читаем локально и отдаём в main на разбор
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,.json,.txt,text/csv,application/json,text/plain";
    return new Promise((resolve, reject) => {
      input.onchange = async () => {
        const f = input.files?.[0];
        if (!f) return;
        try {
          const content = await f.text();
          const items = await window.onecloud.importParseFile(f.name, content);
          if (!items.length) throw new Error("В файле не нашлось треков");
          setFileHint(`${f.name}: ${items.length} строк`);
          resolve({ title: f.name.replace(/\.[^.]+$/, ""), items });
        } catch (err) {
          reject(err);
        }
      };
      input.click();
    });
  };

  const startMatch = async () => {
    try {
      const { title: t, items } = await collectItems();
      if (!items.length) throw new Error("Список пуст");
      setTitle(t);
      setRows(items.slice(0, 300).map((item) => ({ item, result: null, chosenId: null, checked: true })));
      setProgress({ done: 0, total: items.length });
      setPhase("matching");
      // сопоставление пачками по 3 с паузой — чтобы не словить блокировку SoundCloud
      const list = items.slice(0, 300);
      for (let i = 0; i < list.length; i += 3) {
        if (cancelRef.current) break;
        const batch = list.slice(i, i + 3);
        const results = await Promise.allSettled(batch.map((item) => window.onecloud.importMatchOne(item)));
        setRows((prev) => {
          const next = [...prev];
          batch.forEach((_, k) => {
            const idx = i + k;
            const r = results[k];
            if (r.status === "fulfilled") {
              const res = r.value;
              next[idx] = { ...next[idx], result: res, chosenId: res.best?.id ?? null, checked: true };
            } else {
              next[idx] = { ...next[idx], result: { best: null, candidates: [], titleSim: 0, score: 0 } };
            }
          });
          return next;
        });
        setProgress({ done: Math.min(i + 3, list.length), total: list.length });
        if (i + 3 < list.length) await new Promise((r) => setTimeout(r, 350));
      }
      setPhase("review");
    } catch (err) {
      toast(`Импорт: ${(err as Error).message}`, "error");
      reset();
    }
  };

  const chosenTrack = (r: Row): ScTrack | null => {
    const c = r.result?.candidates.find((c) => c.id === r.chosenId);
    if (!c) return null;
    return {
      id: c.id,
      urn: `soundcloud:tracks:${c.id}`,
      title: c.title,
      permalink_url: c.permalink,
      artwork_url: c.artwork,
      duration: c.durationMs,
      user: { id: 0, username: c.artist, permalink_url: "" },
      full_track: true,
    } as unknown as ScTrack;
  };

  const createPlaylist = async () => {
    const tracks = rows.map(chosenTrack).filter((t): t is ScTrack => t != null);
    if (!tracks.length) return;
    setCreating(true);
    try {
      await onCreate(title || "Импортированный плейлист", tracks);
      toast(`Плейлист создан: найдено ${foundCount} из ${rows.length}`, "success");
    } finally {
      setCreating(false);
    }
  };

  const likeFound = async () => {
    if (!profile) return;
    setLiking(true);
    cancelRef.current = false;
    const tracks = rows.map(chosenTrack).filter((t): t is ScTrack => t != null);
    let n = 0;
    for (const t of tracks) {
      if (cancelRef.current) break;
      try {
        await window.onecloud.setLike(t.id, true);
        n++;
        if (n % 10 === 0) toast(`Лайкнуто ${n} из ${tracks.length}…`, "success");
        await new Promise((r) => setTimeout(r, 800)); // лимит скорости
      } catch {
        // пропускаем неудачи, не останавливая очередь
        await new Promise((r) => setTimeout(r, 1600));
      }
    }
    setLiking(false);
    toast(cancelRef.current ? `Остановлено: лайкнуто ${n}` : `Готово: лайкнуто ${n} из ${tracks.length}`, "success");
  };

  const exportNotFound = () => {
    const lines = rows
      .filter((r) => r.chosenId == null)
      .map((r) => [r.item.artist, r.item.title].filter(Boolean).join(" - "));
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "not-found.txt";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const candidatePct = rows.length ? Math.round((progress.done / Math.max(1, progress.total)) * 100) : 0;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog" aria-modal="true" aria-label="Импорт плейлистов" data-local-dialog="" className="fixed inset-0 z-[75] flex items-center justify-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={close}
          style={{ background: "rgba(0,0,0,0.65)", backdropFilter: "blur(10px)" }}
        >
          <motion.div
            className="w-full max-w-[760px] max-h-[84vh] flex flex-col rounded-3xl border border-white/[0.1] overflow-hidden no-drag"
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 14 }}
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            style={{ background: "linear-gradient(180deg, #17171a, #101012)" }}
          >
            {/* шапка */}
            <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.15)] border border-[rgba(var(--oc-accent-rgb,225,6,19),0.35)] flex items-center justify-center text-[rgb(var(--oc-accent-rgb,225,6,19))] shrink-0">
                  <ImportIcon size={17} />
                </span>
                <div className="min-w-0">
                  <div className="text-[16px] font-extrabold">Импорт плейлиста</div>
                  <div className="text-[11.5px] text-white/45 truncate">
                    {phase === "review" ? `${title} · найдено ${foundCount} из ${rows.length}, не найдено ${notFound}` : "Мои аккаунты / Spotify / Яндекс / YouTube / список / файл"}
                  </div>
                </div>
              </div>
              <button className="p-2 rounded-xl text-white/55 hover:text-white hover:bg-white/[0.09] transition" onClick={close} aria-label="Закрыть">
                <CloseIcon size={16} />
              </button>
            </div>

            {/* ввод */}
            {phase === "input" && (
              <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-5 flex flex-col gap-3">
                <div className="flex items-center gap-1 p-1 rounded-2xl bg-white/[0.05] border border-white/[0.1] self-start">
                  {TABS.map((t) => (
                    <button
                      key={t.key}
                      className={`px-4 py-1.5 rounded-xl text-[12.5px] font-bold transition ${tab === t.key ? "text-white bg-[rgba(var(--oc-accent-rgb,225,6,19),0.3)]" : "text-white/50 hover:text-white/85"}`}
                      onClick={() => setTab(t.key)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <p className="text-[12px] text-white/50 leading-relaxed">{TABS.find((t) => t.key === tab)?.hint}</p>

                {tab === "accounts" && (
                  <div className="flex flex-col gap-2">
                    {!connectedKey ? (
                      <div className="rounded-2xl border border-dashed border-white/[0.18] p-5 flex flex-col items-start gap-3">
                        <div className="text-[12.5px] text-white/55 leading-relaxed">
                          Пока не подключён ни Spotify, ни Яндекс Музыка. Войдите в аккаунт — и ваши плейлисты появятся здесь.
                        </div>
                        <button
                          className="px-4 py-2 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.85)] hover:bg-[rgb(var(--oc-accent-rgb,225,6,19))] text-[12.5px] font-bold text-white transition"
                          onClick={openAccounts}
                        >
                          Подключить аккаунты
                        </button>
                      </div>
                    ) : accLoading ? (
                      <div className="flex items-center gap-2.5 text-[12.5px] text-white/50 py-6 justify-center">
                        <Spinner size={16} />
                        Загружаем плейлисты…
                      </div>
                    ) : (
                      <>
                        {accError && <div className="text-[11.5px] text-red-300/80">{accError}</div>}
                        <div className="max-h-[260px] overflow-y-auto thin-scroll flex flex-col gap-1 pr-1">
                          {accLists.map((p) => {
                            const on = picked?.service === p.service && picked.id === p.id;
                            return (
                              <button
                                key={`${p.service}:${p.id}`}
                                className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-left transition border ${
                                  on
                                    ? "bg-[rgba(var(--oc-accent-rgb,225,6,19),0.22)] border-[rgba(var(--oc-accent-rgb,225,6,19),0.55)]"
                                    : "bg-white/[0.04] border-white/[0.07] hover:bg-white/[0.09]"
                                }`}
                                onClick={() => setPicked(p)}
                              >
                                <span className="min-w-0">
                                  <span className="block text-[13px] font-semibold truncate">{p.title}</span>
                                  <span className="block text-[11px] text-white/40">
                                    {SERVICE_LABEL[p.service]}
                                    {p.count ? ` · ${p.count} треков` : ""}
                                  </span>
                                </span>
                                {on && <CheckIcon size={15} />}
                              </button>
                            );
                          })}
                          {!accLists.length && !accError && <div className="text-[12.5px] text-white/45 py-4 text-center">Плейлистов не нашлось</div>}
                        </div>
                      </>
                    )}
                  </div>
                )}
                {(tab === "spotify" || tab === "yandex" || tab === "youtube") && (
                  <input
                    className="w-full h-11 rounded-xl bg-white/[0.06] border border-white/[0.12] px-4 text-[13px] outline-none focus:border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] transition"
                    placeholder={
                      tab === "spotify"
                        ? "https://open.spotify.com/playlist/..."
                        : tab === "youtube"
                          ? "https://www.youtube.com/playlist?list=..."
                          : "https://music.yandex.ru/playlists/..."
                    }
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                )}
                {tab === "text" && (
                  <textarea
                    className="w-full h-44 rounded-xl bg-white/[0.06] border border-white/[0.12] px-4 py-3 text-[13px] outline-none focus:border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] transition resize-none thin-scroll"
                    placeholder={"Каждая строка — трек:\n\nМолчат Дома - Судно\nМукка - Таблетки\nKizaru - Ясно"}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                  />
                )}
                {tab === "file" && (
                  <div className="h-24 rounded-xl border border-dashed border-white/[0.18] flex items-center justify-center text-[12.5px] text-white/45">
                    {fileHint || "Нажмите «Искать» и выберите CSV / JSON / TXT файл"}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    className="px-5 py-2.5 rounded-xl bg-[rgba(var(--oc-accent-rgb,225,6,19),0.85)] hover:bg-[rgb(var(--oc-accent-rgb,225,6,19))] text-[13px] font-bold text-white transition flex items-center gap-2"
                    onClick={() => void startMatch()}
                  >
                    <SearchIcon size={14} />
                    Искать на SoundCloud
                  </button>
                  <span className="text-[11px] text-white/35">сопоставление до 300 строк, пачками по 3</span>
                </div>
              </div>
            )}

            {/* сопоставление */}
            {phase === "matching" && (
              <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-4 px-10">
                <div className="text-[14px] font-bold">Ищем совпадения на SoundCloud…</div>
                <div className="w-full h-2.5 rounded-full bg-white/[0.08] overflow-hidden">
                  <motion.div
                    className="h-full rounded-full"
                    style={{ background: "linear-gradient(90deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), #ff5c5c)", width: `${candidatePct}%` }}
                    animate={{ width: `${candidatePct}%` }}
                    transition={{ duration: 0.3 }}
                  />
                </div>
                <div className="text-[12px] text-white/50 tabular-nums">
                  {progress.done} / {progress.total}
                </div>
                <button
                  className="px-4 py-2 rounded-xl text-[12px] font-bold text-white/70 bg-white/[0.06] border border-white/[0.12] hover:bg-white/[0.12] transition"
                  onClick={() => {
                    cancelRef.current = true;
                  }}
                >
                  Отменить
                </button>
              </div>
            )}

            {/* проверка результата */}
            {phase === "review" && (
              <>
                <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-3 flex flex-col gap-1.5 thin-scroll">
                  {rows.map((r, i) => {
                    const chosen = r.result?.candidates.find((c) => c.id === r.chosenId) ?? null;
                    return (
                      <motion.div
                        key={i}
                        className={`px-3 py-2 rounded-2xl border transition ${chosen ? "bg-white/[0.04] border-white/[0.09]" : "bg-white/[0.02] border-white/[0.06]"}`}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: Math.min(i * 0.015, 0.3) }}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            className="accent-[rgb(var(--oc-accent-rgb,225,6,19))] w-4 h-4 shrink-0"
                            checked={r.checked}
                            disabled={!chosen}
                            onChange={(e) => setRows((prev) => prev.map((x, k) => (k === i ? { ...x, checked: e.target.checked } : x)))}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-[12.5px] text-white/45 truncate">
                              {r.item.artist ? `${r.item.artist} — ` : ""}
                              {r.item.title}
                            </div>
                            {chosen ? (
                              <div className="flex items-center gap-2.5 mt-0.5">
                                <Cover url={chosen.artwork} id={chosen.id} className="w-9 h-9 rounded-lg shrink-0" size="t120x120" />
                                <div className="min-w-0">
                                  <div className="text-[13px] font-bold truncate">{chosen.title}</div>
                                  <div className="text-[11px] text-white/45 truncate">
                                    {chosen.artist} · {formatMs(chosen.durationMs)}
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div className="text-[12px] text-amber-200/70 mt-0.5">не найдено на SoundCloud</div>
                            )}
                          </div>
                          {r.result && r.result.candidates.length > 1 && (
                            <button
                              className="px-3 py-1.5 rounded-lg text-[11.5px] font-bold text-white/60 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] transition shrink-0"
                              onClick={() => setExpanded(expanded === i ? null : i)}
                            >
                              Выбрать другой
                            </button>
                          )}
                        </div>
                        {expanded === i && r.result && (
                          <div className="mt-2 pl-8 flex flex-col gap-1.5">
                            {r.result.candidates.map((c) => (
                              <button
                                key={c.id}
                                className={`flex items-center gap-2.5 p-1.5 rounded-xl text-left border transition ${
                                  r.chosenId === c.id ? "border-[rgba(var(--oc-accent-rgb,225,6,19),0.5)] bg-[rgba(var(--oc-accent-rgb,225,6,19),0.1)]" : "border-transparent hover:bg-white/[0.06]"
                                }`}
                                onClick={() => setRows((prev) => prev.map((x, k) => (k === i ? { ...x, chosenId: c.id, checked: true } : x)))}
                              >
                                <Cover url={c.artwork} id={c.id} className="w-8 h-8 rounded-lg shrink-0" size="t120x120" />
                                <span className="min-w-0 flex-1">
                                  <span className="block text-[12.5px] font-bold truncate">{c.title}</span>
                                  <span className="block text-[11px] text-white/45 truncate">
                                    {c.artist} · {formatMs(c.durationMs)}
                                  </span>
                                </span>
                                {r.chosenId === c.id && <CheckIcon size={14} className="text-[rgb(var(--oc-accent-rgb,225,6,19))] shrink-0" />}
                              </button>
                            ))}
                          </div>
                        )}
                      </motion.div>
                    );
                  })}
                </div>
                {/* итог */}
                <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-white/[0.07] shrink-0 flex-wrap">
                  <div className="text-[12.5px] text-white/60">
                    Найдено <b className="text-white">{foundCount}</b> из {rows.length}, не найдено{" "}
                    <b className="text-white">{notFound}</b>
                    {notFound > 0 && (
                      <button className="ml-3 text-[11.5px] text-white/45 hover:text-white underline" onClick={exportNotFound}>
                        экспорт списка
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {profile && (
                      <button
                        className="px-4 py-2 rounded-xl text-[12px] font-bold text-white/85 bg-white/[0.06] border border-white/[0.12] hover:bg-[rgba(var(--oc-accent-rgb,225,6,19),0.22)] hover:border-[rgba(var(--oc-accent-rgb,225,6,19),0.45)] transition flex items-center gap-2 disabled:opacity-50"
                        onClick={() => void likeFound()}
                        disabled={liking || !foundCount}
                        aria-label="Поставить лайк всем найденным трекам (с лимитом скорости)"
                      >
                        {liking ? <Spinner size={13} /> : <CheckIcon size={13} />}
                        {liking ? "Стоп" : "Лайкнуть найденные"}
                      </button>
                    )}
                    <button
                      className="px-5 py-2 rounded-xl text-[12.5px] font-bold text-white flex items-center gap-2 transition disabled:opacity-50"
                      style={{ background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb, 225, 6, 19)), color-mix(in srgb, rgb(var(--oc-accent-rgb, 225, 6, 19)) 70%, #000))" }}
                      onClick={() => void createPlaylist()}
                      disabled={creating || !foundCount}
                    >
                      {creating ? <Spinner size={13} /> : <ImportIcon size={14} />}
                      Создать плейлист
                    </button>
                  </div>
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
