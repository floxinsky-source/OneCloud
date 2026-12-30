import { motion } from "framer-motion";
import { AudioLines, Bookmark, ChartNoAxesColumn, Clock3, Heart, House, Keyboard, ListMusic, Radio, Settings2, type LucideIcon } from "lucide-react";
import { useApp, type Page } from "../store";

type Item = [Page, string, LucideIcon];
const discover: Item[] = [["home","Главная",House],["feed","Лента",Radio],["charts","Чарты",ChartNoAxesColumn]];
const library: Item[] = [["likes","Лайки",Heart],["playlists","Плейлисты",ListMusic],["moments","Моменты",Bookmark],["history","История",Clock3]];

export function NavBar() {
  const page = useApp(s=>s.page);
  const go = useApp(s=>s.setPage);
  const active = page === "playlist" || page === "mine" ? "playlists" : page;
  const count = useApp(s=>s.moments.length);
  const track = useApp(s=>s.current);
  const row = ([key, label, Icon]: Item) => (
    <button key={key} onClick={()=>go(key)} aria-current={active===key ? "page" : undefined}>
      {active===key && <motion.span layoutId="nav-selection" className="oc-selection" transition={{ type:"spring", stiffness:430, damping:37 }}/>}
      <Icon size={18} strokeWidth={1.8}/><span>{label}</span>
      {key==="moments" && count>0 && <small>{count}</small>}
    </button>
  );
  return <nav className="oc-nav" aria-label="Разделы">
    <section>{discover.map(row)}</section>
    <section><h2>Медиатека</h2>{library.map(row)}</section>
    <div className="oc-spacer"/>
    <section>
      {track && row(["now","Сейчас играет",AudioLines])}
      <button onClick={()=>useApp.getState().toggleHelp()}><Keyboard size={18}/>Клавиши</button>
      {row(["settings","Настройки",Settings2])}
    </section>
  </nav>;
}
