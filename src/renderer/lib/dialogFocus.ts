// Keep keyboard focus inside the top dialog, including during fade transitions.
// Observe only layers added to the main shell, never the changing lyric spans.
const selector = '[aria-modal="true"]';
const focusable = 'button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex="0"],summary';

function visibleActions(panel:HTMLElement) {
  return [...panel.querySelectorAll<HTMLElement>(focusable)].filter(n => n.tabIndex>=0 && n.getClientRects().length>0);
}

export function installDialogFocus() {
  const root=document.querySelector(".oc-shell");
  if(!root)return;
  let current: HTMLElement|null=null;
  let previous: HTMLElement|null=null;
  function update(){
    const dialogs=[...document.querySelectorAll<HTMLElement>(selector)];
    const dialog=dialogs.at(-1)??null;
    if(current===dialog)return;
    if(dialog){
      if(!current && !dialog.contains(document.activeElement) && document.activeElement instanceof HTMLElement)
        previous=document.activeElement;
      if(!dialog.contains(document.activeElement)){
        dialog.tabIndex=-1;
        dialog.focus({preventScroll:true});
      }
    }else if(previous?.isConnected){
      previous.focus({preventScroll:true});
      previous=null;
    }
    current=dialog;
  }
  const layers=new MutationObserver(update);
  layers.observe(root,{childList:true});
  update();
  function trap(e:KeyboardEvent){
    if(e.defaultPrevented || e.key!=="Tab")return;
    // Imports and duplicate review can be rendered inside a page.
    update();
    if(!current)return;
    const controls=visibleActions(current);
    const index=controls.indexOf(document.activeElement as HTMLElement);
    if(index===-1 || (e.shiftKey?index===0:index===controls.length-1)){
      e.preventDefault();
      const target=e.shiftKey?controls.at(-1):controls[0];
      (target??current).focus();
    }
  }
  document.addEventListener("keydown",trap,true);
  return ()=>{layers.disconnect();document.removeEventListener("keydown",trap,true)};
}
