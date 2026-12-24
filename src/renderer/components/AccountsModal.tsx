// «Аккаунты и сервисы»: выбор, куда войти — SoundCloud (окно или по вставленному токену/куке),
// Spotify, Яндекс Музыка, YouTube. Открывается при первом запуске (режим welcome),
// по кнопке «Войти» и из настроек. Музыка играет через SoundCloud; плейлисты из остальных
// сервисов переносятся в ваши плейлисты (вкладка «Аккаунты» в «Импорте»). У Spotify нужен собственный Client ID.
import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { api } from "../api";
import { useApp } from "../store";
import { CloseIcon, Spinner } from "./Icons";
import type { ServiceId, ServiceStatus } from "../../shared/types";

const REDIRECT = "http://127.0.0.1:53682/callback";

interface Meta {
  id: ServiceId;
  name: string;
  letter: string;
  color: string;
  desc: string;
}

const SERVICES: Meta[] = [
  { id: "soundcloud", name: "SoundCloud", letter: "SC", color: "#ff5500", desc: "Основной сервис: через него играет музыка. Лайки, плейлисты и история." },
  { id: "spotify", name: "Spotify", letter: "S", color: "#1db954", desc: "Ваши плейлисты и «Понравившиеся треки» — перенос в OneCloud." },
  { id: "yandex", name: "Яндекс Музыка", letter: "Я", color: "#ffcc00", desc: "Ваши плейлисты и «Мне нравится». Может быть недоступна в вашем регионе." },
  { id: "youtube", name: "YouTube / YT Music", letter: "YT", color: "#ff0033", desc: "Вход не нужен: публичные плейлисты переносятся по ссылке." },
];

export function AccountsModal() {
  const open = useApp((s) => s.accountsOpen);
  const welcome = useApp((s) => s.accountsWelcome);
  const services = useApp((s) => s.services);
  const close = useApp((s) => s.closeAccounts);
  const connect = useApp((s) => s.connectService);
  const disconnect = useApp((s) => s.disconnectService);
  const setPage = useApp((s) => s.setPage);

  const [busy, setBusy] = useState<ServiceId | null>(null);
  const [clientId, setClientId] = useState("");
  const [spOpen, setSpOpen] = useState(false);
  // вход по куке: вставка oauth_token / строки Cookie (распарсится в main)
  const [tokenOpen, setTokenOpen] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [tokenBusy, setTokenBusy] = useState(false);

  const statusOf = (id: ServiceId): ServiceStatus | undefined => services.find((s) => s.id === id);
  const anyConnected = services.some((s) => s.connected);

  const run = async (id: ServiceId, opts?: { clientId?: string }) => {
    setBusy(id);
    try {
      await connect(id, opts);
    } finally {
      setBusy(null);
    }
  };

  const onPrimary = (m: Meta) => {
    const st = statusOf(m.id);
    if (m.id === "youtube") {
      close();
      setPage("mine");
      return;
    }
    if (st?.connected) {
      void disconnect(m.id);
      return;
    }
    if (m.id === "spotify") {
      const saved = st?.clientId ?? "";
      if (saved && !clientId) setClientId(saved);
      if (!spOpen) {
        setSpOpen(true);
        return;
      }
      void run("spotify", { clientId: clientId || saved });
      return;
    }
    void run(m.id);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[80] flex items-center justify-center p-6 no-drag"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          style={{ background: "rgba(0,0,0,0.72)", backdropFilter: "blur(12px)" }}
          onClick={close}
        >
          <motion.div
            className="w-full max-w-[600px] max-h-[90vh] flex flex-col rounded-3xl border border-white/[0.1] overflow-hidden"
            initial={{ opacity: 0, scale: 0.94, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 14 }}
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            style={{ background: "linear-gradient(180deg, #17171a, #0e0e10)", boxShadow: "0 40px 120px -30px rgba(var(--oc-accent-rgb,225,6,19),0.45)" }}
          >
            <div className="flex items-start justify-between gap-3 px-6 pt-6 pb-3 shrink-0">
              <div>
                <div className="text-[19px] font-extrabold">{welcome ? "Добро пожаловать в OneCloud" : "Аккаунты и сервисы"}</div>
                <div className="text-[12.5px] text-white/50 mt-1 leading-relaxed max-w-[460px]">
                  {welcome
                    ? "Войдите в аккаунт и выберите, где хранится ваша музыка. Можно подключить несколько сервисов сразу — или пропустить и войти позже."
                    : "Подключите сколько угодно сервисов: плейлисты из них можно собрать в одной библиотеке."}
                </div>
              </div>
              <button className="p-2 rounded-xl text-white/55 hover:text-white hover:bg-white/[0.09] transition shrink-0" onClick={close} title="Закрыть">
                <CloseIcon size={16} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto thin-scroll px-6 pb-2 flex flex-col gap-2.5">
              {SERVICES.map((m) => {
                const st = statusOf(m.id);
                const connected = st?.connected ?? false;
                const isBusy = busy === m.id;
                return (
                  <div key={m.id} className="rounded-2xl border border-white/[0.09] bg-white/[0.04] p-3.5">
                    <div className="flex items-center gap-3.5">
                      <span
                        className="w-11 h-11 rounded-xl flex items-center justify-center text-[15px] font-black shrink-0"
                        style={{ background: `${m.color}26`, color: m.color, border: `1px solid ${m.color}55` }}
                      >
                        {m.letter}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[14px] font-bold">{m.name}</span>
                          {connected && (
                            <span className="text-[10.5px] font-bold text-emerald-300 bg-emerald-400/10 border border-emerald-400/30 rounded-full px-2 py-0.5 truncate max-w-[180px]">
                              <svg width="1em" height="1em" viewBox="0 0 24 24" fill="currentColor" style={{ display: "inline", verticalAlign: "-0.12em" }}><path d="M9 17.6 3.8 12.4l2-2L9 13.6l9.2-9.2 2 2Z" /></svg> {st?.user ?? "подключено"}
                            </span>
                          )}
                        </div>
                        <div className="text-[11.5px] text-white/45 leading-snug mt-0.5">{m.desc}</div>
                      </div>
                      <button
                        disabled={isBusy}
                        className={`shrink-0 px-4 h-9 rounded-xl text-[12.5px] font-bold transition flex items-center gap-2 disabled:opacity-60 ${
                          connected
                            ? "text-white/70 bg-white/[0.07] border border-white/[0.12] hover:bg-white/[0.13]"
                            : "text-white bg-[rgba(var(--oc-accent-rgb,225,6,19),0.85)] hover:bg-[rgb(var(--oc-accent-rgb,225,6,19))]"
                        }`}
                        onClick={() => onPrimary(m)}
                      >
                        {isBusy && <Spinner size={13} />}
                        {m.id === "youtube" ? "Импорт по ссылке" : connected ? "Отключить" : m.id === "spotify" && spOpen ? "Подключить" : "Войти"}
                      </button>
                    </div>

                    {m.id === "spotify" && !connected && spOpen && (
                      <div className="mt-3 pt-3 border-t border-white/[0.08] flex flex-col gap-2">
                        <input
                          className="w-full h-10 rounded-xl bg-white/[0.06] border border-white/[0.12] px-3.5 text-[12.5px] outline-none focus:border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] transition"
                          placeholder="Client ID приложения Spotify (32 символа)"
                          value={clientId}
                          onChange={(e) => setClientId(e.target.value)}
                          spellCheck={false}
                        />
                        <ol className="text-[11px] text-white/45 leading-relaxed list-decimal pl-4 flex flex-col gap-0.5">
                          <li>Откройте developer.spotify.com/dashboard → Create app (бесплатно).</li>
                          <li>
                            В Redirect URIs добавьте:{" "}
                            <button
                              className="font-mono text-white/75 hover:text-white underline decoration-dotted"
                              title="Скопировать"
                              onClick={() => void navigator.clipboard.writeText(REDIRECT)}
                            >
                              {REDIRECT}
                            </button>
                          </li>
                          <li>Скопируйте Client ID сюда и нажмите «Подключить».</li>
                        </ol>
                      </div>
                    )}
                    {m.id === "soundcloud" && !connected && tokenOpen && (
                      <div className="mt-3 pt-3 border-t border-white/[0.08] flex flex-col gap-2">
                        <textarea
                          className="w-full resize-none rounded-xl bg-white/[0.06] border border-white/[0.12] px-3.5 py-2.5 text-[12px] font-mono outline-none focus:border-[rgba(var(--oc-accent-rgb,225,6,19),0.6)] transition"
                          rows={2}
                          placeholder="oauth_token=… или полная строка Cookie из браузера"
                          value={tokenInput}
                          onChange={(e) => setTokenInput(e.target.value)}
                          spellCheck={false}
                        />
                        <div className="flex items-center gap-2">
                          <button
                            className="px-4 h-9 rounded-xl text-[12.5px] font-bold text-white bg-[rgba(var(--oc-accent-rgb,225,6,19),0.85)] hover:bg-[rgb(var(--oc-accent-rgb,225,6,19))] transition flex items-center gap-2 disabled:opacity-60"
                            disabled={tokenBusy || !tokenInput.trim()}
                            onClick={() => {
                              setTokenBusy(true);
                              void api()
                                .loginWithToken(tokenInput)
                                .then((p) => {
                                  useApp.setState({ profile: p });
                                  void useApp.getState().loadLikes().catch(() => undefined);
                                  void useApp.getState().loadPlaylists().catch(() => undefined);
                                  useApp.getState().toast(`Вход выполнен: ${p.username}`, "success");
                                  setTokenOpen(false);
                                  setTokenInput("");
                                })
                                .catch((err: Error) => useApp.getState().toast(err.message, "error"))
                                .finally(() => setTokenBusy(false));
                            }}
                          >
                            {tokenBusy && <Spinner size={13} />}
                            Войти по токену
                          </button>
                          <span className="text-[11px] text-white/40 leading-snug">
                            Скопируй cookie oauth_token со страницы soundcloud.com в браузере (F12 → Application → Cookies)
                          </span>
                        </div>
                      </div>
                    )}

                    {m.id === "soundcloud" && !connected && !tokenOpen && (
                      <button
                        className="mt-3 pt-3 border-t border-white/[0.08] w-full text-left text-[11.5px] font-semibold text-white/45 hover:text-white/80 transition"
                        onClick={() => setTokenOpen(true)}
                      >
                        Войти по куке / токену →
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="px-6 pt-3 pb-5 shrink-0 flex items-center justify-between gap-4">
              <div className="text-[11px] text-white/35 leading-snug max-w-[360px]">
                Пароли приложение не видит: вход идёт на страницах самих сервисов, токены хранятся зашифрованными.
              </div>
              <button
                className="px-5 h-10 rounded-xl text-[13px] font-bold text-white transition"
                style={
                  anyConnected
                    ? { background: "linear-gradient(135deg, rgb(var(--oc-accent-rgb,225,6,19)), color-mix(in srgb, rgb(var(--oc-accent-rgb,225,6,19)) 70%, #000))" }
                    : { background: "rgba(255,255,255,0.08)" }
                }
                onClick={close}
              >
                {anyConnected ? "Готово" : welcome ? "Пропустить" : "Закрыть"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
