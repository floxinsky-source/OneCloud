// Аудио-движок: HTMLAudio + hls.js, Media Session (SMTC Windows), Web Audio граф
// для эффектов (slowed + reverb / nightcore: скорость, питч-ворклет, реверб) и
// анализатор для визуализатора. CORS-clean медиа обеспечен заголовками из main
// (session.webRequest.onHeadersReceived -> sndcdn.com + Access-Control-Allow-Origin).
import type Hls from "hls.js";
import { api } from "../api";
import type { FxSettings, ScTrack, StreamInfo } from "../../shared/types";

export interface EnginePatch {
  playing?: boolean;
  buffering?: boolean;
  position?: number;
  duration?: number;
}

export interface EngineHandlers {
  onState: (patch: EnginePatch) => void;
  onEnded: () => void;
  onError: (message: string) => void;
  onCommand: (cmd: "toggle" | "next" | "prev" | "seek", arg?: number) => void;
  /** полный объект трека после резолва потока — восполняет метаданные, если в очереди была заглушка */
  onTrackMeta?: (track: ScTrack) => void;
}

export interface AudioAnalysis {
  level: number;
  bass: number;
  mid: number;
  treble: number;
}

const MAX_FAIL_STREAK = 5;
/** сколько предзагруженных потоков держать в памяти */
const MAX_PREFETCH = 2;
// Stream URLs are short lived. Only reuse a recent resolution of the next item.
const PREFETCH_TTL_MS = 180_000;
/** типичная задержка питч-ворклета: окно перекрестного затухания читается с задержкой grain/2 сэмплов */
const PITCH_DELAY_SAMPLES = 2048;

/**
 * Гранулярный питч-шифтер (AudioWorklet, чистый JS без нативных модулей):
 * два читающих указателя со сквозным окном перекрёстного затухания.
 * ratio > 1 — тон выше, < 1 — ниже; качество достаточное для ±6 полутонов.
 */
const PITCH_WORKLET = `
class OcPitch extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = 1;
    this.size = 8192;
    this.grain = this.size / 2;
    this.buffers = null;
    this.wpos = 0;
    this.s = 0;
    this.port.onmessage = (e) => {
      const d = e.data || {};
      if (typeof d.ratio === 'number' && d.ratio > 0.25 && d.ratio < 4) this.ratio = d.ratio;
    };
  }
  readAt(buf, delay, wpos, size) {
    const pos = wpos - 1 - delay;
    const i0 = Math.floor(pos);
    const frac = pos - i0;
    const v0 = buf[((i0 % size) + size) % size];
    const v1 = buf[(((i0 + 1) % size) + size) % size];
    return v0 + (v1 - v0) * frac;
  }
  process(inputs, outputs) {
    const inp = inputs[0];
    const out = outputs[0];
    if (!out || !out.length) return true;
    const n = out[0].length;
    if (!this.buffers || this.buffers.length !== out.length) {
      this.buffers = Array.from({ length: out.length }, () => new Float32Array(this.size));
    }
    const S = this.size, G = this.grain;
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < this.buffers.length; c++) {
        this.buffers[c][this.wpos] = inp && inp[c] && inp[c][i] ? inp[c][i] : 0;
      }
      this.wpos = (this.wpos + 1) % S;
      this.s += 1 - this.ratio;
      this.s = ((this.s % G) + G) % G;
      const d1 = this.s;
      const d2 = (this.s + G / 2) % G;
      const w1 = Math.sin(Math.PI * (d1 / G));
      const w2 = Math.sin(Math.PI * (d2 / G));
      const sum = w1 + w2;
      const a1 = sum > 0 ? w1 / sum : 0.5;
      const a2 = sum > 0 ? w2 / sum : 0.5;
      for (let c = 0; c < out.length; c++) {
        const buf = this.buffers[c];
        out[c][i] = a1 * this.readAt(buf, d1, this.wpos, S) + a2 * this.readAt(buf, d2, this.wpos, S);
      }
    }
    return true;
  }
}
registerProcessor('oc-pitch', OcPitch);
`;

/** Синтез импульсного отклика для реверба (шум с экспоненциальным затуханием). */
function makeImpulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.floor(rate * seconds));
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
  }
  return buf;
}

class Engine {
  readonly audio: HTMLAudioElement;
  private hls: Hls | null = null;
  /** Конструктор hls.js догружается лениво (dynamic import): ~400 КБ не парсятся
   *  при старте приложения — только перед первым HLS-треком. */
  private hlsCtor: (typeof Hls & { isSupported: () => boolean }) | null = null;
  private playToken = 0;
  private handlers: EngineHandlers | null = null;
  private failStreak = 0;
  private currentId = 0;
  private pendingSeek: number | null = null;
  private wantsPlayback = false;
  private visualizerEnabled = false;
  /** текущий поток (url/протокол/трек) — нужен авто-таймкодам для анализа звука */
  private currentInfo: StreamInfo | null = null;
  /** предзагруженные StreamInfo по id трека */
  private prefetched = new Map<number, {info: StreamInfo; at:number}>();
  private prefetching = new Map<number, Promise<StreamInfo>>();
  private deviceId="";
  private reverbInPath=false;
  private analyserInPath=false;
  private suspendTimer:ReturnType<typeof setTimeout>|null=null;

  // ---- Web Audio (эффекты и визуализатор) ----
  private ctx: AudioContext | null = null;
  private srcNode: MediaElementAudioSourceNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private mixNode: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private convolver: ConvolverNode | null = null;
  private freqData: Uint8Array | null = null;
  private pitchNode: AudioWorkletNode | null = null;
  private pitchReady = false;
  private pitchLoading: Promise<void> | null = null;
  /** питч-ворклет сейчас стоит в цепочке звука (вносит свою задержку) */
  private pitchInPath = false;
  /** звук идёт через Web Audio граф (эффекты/визуализатор) — есть задержка вывода */
  private graphActive = false;
  private fx: FxSettings | { on: false; speed: 1; pitch: 0; reverb: 0 } = {
    on: false,
    speed: 1,
    pitch: 0,
    reverb: 0,
  };
  /** базовая скорость из настроек (тон сохраняется); эффекты её перекрывают */
  private baseRate = 1;

  constructor() {
    this.audio = new Audio();
    this.audio.preload = "auto";
    this.audio.volume = 0.8;
    // CORS-clean медиа: с заголовками из main это даёт доступ к Web Audio без «тишины»
    try {
      this.audio.crossOrigin = "anonymous";
    } catch {
      // если браузер не даст — эффекты просто не включатся
    }
    this.audio.addEventListener("loadedmetadata", () => {
      if (this.pendingSeek != null && this.currentInfo) this.seek(this.pendingSeek);
      this.applyRate();
    });
    this.audio.addEventListener("timeupdate", () => {
      if (this.currentInfo && this.pendingSeek == null) this.handlers?.onState({ position: this.audio.currentTime });
    });
    this.audio.addEventListener("durationchange", () => {
      if (this.currentInfo && Number.isFinite(this.audio.duration)) this.handlers?.onState({ duration: this.audio.duration });
      this.syncPositionState();
    });
    this.audio.addEventListener("playing", () => {
      if(!this.currentInfo || !this.wantsPlayback || this.audio.paused)return;
      this.failStreak = 0;
      this.handlers?.onState({ playing: true, buffering: false });
      this.syncPlaybackState();
    });
    this.audio.addEventListener("pause", () => {
      if(!this.audio.paused)return;
      this.restGraph();
      this.handlers?.onState({ playing: false });
      this.syncPlaybackState();
    });
    this.audio.addEventListener("waiting", () => {
      if(this.wantsPlayback && this.currentInfo)this.handlers?.onState({buffering:true});
    });
    this.audio.addEventListener("canplay", () => {
      if(this.currentInfo)this.handlers?.onState({buffering:false});
    });
    this.audio.addEventListener("ended", () => {
      if (!this.audio.ended || !this.currentId || !this.currentInfo || !this.wantsPlayback) return;
      this.wantsPlayback = false;
      this.handlers?.onState({ playing: false, buffering: false });
      this.handlers?.onEnded();
    });
    this.audio.addEventListener("error", () => {
      if (!this.currentInfo || !this.audio.error) return;
      const err = this.audio.error;
      const message = err ? `Ошибка воспроизведения (код ${err.code})` : "Ошибка воспроизведения";
      this.fail(message, this.playToken);
    });
    this.registerMediaSession();
  }

  setHandlers(h: EngineHandlers): void {
    this.handlers = h;
  }

  get time(): number {
    return this.audio.currentTime;
  }

  /**
   * Задержка слышимого звука относительно audio.currentTime: пока включён Web Audio
   * граф (визуализатор/эффекты), звук проходит буфер вывода AudioContext, а с питчем —
   * ещё и окно перекрестного затухания ворклета. Без компенсации текст «спешит»
   * относительно голоса на десятки-сотни мс.
   */
  get latencySec(): number {
    const ctx = this.ctx;
    if (!ctx || !this.graphActive) return 0;
    const out = typeof ctx.outputLatency === "number" && ctx.outputLatency > 0 ? ctx.outputLatency : 0;
    const base = typeof ctx.baseLatency === "number" && ctx.baseLatency > 0 ? ctx.baseLatency : 0;
    const pitch = this.pitchInPath && ctx.sampleRate > 0 ? PITCH_DELAY_SAMPLES / ctx.sampleRate : 0;
    return Math.min(0.5, Math.max(0, out + base + pitch));
  }

  /** Позиция воспроизведения с поправкой на задержку графа — то, что СЛЫШНО сейчас.
   *  Вся подсветка текста и тап-синк должны брать именно её. */
  get heardTime(): number {
    return this.audio.currentTime - this.latencySec;
  }

  get id(): number {
    return this.currentId;
  }

  /** Поток текущего трека (для анализа звука в авто-таймкодах); null — не играет. */
  get currentStream(): StreamInfo | null {
    return this.currentInfo;
  }

  canAutoNext(): boolean {
    return this.failStreak < MAX_FAIL_STREAK;
  }

  private fail(message: string, token: number) {
    if (token !== this.playToken || !this.currentId) return;
    if(!this.wantsPlayback){this.stop();return;}
    this.failStreak++;
    this.stop();
    this.handlers?.onError(message);
  }

  async play(track: ScTrack, startAt = 0): Promise<void> {
    const token = ++this.playToken;
    this.currentId = track.id;
    this.wantsPlayback = true;
    this.currentInfo = null;
    this.pendingSeek = startAt > 0 && startAt < track.duration / 1000 ? startAt : null;
    this.handlers?.onState({ playing: false, buffering: true, position: this.pendingSeek ?? 0, duration: track.duration / 1000 });
    if (this.visualizerEnabled || this.needsFxGraph()) void this.ensureGraph().catch(() => undefined);
    this.destroyHls();
    this.audio.pause();
    if(this.audio.hasAttribute("src")){
      this.audio.removeAttribute("src");
      this.audio.load();
    }
    try {
      // берём предзагруженный поток, если он уже готов — переключение без зависаний
      const cached = this.prefetched.get(track.id);
      this.prefetched.delete(track.id);
      const info = cached && Date.now()-cached.at < PREFETCH_TTL_MS
        ? cached.info
        : await (this.prefetching.get(track.id) ?? api().getStream(track.id));
      if (token !== this.playToken) return;
      // getStream всегда возвращает полный трек — если в очереди была заглушка
      // из плейлиста (без названия/обложки), восполняем метаданные прямо сейчас
      const full = info.track?.id === track.id ? info.track : null;
      if (full) this.handlers?.onTrackMeta?.(full);
      this.setMediaSession(full ?? track);
      this.currentInfo = info;
      this.attach(info, token);
      // playbackRate может сброситься после смены источника — повторяем эффекты
      this.applyRate();
    } catch (err) {
      if (token === this.playToken) {
        this.fail((err as Error).message || "Не удалось получить поток", token);
      }
    }
  }

  /** Подключает поток (progressive mp3 или HLS) к audio-элементу.
   *  Буферы ужаты против 30с/60МБ по умолчанию: слушаем музыку, а не закачиваем
   *  её впрок — декодированное аудио в буфере это прямой расход ОЗУ плеера. */
  private attach(info: StreamInfo, token: number): void {
    if (info.protocol !== "hls") {
      this.audio.src = info.url;
      this.playElement();
      return;
    }
    void this.ensureHls().then((HlsCtor) => {
      if (token !== this.playToken) return;
      if (!HlsCtor || !HlsCtor.isSupported()) {
        // чанк не догрузился/не поддерживается — fallback на прямой поток
        this.audio.src = info.url;
        this.playElement();
        return;
      }
      const hls = new HlsCtor({
        maxBufferLength: 12,
        maxMaxBufferLength: 24,
        backBufferLength: 8,
        maxBufferSize: 4 * 1024 * 1024,
        startPosition: this.pendingSeek ?? -1,
      });
      this.hls = hls;
      hls.attachMedia(this.audio);
      hls.loadSource(info.url);
      hls.on(HlsCtor.Events.MANIFEST_PARSED, () => { if (token === this.playToken) this.playElement(); });
      hls.on(HlsCtor.Events.ERROR, (_evt, data) => {
        if (data.fatal && token === this.playToken) {
          this.fail("HLS-поток недоступен", token);
        }
      });
    }).catch(() => this.fail("Не удалось открыть HLS-поток", token));
  }

  private async ensureHls(): Promise<typeof Hls | null> {
    if (!this.hlsCtor) {
      try {
        this.hlsCtor = (await import("hls.js")).default;
      } catch {
        return null;
      }
    }
    return this.hlsCtor;
  }

  private playElement(): void {
    if (!this.wantsPlayback || !this.currentInfo || (!this.audio.hasAttribute("src") && !this.audio.srcObject)) return;
    if (this.suspendTimer) clearTimeout(this.suspendTimer);
    this.suspendTimer=null;
    const token = this.playToken;
    if (this.ctx && this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
    void this.audio.play().catch((e: Error) => {
      if (token !== this.playToken || !this.wantsPlayback || e.name === "AbortError") return;
      if (e.name === "NotAllowedError") {
        this.wantsPlayback = false;
        this.handlers?.onState({ playing: false, buffering: false });
      } else this.fail("Не удалось начать воспроизведение", token);
    });
  }

  /** Тихая предзагрузка StreamInfo следующего трека (по API — не качаем сам mp3). */
  prefetch(track: ScTrack): void {
    const cached=this.prefetched.get(track.id);
    if(this.currentId===track.id || this.prefetching.has(track.id) || (cached && Date.now()-cached.at<PREFETCH_TTL_MS))return;
    this.prefetched.delete(track.id);
    if(this.prefetching.size >= MAX_PREFETCH)return;
    const request=api().getStream(track.id);
    this.prefetching.set(track.id,request);
    void request.then(info=>{
      if(this.prefetching.get(track.id)!==request || this.currentId===track.id)return;
      this.prefetched.set(track.id,{info,at:Date.now()});
      while(this.prefetched.size>MAX_PREFETCH){
        const oldest=this.prefetched.keys().next().value;
        if(oldest===undefined)break;
        this.prefetched.delete(oldest);
      }
    }).catch(()=>undefined).finally(()=>{
      if(this.prefetching.get(track.id)===request)this.prefetching.delete(track.id);
    });
  }

  clearPrefetch():void {
    this.prefetched.clear();
    this.prefetching.clear();
  }

  resume(): void {
    this.wantsPlayback = true;
    if(!this.currentInfo || (!this.audio.hasAttribute("src") && !this.audio.srcObject)) this.handlers?.onState({buffering:true});
    this.playElement();
  }

  pause(): void {
    this.wantsPlayback = false;
    this.audio.pause();
    this.restGraph();
    this.handlers?.onState({ playing: false, buffering: false });
  }

  seek(t: number): void {
    if (!Number.isFinite(t)) return;
    if (!this.currentInfo || this.audio.readyState < 1) {
      this.pendingSeek = Math.max(0, t);
      this.handlers?.onState({ position: this.pendingSeek });
      return;
    }
    try {
      this.pendingSeek = null;
      this.audio.currentTime = Math.max(0, Math.min(t, this.audio.duration || Infinity));
      this.handlers?.onState({ position: this.audio.currentTime });
      this.syncPositionState();
    } catch {
      // медиа ещё не готово
    }
  }

  setVolume(v: number): void {
    this.audio.volume = Math.min(1, Math.max(0, v));
  }

  /** Базовая скорость из настроек (тон сохраняется). Эффекты её перекрывают. */
  setBaseRate(r: number): void {
    this.baseRate = Math.min(1.5, Math.max(0.75, r));
    if (!this.fxActive()) this.applyRate();
  }

  /** Скорость 0.75–1.5 с сохранением тона. */
  setRate(r: number): void {
    this.setBaseRate(r);
  }

  get rate(): number {
    return this.audio.playbackRate;
  }

  setMuted(muted: boolean): void {
    this.audio.muted = muted;
  }

  // ---------- эффекты: slowed + reverb / nightcore ----------

  private fxActive(): boolean {
    return Boolean(this.fx.on && (this.fx.speed !== 1 || this.fx.pitch !== 0 || this.fx.reverb > 0));
  }

  private restGraph():void {
    if(!this.ctx || this.suspendTimer)return;
    // Let a reverb tail finish before putting the audio thread to sleep.
    this.suspendTimer=setTimeout(()=>{
      this.suspendTimer=null;
      if(this.audio.paused && this.ctx?.state==="running") void this.ctx.suspend().catch(()=>undefined);
    },3000);
  }

  private needsFxGraph():boolean {
    return this.fx.on && (this.fx.pitch!==0 || this.fx.reverb>0);
  }

  /** Применяет эффекты: vinyl-скорость, питч (полутоны), реверб (%). */
  applyFx(fx: FxSettings): void {
    this.fx = fx;
    if (this.currentId && this.needsFxGraph()) void this.ensureGraph().catch(() => undefined);
    this.applyRate();
    this.applyGraphParams();
  }

  /** Включить/выключить визуализатор (граф создаётся лениво). */
  setVisualizer(on: boolean): void {
    this.visualizerEnabled = on;
    if (on && this.currentId) void this.ensureGraph().catch(() => undefined);
    this.connectAnalysis();
  }

  private applyRate(): void {
    const active = this.fxActive();
    try {
      // vinyl-стиль: питч следует за скоростью — то, что нужно для slowed/nightcore
      this.audio.preservesPitch = !active;
      const speed = active ? Math.min(2, Math.max(0.5, this.fx.speed)) : this.baseRate;
      this.audio.playbackRate = speed;
    } catch {
      // движок без поддержки preservesPitch — скорость всё равно применяется
    }
  }

  private connectAnalysis(): void {
    if(!this.mixNode || !this.analyser || this.analyserInPath===this.visualizerEnabled)return;
    // The analyser is a side branch. Toggling it never interrupts the main audio path.
    if(this.visualizerEnabled) this.mixNode.connect(this.analyser);
    else this.mixNode.disconnect(this.analyser);
    this.analyserInPath=this.visualizerEnabled;
  }

  private applyGraphParams(): void {
    const ctx = this.ctx;
    if (!ctx || !this.srcNode) return;
    const active = this.fxActive();
    const pitchOn=Boolean(active && this.fx.pitch!==0 && this.pitchReady && this.pitchNode);
    const amount = active ? Math.min(100, Math.max(0, this.fx.reverb)) / 100 : 0;
    const reverbOn=amount>0;
    if(reverbOn && this.convolver && !this.convolver.buffer)this.convolver.buffer=makeImpulse(ctx,2.4,2.6);
    if(this.pitchInPath!==pitchOn || this.reverbInPath!==reverbOn){
      // Sliders only change parameters. Rewire nodes just when an effect enters/leaves the chain.
      this.srcNode.disconnect();
      this.pitchNode?.disconnect();
      const output=pitchOn && this.pitchNode ? this.srcNode.connect(this.pitchNode) : this.srcNode;
      output.connect(this.dryGain!);
      if(reverbOn) output.connect(this.convolver!);
      this.pitchInPath=pitchOn;
      this.reverbInPath=reverbOn;
    }
    if(pitchOn)this.pitchNode?.port.postMessage({ratio:Math.pow(2,this.fx.pitch/12)});
    this.dryGain?.gain.setTargetAtTime(1-amount*.45, ctx.currentTime, .015);
    this.wetGain?.gain.setTargetAtTime(amount*.9,ctx.currentTime,.015);
  }

  /** Ленивое создание Web Audio графа (после первого включения эффектов/визуализатора). */
  private async ensureGraph(): Promise<AudioContext> {
    if (this.ctx) {
      if (this.fx.on && this.fx.pitch) await this.ensurePitchReady();
      this.applyGraphParams();
      return this.ctx;
    }
    const ctx = new AudioContext({ latencyHint: "interactive" });
    this.ctx = ctx;
    this.srcNode = ctx.createMediaElementSource(this.audio);
    this.dryGain = ctx.createGain();
    this.wetGain = ctx.createGain();
    this.mixNode = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.82;
    this.convolver = ctx.createConvolver();
    // Allocate impulse only if the reverb is audible.
    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
    this.srcNode.connect(this.dryGain);
    this.wetGain.gain.value=0;
    this.convolver.connect(this.wetGain);
    this.dryGain.connect(this.mixNode);
    this.wetGain.connect(this.mixNode);
    this.mixNode.connect(ctx.destination);
    this.connectAnalysis();
    if(this.deviceId)void this.setOutputDevice(this.deviceId);
    this.graphActive = true;
    if (this.fx.on && this.fx.pitch) await this.ensurePitchReady();
    this.applyGraphParams();
    if (this.audio.paused === false && ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    return ctx;
  }

  private async ensurePitchReady(): Promise<void> {
    if (this.pitchReady || !this.ctx) return;
    if (this.pitchLoading) {
      await this.pitchLoading;
      return;
    }
    this.pitchLoading = (async () => {
      try {
        const url = URL.createObjectURL(new Blob([PITCH_WORKLET], { type: "application/javascript" }));
        try { await this.ctx!.audioWorklet.addModule(url); }
        finally { URL.revokeObjectURL(url); }
        this.pitchNode = new AudioWorkletNode(this.ctx!, "oc-pitch", {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [2],
        });
        this.pitchReady = true;
      } catch (err) {
        console.warn(`[fx] питч-ворклет недоступен, сдвиг тона выключен: ${(err as Error).message}`);
        this.pitchReady = false;
      } finally {
        this.pitchLoading = null;
      }
    })();
    await this.pitchLoading;
  }

  // ---------- визуализатор ----------

  get visualizerAvailable(): boolean {
    return this.analyserInPath;
  }

  /** Срез спектра для визуализатора: уровень и полосы. */
  getAnalysis(): AudioAnalysis {
    if (!this.analyserInPath || !this.analyser || !this.freqData) return { level: 0, bass: 0, mid: 0, treble: 0 };
    try {
      this.analyser.getByteFrequencyData(this.freqData as Uint8Array<ArrayBuffer>);
    } catch {
      return { level: 0, bass: 0, mid: 0, treble: 0 };
    }
    const n = this.freqData.length;
    const avg = (from: number, to: number): number => {
      let s = 0;
      for (let i = from; i < to; i++) s += this.freqData![i];
      return s / Math.max(1, to - from) / 255;
    };
    const bass = avg(0, Math.floor(n * 0.08));
    const mid = avg(Math.floor(n * 0.08), Math.floor(n * 0.4));
    const treble = avg(Math.floor(n * 0.4), n);
    return { level: bass * 0.5 + mid * 0.35 + treble * 0.15, bass, mid, treble };
  }

  /** Спектр, ужатый до count столбцов (0–1, лог-шкала — басы занимают больше места). */
  getSpectrum(count: number): number[] {
    const out = new Array<number>(count).fill(0);
    if (!this.analyserInPath || !this.analyser || !this.freqData) return out;
    const n = this.freqData.length;
    const usable = Math.floor(n * 0.72); // выше — почти тишина
    for (let i = 0; i < count; i++) {
      const a = Math.floor(Math.pow(i / count, 1.7) * usable);
      const b = Math.max(a + 1, Math.floor(Math.pow((i + 1) / count, 1.7) * usable));
      let s = 0;
      for (let j = a; j < b; j++) s += this.freqData[j];
      out[i] = s / (b - a) / 255;
    }
    return out;
  }

  // ---------- устройство вывода ----------

  /** Выбор аудиоустройства (колонки/наушники/Bluetooth) через setSinkId. */
  async setOutputDevice(deviceId: string): Promise<void> {
    try {
      this.deviceId=deviceId||"";
      const graph=this.ctx as (AudioContext & {setSinkId?:(id:string)=>Promise<void>})|null;
      const target = graph && typeof graph.setSinkId==="function" ? graph : this.audio;
      if (typeof target.setSinkId === "function") await target.setSinkId(deviceId || "");
    } catch (err) {
      console.warn(`[engine] устройство вывода не применилось: ${(err as Error).message}`);
    }
  }

  stop(): void {
    this.playToken++;
    this.wantsPlayback = false;
    this.pendingSeek = null;
    this.destroyHls();
    this.audio.pause();
    this.audio.removeAttribute("src");
    this.audio.load();
    this.currentId = 0;
    this.currentInfo = null;
    this.restGraph();
    this.handlers?.onState({ playing: false, buffering: false, position: 0, duration: 0 });
  }

  private destroyHls(): void {
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
  }

  // ---------- Media Session (SMTC Windows: панель громкости) ----------

  private registerMediaSession(): void {
    if (!("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      ms.setActionHandler("play", () => { if (this.audio.paused) this.handlers?.onCommand("toggle"); });
      ms.setActionHandler("pause", () => this.pause());
      ms.setActionHandler("previoustrack", () => this.handlers?.onCommand("prev"));
      ms.setActionHandler("nexttrack", () => this.handlers?.onCommand("next"));
      ms.setActionHandler("seekto", (details) => {
        if (details.seekTime != null) this.handlers?.onCommand("seek", details.seekTime);
      });
      ms.setActionHandler("seekbackward", (details) => {
        const d = details.seekOffset || 10;
        this.handlers?.onCommand("seek", Math.max(0, this.audio.currentTime - d));
      });
      ms.setActionHandler("seekforward", (details) => {
        const d = details.seekOffset || 10;
        this.handlers?.onCommand("seek", this.audio.currentTime + d);
      });
      ms.setActionHandler("stop", () => { this.pause(); this.seek(0); });
    } catch {
      // не все обработчики поддерживаются
    }
  }

  private setMediaSession(track: ScTrack): void {
    if (!("mediaSession" in navigator)) return;
    const artwork = track.artwork_url?.replace("-large.", "-t500x500.") ?? undefined;
    try{
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.user?.username ?? "",
      album: "OneCloud music",
      artwork: artwork ? [{ src: artwork, sizes: "500x500", type: "image/jpeg" }] : [],
    });
    }catch{
      // A bad cover URL must not interrupt listening.
      navigator.mediaSession.metadata=null;
    }
  }

  private syncPlaybackState(): void {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = this.audio.paused ? "paused" : "playing";
    this.syncPositionState();
  }

  private syncPositionState(): void {
    if (!("mediaSession" in navigator)) return;
    try {
      const dur = this.audio.duration;
      if (!Number.isFinite(dur) || dur <= 0) return;
      navigator.mediaSession.setPositionState({
        duration: dur,
        position: Math.min(this.audio.currentTime, dur),
        playbackRate: Math.max(0.001, this.audio.playbackRate),
      });
    } catch {
      // playbackRate 0 или медиа не готово
    }
  }
}

export const engine = new Engine();
