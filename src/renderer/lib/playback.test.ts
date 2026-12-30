import { describe,expect,it } from "vitest";
import { freshTracks,nextIndex } from "./queue";
import { atPosition,lineIndex } from "./lineAt";
import { readableMessage } from "./message";
import { snowActive,untilTomorrow } from "../../shared/season";
import type { ScTrack } from "../../shared/types";

const track=(id:number)=>({id,title:"Track "+id,permalink_url:"https://soundcloud.com/test/"+id}) as ScTrack;

describe("управление очередью",()=>{
  const queue=[1,2,3].map(track);
  it("обычный режим останавливается на последнем треке",()=>{
    expect(nextIndex(queue,1,false,false,new Set())).toBe(2);
    expect(nextIndex(queue,2,false,false,new Set())).toBe(-1);
    expect(nextIndex([],0,true,true,new Set())).toBe(-1);
  });
  it("повтор списка замыкает очередь",()=>{
    expect(nextIndex(queue,2,false,true,new Set())).toBe(0);
    expect(nextIndex([track(3)],0,true,true,new Set())).toBe(0);
  });
  it("перемешивание проходит все треки один раз и заканчивается",()=>{
    const played=new Set<number>();
    const second=nextIndex(queue,0,true,false,played);
    const last=nextIndex(queue,second,true,false,played);
    expect([0,second,last].sort()).toEqual([0,1,2]);
    expect(nextIndex(queue,last,true,false,played)).toBe(-1);
    expect(nextIndex(queue,last,true,true,played)).not.toBe(last);
  });
  it("отбрасывает недоступные и повторные рекомендации",()=>{
    expect(freshTracks(queue,[track(2),track(4),track(4),{...track(8),streamable:false},{...track(9),policy:"BLOCK"},track(11)]).map(t=>t.id)).toEqual([4,11]);
  });
});

describe("строка песни",()=>{
  const lines=[{time:1,text:"Старт"},{time:3,text:"Старая"},{time:3,text:"Новая"},{time:9,text:"Конец"}];
  it("до первой строки и при отсутствии таймингов текст скрыт",()=>{
    expect(atPosition([],0)).toBe("");
    expect(atPosition(lines,.99)).toBe("");
    expect(lineIndex(lines,NaN)).toBe(-1);
  });
  it("одинаковые метки и перемотка назад",()=>{
    expect(atPosition(lines,3)).toBe("Новая");
    expect(atPosition(lines,10)).toBe("Конец");
    expect(atPosition(lines,1)).toBe("Старт");
  });
});

describe("сезонный снег",()=>{
  it("первое декабря, високосный февраль и конец зимы",()=>{
    expect(snowActive("winter",new Date(2027,10,30,23,59,59))).toBe(false);
    expect(snowActive("winter",new Date(2027,11,1))).toBe(true);
    expect(snowActive("winter",new Date(2028,0,1))).toBe(true);
    expect(snowActive("winter",new Date(2028,1,29,23,59,59))).toBe(true);
    expect(snowActive("winter",new Date(2028,2,1))).toBe(false);
    expect(untilTomorrow(new Date(2028,1,29,23,59,59))).toBe(1150);
  });
  it("явные настройки работают круглый год",()=>{
    for(let m=0;m<12;m++){
      expect(snowActive("always",new Date(2027,m,1))).toBe(true);
      expect(snowActive("off",new Date(2027,m,1))).toBe(false);
    }
  });
});

describe("ошибки из IPC",()=>{
  it("распознаёт исходное сообщение при нажатии лайка",()=>{
    expect(readableMessage("Не удалось поставить лайк: Error invoking remote method 'user:like': AuthError: Сессия SoundCloud недействительна, войдите заново")).toBe("Подтвердите вход в SoundCloud заново");
  });
  it("не выводит системные обёртки или полный адрес",()=>{
    const result=readableMessage("Error invoking remote method 'sc:resolve': Error: Не найдена ссылка https://example.com/list");
    expect(result).not.toMatch(/https|remote method|Error/);
  });
});
