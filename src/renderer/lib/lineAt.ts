/** Последняя начавшаяся строка. До вступления возвращаем -1. */
export function lineIndex(lines:readonly {time:number}[], time:number):number {
  if(!Number.isFinite(time))return -1;
  let lo=0,hi=lines.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(lines[mid].time<=time)lo=mid+1;
    else hi=mid;
  }
  return lo-1;
}
export function atPosition(lines:readonly {time:number;text:string}[],time:number):string {
  return lines[lineIndex(lines,time)]?.text??"";
}
