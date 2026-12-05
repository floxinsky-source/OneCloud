// Тесты провайдера QQ Music: разбор поиска, декодирование base64-LRC,
// отсев заглушек и чистка кредитных строк (чистые функции без сети).
import { describe, expect, it } from "vitest";
import { stripCreditLines, stripTitleCreditLine } from "../shared/lrc";
import { decodeQQLrc, parseQQSearch, qqHitToTrack, qqLyricsUsable, timedLines } from "./lyricsQQ";

// Фрагмент реального ответа поиска QQ Music (обрезан до нужных полей)
const SEARCH_FIXTURE = {
  code: 0,
  data: {
    song: {
      list: [
        {
          songmid: "003bJ4uW34wnt7",
          songname: "Deutschland",
          interval: 322,
          albumname: "Deutschland",
          singer: [{ name: "Rammstein" }],
        },
        {
          songmid: "002OFneW0eknU4",
          songname: "Deutschland (Live)",
          interval: 380,
          singer: [{ name: "Rammstein" }, { name: "Apocalyptica" }],
        },
        { songmid: "", songname: "" }, // мусорная запись отбрасывается
      ],
    },
  },
};

const RAW_LRC = [
  "[ti:DEUTSCHLAND]",
  "[ar:Rammstein]",
  "[offset:0]",
  "[00:00.00]Deutschland - Rammstein",
  "[00:21.41]Lyrics by：RICHARD Z. KRUSPE",
  "[00:42.82]Composed by：PAUL LANDERS",
  "[01:04.23]Du",
  "[01:04.93]Du hast du hast du hast",
].join("\n");

describe("parseQQSearch", () => {
  it("достаёт хиты с songmid и объединяет артистов через /", () => {
    const hits = parseQQSearch(SEARCH_FIXTURE);
    expect(hits).toHaveLength(2);
    expect(hits[0]).toEqual({
      songmid: "003bJ4uW34wnt7",
      songname: "Deutschland",
      singer: "Rammstein",
      interval: 322,
      albumname: "Deutschland",
    });
    expect(hits[1].singer).toBe("Rammstein/Apocalyptica");
  });

  it("пустой/битый ответ — пустой список", () => {
    expect(parseQQSearch(null)).toEqual([]);
    expect(parseQQSearch({})).toEqual([]);
    expect(parseQQSearch({ data: {} })).toEqual([]);
  });
});

describe("decodeQQLrc", () => {
  it("декодирует base64 с юникодом", () => {
    const lrc = "[00:01.00]Добрый вечер\n[00:02.00]おはよう";
    expect(decodeQQLrc(Buffer.from(lrc, "utf8").toString("base64"))).toBe(lrc);
  });

  it("битая base64 — пустая строка (кандидат отбросится)", () => {
    expect(decodeQQLrc("%%%не-base64%%%")).toBe("");
  });
});

describe("qqLyricsUsable / timedLines", () => {
  it("настоящий LRC проходит (достаточно строк с тайм-тегами)", () => {
    expect(timedLines(RAW_LRC)).toBe(5);
    expect(qqLyricsUsable(RAW_LRC)).toBe(true);
  });

  it("инструменталь «纯音乐，请欣赏» отбрасывается", () => {
    expect(qqLyricsUsable("[00:01.00]纯音乐，请欣赏\n[00:02.00]")).toBe(false);
  });

  it("только метаданные без тайм-тегов отбрасывается", () => {
    expect(qqLyricsUsable("[ti:Song]\n[ar:Artist]\n[by:]")).toBe(false);
  });

  it("пустой ответ отбрасывается", () => {
    expect(qqLyricsUsable("")).toBe(false);
  });
});

describe("чистка LRC (shared/lrc)", () => {
  it("stripCreditLines убирает Lyrics by/Composed by, текст остаётся", () => {
    const cleaned = stripCreditLines(RAW_LRC);
    expect(cleaned).not.toContain("Lyrics by");
    expect(cleaned).not.toContain("Composed by");
    expect(cleaned).toContain("Du hast du hast du hast");
    // метаданные [ti:]/[ar:] не потеряны (parseLrc их сам отфильтрует)
    expect(cleaned).toContain("[ti:DEUTSCHLAND]");
  });

  it("stripCreditLines убирает китайские кредиты 作词/作曲", () => {
    const lrc = "[00:00.00] 作词 : 黄伟文\n[00:00.45] 作曲 : 陈辉阳\n[00:01.35]宁愿滞留在此处";
    const cleaned = stripCreditLines(lrc);
    expect(cleaned).not.toContain("作词");
    expect(cleaned).not.toContain("作曲");
    expect(cleaned).toContain("宁愿滞留在此处");
  });

  it("stripTitleCreditLine убирает подпись «Название - Артист» на t=0", () => {
    const cleaned = stripTitleCreditLine(RAW_LRC, "Deutschland", "Rammstein");
    expect(cleaned).not.toContain("Deutschland - Rammstein");
    expect(cleaned).toContain("[01:04.23]Du");
  });

  it("stripTitleCreditLine не трогает настоящую строку песни с дефисом", () => {
    const lrc = "[00:00.00]Что-то - другое\n[00:05.00]Я хочу быть с ней - навсегда";
    expect(stripTitleCreditLine(lrc, "Кино", "Группа крови")).toBe(lrc);
  });
});

describe("qqHitToTrack", () => {
  it("нормализует хит и чистит LRC за один шаг", () => {
    const hit = parseQQSearch(SEARCH_FIXTURE)[0];
    const track = qqHitToTrack(hit, RAW_LRC);
    expect(track.trackName).toBe("Deutschland");
    expect(track.artistName).toBe("Rammstein");
    expect(track.duration).toBe(322);
    expect(track.syncedLyrics).not.toContain("Lyrics by");
    expect(track.syncedLyrics).toContain("[01:04.23]Du");
    expect(track.plainLyrics).toBeNull();
  });
});
