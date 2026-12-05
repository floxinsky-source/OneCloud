// Тесты извлечения текста со страницы Genius (чистая функция без Electron).
import { describe, expect, it } from "vitest";
import { decodeEntities, extractGeniusLyrics, maskToken } from "./genius";

// Минимальный фрагмент реальной разметки genius.com: два вложенных контейнера
// с data-lyrics-container="true", внутри <br/>, ссылки-рефы и вложенные div.
const FIXTURE = `
<html><body>
<div class="Lyrics__Root">
<div data-lyrics-container="true" class="Lyrics__Container">
  <a href="#" data-children-count="1">[Куплет 1]</a><br>
  Раз, два — время вышло<br>
  <span>Нажимаем на кнопку</span><br>
  <div class="Annotation">поп-ап</div>
  Ещё одна строка
</div>
<div data-lyrics-container="true">
  [Припев]<br>
  И снова &quot;день&quot;, &amp; ночь&#x27;<br>
  Третий куплет — <a>реф</a>
</div>
<div class="Footer">Embed</div>
</div>
</body></html>
`;

describe("extractGeniusLyrics", () => {
  it("достаёт текст из всех контейнеров, без тегов и секционных маркеров", () => {
    const text = extractGeniusLyrics(FIXTURE);
    expect(text).toContain("Раз, два — время вышло");
    expect(text).toContain("Ещё одна строка");
    expect(text).toContain("Третий куплет");
    // вложенный div («поп-ап») тоже попал внутрь, теги сняты
    expect(text).toContain("поп-ап");
    // маркеры секций и html-мусор убраны
    expect(text).not.toContain("[Куплет 1]");
    expect(text).not.toContain("[Припев]");
    expect(text).not.toContain("<span>");
    expect(text).not.toContain("Embed");
  });

  it("разкодирует html-сущности", () => {
    const text = extractGeniusLyrics(FIXTURE);
    expect(text).toContain('"день"');
    expect(text).toContain("& ночь");
    expect(text).toContain("ночь'");
  });

  it("нет контейнеров — пустая строка (страница заблокирована/другая разметка)", () => {
    expect(extractGeniusLyrics("<html><body>Access denied</body></html>")).toBe("");
    expect(extractGeniusLyrics("")).toBe("");
  });

  it("слишком короткий результат отбрасывается (защита от мусора)", () => {
    expect(extractGeniusLyrics('<div data-lyrics-container="true">Мало строк</div>')).toBe("");
  });
});

describe("decodeEntities / maskToken", () => {
  it("основные сущности", () => {
    expect(decodeEntities("a&amp;b&nbsp;c&#x27;d&quot;e")).toBe("a&b c'd\"e");
  });

  it("маска токена не раскрывает значение", () => {
    const masked = maskToken("AbCdEfGhIjKlMnOpQrStUvWxYz0123456789");
    expect(masked.startsWith("AbCdEf")).toBe(true);
    expect(masked.endsWith("6789")).toBe(true);
    expect(masked).not.toContain("MnOpQrStUvWx");
  });
});
