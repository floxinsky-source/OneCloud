// Тесты провайдера NetEase Cloud Music: разбор поиска (включая шифрованный
// ответ-антибот), отсев заглушек и нормализация записи (чистые функции без сети).
import { describe, expect, it } from "vitest";
import { neHitToTrack, neteaseLyricUsable, parseNeteaseSearch } from "./lyricsNetease";

// Фрагмент реального ответа /api/search/get (формат artists + duration в мс)
const SEARCH_FIXTURE = {
  code: 200,
  result: {
    songs: [
      {
        id: 229835,
        name: "K歌之王",
        duration: 231000,
        artists: [{ name: "陈奕迅" }],
        album: { name: "打得火热" },
      },
      {
        id: 536622304,
        name: "Группа крови",
        duration: 284000,
        artists: [{ name: "Кино" }],
        album: { name: "Группа крови" },
      },
      { name: "без id — отбрасывается" },
    ],
    songCount: 2,
  },
};

// Антибот-ответ без cookie: result — шифротекст строкой
const ENCRYPTED_FIXTURE = {
  code: 200,
  result: "35b1748964af8a7c1d883e3a6f3c773bb35180d3a04974fa130f890d6f668c64b",
};

const GOOD_LRC = [
  "[00:00.00] 作词 : 黄伟文",
  "[00:00.45] 作曲 : 陈辉阳",
  "[00:01.35]宁愿滞留在此处",
  "[00:04.35]宁愿叫时间终止",
  "[00:08.18]我不会再信未来",
].join("\n");

describe("parseNeteaseSearch", () => {
  it("достаёт хиты и переводит длительность мс → сек", () => {
    const hits = parseNeteaseSearch(SEARCH_FIXTURE);
    expect(hits).toHaveLength(2);
    expect(hits[0]).toEqual({
      id: 229835,
      name: "K歌之王",
      artist: "陈奕迅",
      duration: 231,
      album: "打得火热",
    });
    expect(hits[1]).toEqual({
      id: 536622304,
      name: "Группа крови",
      artist: "Кино",
      duration: 284,
      album: "Группа крови",
    });
  });

  it("шифрованный ответ (антибот без cookie) — пустой список", () => {
    expect(parseNeteaseSearch(ENCRYPTED_FIXTURE)).toEqual([]);
  });

  it("пустой/битый ответ — пустой список", () => {
    expect(parseNeteaseSearch(null)).toEqual([]);
    expect(parseNeteaseSearch({ code: 200 })).toEqual([]);
  });
});

describe("neteaseLyricUsable", () => {
  it("настоящий LRC проходит", () => {
    expect(neteaseLyricUsable(GOOD_LRC)).toBe(true);
  });

  it("заглушка «暂无歌词» (текста нет) отбрасывается", () => {
    expect(neteaseLyricUsable("[00:00.00]暂无歌词")).toBe(false);
  });

  it("инструменталь «纯音乐，请欣赏» отбрасывается", () => {
    expect(neteaseLyricUsable("[00:01.00]纯音乐，请欣赏\n[00:02.00]\n[00:03.00]")).toBe(false);
  });

  it("пустой ответ отбрасывается", () => {
    expect(neteaseLyricUsable("")).toBe(false);
    expect(neteaseLyricUsable("[00:00.00]")).toBe(false);
  });
});

describe("neHitToTrack", () => {
  it("нормализует хит, чистит кредиты и оставляет синхронный LRC", () => {
    const hit = parseNeteaseSearch(SEARCH_FIXTURE)[1];
    const track = neHitToTrack(hit, GOOD_LRC);
    expect(track.trackName).toBe("Группа крови");
    expect(track.artistName).toBe("Кино");
    expect(track.duration).toBe(284);
    expect(track.albumName).toBe("Группа крови");
    expect(track.syncedLyrics).not.toContain("作词");
    expect(track.syncedLyrics).not.toContain("作曲");
    expect(track.syncedLyrics).toContain("宁愿滞留在此处");
  });

  it("первая строка-подпись «Название - Артист» убирается", () => {
    const hit = parseNeteaseSearch(SEARCH_FIXTURE)[1];
    const lrc = "[00:00.00]Группа крови - Кино\n[00:06.53]Пластмассовый мир победил";
    const track = neHitToTrack(hit, lrc);
    expect(track.syncedLyrics).not.toContain("Группа крови - Кино");
    expect(track.syncedLyrics).toContain("Пластмассовый мир победил");
  });
});
