import type { UiSettings } from "../../shared/types";
export const SCENES: { key: UiSettings["vizScene"]; label: string; hint: string }[] = [
  { key:"ribbon",label:"Шёлк",hint:"Тонкие световые волны меняют рельеф в такт музыке" },
  { key:"eclipse",label:"Затмение",hint:"Солнечная корона реагирует на бас и высокие частоты" },
  { key:"tunnel",label:"Туннель",hint:"Кольца света раскрываются из глубины на каждом ударе" },
  { key: "aurora", label: "Аврора", hint: "Северное сияние плывёт и дышит от баса" },
  { key: "bokeh", label: "Боке", hint: "Мягкие огни ночного города" },
  { key: "stars", label: "Космос", hint: "Полёт сквозь звёзды, рывок на каждый удар" },
  { key: "rings", label: "Кольцо", hint: "Спектр вокруг обложки и волны от баса" },
  { key: "embers", label: "Искры", hint: "Светлячки поднимаются в такт музыке" },
  { key: "rays", label: "Лучи", hint: "Световые лучи и пылинки в них" },
];
