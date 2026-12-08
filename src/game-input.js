export function blocksGameShortcut(event){
  const target=event.target;
  return event.isComposing||document.body.classList.contains('lobby-open')||
    target instanceof HTMLElement&&(target.isContentEditable||target.matches('input, textarea, select'));
}

