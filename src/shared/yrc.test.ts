import { expect, it } from "vitest";
import { parseLrc } from "./lrc";
import { yrcToLrc } from "./yrc";

it("берёт настоящие тайминги слов из yrc", () => {
  const [line] = parseLrc(yrcToLrc("[1000,2000](1000,300,0)При(1300,200,0)вет (2000,500,0)мир"));
  expect(line.text).toBe("Привет мир");
  expect(line.words).toEqual([
    { word: "Привет", start: 1, end: 1.5 },
    { word: "мир", start: 2, end: 2.5 },
  ]);
});
