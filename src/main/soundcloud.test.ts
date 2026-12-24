// Тесты фиксов SoundCloud: лайки и запись в плейлисты.
// Сетевой слой мокается (fetch + ./store + ./token + getClientId), сами сетевые функции
// soundcloud.ts прогоняются по-настоящему — проверяются метод, путь, query (client_id +
// oauth_token), порядок попыток и формы тела PUT playlists/{id}.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const db: Record<string, Record<string, unknown>> = {};
  return { db };
});

vi.mock("./store", () => ({
  readJson: (name: string, fallback: unknown) =>
    name in h.db ? (structuredClone(h.db[name]) as unknown) : (structuredClone(fallback) as unknown),
  writeJson: (name: string, data: unknown) => {
    h.db[name] = structuredClone(data) as Record<string, unknown>;
  },
}));

vi.mock("./token", () => ({
  readToken: async () => "test-oauth-token",
  writeToken: async () => undefined,
  readProfile: () => null,
  writeProfile: () => undefined,
  clearAuth: () => undefined,
}));

import { sc } from "./soundcloud";
import {
  addToPlaylist,
  buildLikeAttempts,
  buildPlaylistTrackForms,
  playlistTracksWithout,
  removeFromPlaylist,
  setLike,
  trackUrnOf,
} from "./soundcloud";

type FetchCall = { url: string; method: string; body?: unknown };

/** Очередь ответов: каждый handler получает (url, init) и возвращает статус + JSON. */
const queue: ((url: string, init: RequestInit) => { status: number; json?: unknown })[] = [];
const calls: FetchCall[] = [];

function mockFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      const urlStr = String(url);
      let parsedBody: unknown;
      try {
        parsedBody = init?.body != null ? JSON.parse(String(init.body)) : undefined;
      } catch {
        parsedBody = init?.body;
      }
      calls.push({ url: urlStr, method: init?.method ?? "GET", body: parsedBody });
      const handler = queue.shift();
      if (!handler) throw new Error(`неожиданный запрос: ${init?.method ?? "GET"} ${urlStr}`);
      const r = handler(urlStr, init ?? {});
      return {
        ok: r.status >= 200 && r.status < 300,
        status: r.status,
        statusText: String(r.status),
        text: async () => (r.json === undefined ? "" : JSON.stringify(r.json)),
      };
    }),
  );
}

const rawPlaylist = {
  id: 1,
  urn: "soundcloud:playlists:1",
  title: "Мой плейлист",
  sharing: "public",
  tracks: [{ id: 5, urn: "soundcloud:tracks:5", title: "пятый", kind: "track" }],
};

const rawTrack = { id: 7, urn: "soundcloud:tracks:7", title: "новый", kind: "track" };

beforeEach(() => {
  h.db.misc = { clientId: "cid-test", meId: 42 };
  queue.length = 0;
  calls.length = 0;
  mockFetch();
  // чтобы ensureClientId не ходил в сеть
  sc.api.clientId = "cid-test";
  (sc.api as unknown as { getClientId: () => Promise<string> }).getClientId = async () => "cid-test";
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("buildLikeAttempts (метод и путь лайка)", () => {
  it("лайк: первым идёт PUT users/{meId}/track_likes/{id} — как в веб-клиенте", () => {
    const a = buildLikeAttempts(42, 7, true);
    expect(a[0]).toMatchObject({ path: "users/42/track_likes/7", method: "PUT", mode: "track_likes" });
    expect(a.map((x) => `${x.method} ${x.path}`)).toContain("PUT me/track_likes/7");
  });

  it("анлайк: DELETE без POST-запаски (дубликаты убраны)", () => {
    const a = buildLikeAttempts(42, 7, false);
    expect(a[0]).toMatchObject({ method: "DELETE", path: "users/42/track_likes/7" });
    const keys = a.map((x) => `${x.method} ${x.path}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).not.toContain("POST users/42/track_likes/7");
  });

  it("без meId первый кандидат — me/track_likes", () => {
    expect(buildLikeAttempts(null, 7, true)[0]).toMatchObject({ path: "me/track_likes/7", method: "PUT" });
  });

  it("сохранённый рабочий режим ставится первым", () => {
    const a = buildLikeAttempts(42, 7, true, "me_track_likes");
    expect(a[0]).toMatchObject({ path: "me/track_likes/7", method: "PUT" });
  });

  it("PUT-запаска на me/{id} и POST-вариант идут после канонического", () => {
    const modes = buildLikeAttempts(42, 7, true).map((x) => x.mode);
    expect(modes).toEqual(["track_likes", "me_track_likes", "track_likes_post"]);
  });
});

describe("buildPlaylistTrackForms (тело PUT playlists/{id})", () => {
  it("форма веб-клиента: полный объект трека в конец списка", () => {
    const [objects, urns] = buildPlaylistTrackForms(rawPlaylist.tracks, rawTrack);
    expect(objects.form).toBe("full_objects");
    expect(objects.tracks).toHaveLength(2);
    expect((objects.tracks[1] as { id: number }).id).toBe(7);
    expect(urns.form).toBe("urns");
    expect(urns.tracks).toEqual(["soundcloud:tracks:5", "soundcloud:tracks:7"]);
  });

  it("трек уже в плейлисте — списки без дубликата", () => {
    const existing = [...rawPlaylist.tracks, rawTrack];
    const [objects, urns] = buildPlaylistTrackForms(existing, rawTrack);
    expect(objects.tracks).toHaveLength(2);
    expect(urns.tracks).toHaveLength(2);
  });

  it("сохранённая форма urns идёт первой", () => {
    const [first] = buildPlaylistTrackForms(rawPlaylist.tracks, rawTrack, "urns");
    expect(first.form).toBe("urns");
  });

  it("частичный трек без urn — urn строится из id", () => {
    expect(trackUrnOf({ id: 9 })).toBe("soundcloud:tracks:9");
    expect(trackUrnOf({ urn: "soundcloud:tracks:3", id: 9 })).toBe("soundcloud:tracks:3");
    expect(trackUrnOf(null)).toBeNull();
  });
});

describe("playlistTracksWithout (удаление)", () => {
  const tracks = [
    { id: 5, urn: "soundcloud:tracks:5" },
    { id: 7, urn: "soundcloud:tracks:7" },
  ];
  it("objects-форма фильтрует по id", () => {
    expect(playlistTracksWithout(tracks, 7, "full_objects")).toEqual([tracks[0]]);
  });
  it("urns-форма фильтрует по urn", () => {
    expect(playlistTracksWithout(tracks, 7, "urns")).toEqual(["soundcloud:tracks:5"]);
  });
});

describe("setLike (сетевой фикс лайка)", () => {
  it("лайк уходит как PUT users/{id}/track_likes/{id} с client_id и oauth_token в query", async () => {
    queue.push(() => ({ status: 200 }));
    await expect(setLike(7, true)).resolves.toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("PUT");
    expect(calls[0].url).toContain("https://api-v2.soundcloud.com/users/42/track_likes/7?");
    expect(calls[0].url).toContain("client_id=cid-test");
    expect(calls[0].url).toContain("oauth_token=test-oauth-token");
    // рабочий способ запомнен в misc
    expect(h.db.misc.likeToggle).toBe("track_likes");
  });

  it("анлайк — DELETE по тому же пути", async () => {
    queue.push(() => ({ status: 200 }));
    await expect(setLike(7, false)).resolves.toBe(true);
    expect(calls[0].method).toBe("DELETE");
    expect(calls[0].url).toContain("/users/42/track_likes/7?");
  });

  it("404 на PUT с протухшим meId — профиль обновляется и лайк повторяется с новым id", async () => {
    queue.push(() => ({ status: 404 })); // users/42/... -> 404
    queue.push(() => ({ status: 200, json: { id: 99, username: "fresh" } })); // GET me
    queue.push(() => ({ status: 200 })); // PUT users/99/...
    await expect(setLike(7, true)).resolves.toBe(true);
    expect(calls).toHaveLength(3);
    expect(calls[0]).toMatchObject({ method: "PUT" });
    expect(calls[0].url).toContain("/users/42/track_likes/7");
    expect(calls[1].method).toBe("GET");
    expect(calls[1].url).toContain("/me?");
    expect(calls[2].method).toBe("PUT");
    expect(calls[2].url).toContain("/users/99/track_likes/7");
    expect(h.db.misc.meId).toBe(99);
  });

  it("если users-маршрут не отвечает — fallback на me/track_likes", async () => {
    queue.push(() => ({ status: 404 })); // users/42/...
    queue.push(() => ({ status: 200, json: { id: 42 } })); // GET me — тот же id, без повторов
    queue.push(() => ({ status: 200 })); // PUT me/track_likes/7
    await expect(setLike(7, true)).resolves.toBe(true);
    expect(calls).toHaveLength(3);
    expect(calls[2].url).toContain("https://api-v2.soundcloud.com/me/track_likes/7?");
    expect(h.db.misc.likeToggle).toBe("me_track_likes");
  });

  it("полная неудача — ошибка со списком попыток (никаких likes/tracks и me/favorites)", async () => {
    for (let i = 0; i < 6; i++) queue.push(() => ({ status: 404 }));
    await expect(setLike(7, true)).rejects.toThrow(/Пробовали/);
    const urls = calls.map((c) => c.url);
    expect(urls.some((u) => u.includes("likes/tracks"))).toBe(false);
    expect(urls.some((u) => u.includes("me/favorites"))).toBe(false);
    expect(urls.some((u) => u.includes("/users/42/track_likes/7"))).toBe(true);
  });

  it("401/403 — AuthError (сессия недействительна), без перебора остальных попыток", async () => {
    queue.push(() => ({ status: 401 }));
    await expect(setLike(7, true)).rejects.toThrow("Сессия SoundCloud недействительна");
    expect(calls).toHaveLength(1);
  });
});

describe("addToPlaylist (сетевой фикс плейлистов)", () => {
  it("GET полного ресурса -> PUT playlists/{id} с добавленным объектом трека", async () => {
    queue.push(() => ({ status: 200, json: rawPlaylist })); // GET playlists/1
    queue.push(() => ({ status: 200, json: rawTrack })); // GET tracks/7
    queue.push(() => ({ status: 200, json: { ...rawPlaylist, tracks: [...rawPlaylist.tracks, rawTrack] } })); // PUT
    await expect(addToPlaylist(1, 7)).resolves.toBe(true);
    expect(calls).toHaveLength(3);
    expect(calls[0].method).toBe("GET");
    expect(calls[0].url).toContain("/playlists/1?representation=full");
    expect(calls[2].method).toBe("PUT");
    expect(calls[2].url).toContain("/playlists/1?representation=full");
    const body = calls[2].body as { title?: string; tracks: { id: number }[] };
    expect(body.title).toBe("Мой плейлист"); // прочие поля ресурса сохранены
    expect(body.tracks).toHaveLength(2);
    expect(body.tracks[1]).toMatchObject({ id: 7, urn: "soundcloud:tracks:7" });
    expect(h.db.misc.playlistAdd).toBe("full_objects");
  });

  it("трек уже в плейлисте — false и без PUT", async () => {
    queue.push(() => ({ status: 200, json: { ...rawPlaylist, tracks: [...rawPlaylist.tracks, rawTrack] } }));
    await expect(addToPlaylist(1, 7)).resolves.toBe(false);
    expect(calls).toHaveLength(1);
  });

  it("строгая валидация: objects-форма отклонена (400) — повтор с urn-формой", async () => {
    queue.push(() => ({ status: 200, json: rawPlaylist })); // GET playlists/1
    queue.push(() => ({ status: 200, json: rawTrack })); // GET tracks/7
    queue.push(() => ({ status: 400 })); // PUT (full_objects) -> отклонено
    queue.push(() => ({ status: 200 })); // PUT (urns) -> ок
    await expect(addToPlaylist(1, 7)).resolves.toBe(true);
    expect(calls).toHaveLength(4);
    const urnBody = calls[3].body as { tracks: string[] };
    expect(urnBody.tracks).toEqual(["soundcloud:tracks:5", "soundcloud:tracks:7"]);
    expect(h.db.misc.playlistAdd).toBe("urns");
  });

  it("запомненная форма urns используется первой при следующих добавлениях", async () => {
    h.db.misc = { clientId: "cid-test", meId: 42, playlistAdd: "urns" };
    queue.push(() => ({ status: 200, json: rawPlaylist }));
    queue.push(() => ({ status: 200, json: rawTrack }));
    queue.push(() => ({ status: 200 }));
    await expect(addToPlaylist(1, 7)).resolves.toBe(true);
    expect(calls).toHaveLength(3);
    expect((calls[2].body as { tracks: string[] }).tracks).toEqual(["soundcloud:tracks:5", "soundcloud:tracks:7"]);
  });

  it("полная неудача — понятная ошибка вместо 404-каскада", async () => {
    queue.push(() => ({ status: 200, json: rawPlaylist }));
    queue.push(() => ({ status: 200, json: rawTrack }));
    queue.push(() => ({ status: 404 }));
    queue.push(() => ({ status: 404 }));
    await expect(addToPlaylist(1, 7)).rejects.toThrow("SoundCloud не позволил изменить плейлист");
  });
});

describe("removeFromPlaylist (сетевой фикс удаления)", () => {
  it("GET ресурса -> PUT без трека", async () => {
    queue.push(() => ({ status: 200, json: { ...rawPlaylist, tracks: [...rawPlaylist.tracks, rawTrack] } }));
    queue.push(() => ({ status: 200 }));
    await expect(removeFromPlaylist(1, 7)).resolves.toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls[1].method).toBe("PUT");
    const body = calls[1].body as { tracks: { id: number }[] };
    expect(body.tracks).toHaveLength(1);
    expect(body.tracks[0].id).toBe(5);
  });

  it("тека в плейлисте нет — успех без PUT", async () => {
    queue.push(() => ({ status: 200, json: rawPlaylist }));
    await expect(removeFromPlaylist(1, 7)).resolves.toBe(true);
    expect(calls).toHaveLength(1);
  });
});
