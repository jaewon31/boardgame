import { useEffect } from 'react';
import { watchWebViewport } from './webViewport';

// Scoped web overrides: native components still use their original StyleSheets.
const css = `
html, body { overflow:hidden; overscroll-behavior:none; }
html, body, #root { width:100%; height:100%; margin:0; background:#101C18; }
#root { container:table-shell / size; position:fixed; left:0; top:var(--visual-top,0px); height:100vh; height:100dvh; height:var(--table-viewport,100dvh); overflow:hidden; padding-left:env(safe-area-inset-left); padding-right:env(safe-area-inset-right); box-sizing:border-box; }
input, textarea { font-size:16px; scroll-margin-block:24px; }
[role="button"], [role="tab"], [role="radio"] { touch-action:manipulation; flex-shrink:0; }
/* 6-5-6 (R656-02): keyboard focus is this outline only; the champagne ring means selected / reserved. */
[role="button"]:focus-visible, [role="tab"]:focus-visible, [role="switch"]:focus-visible, [role="radio"]:focus-visible, [role="slider"]:focus-visible { outline:2px solid #DFC98D; outline-offset:2px; }
[data-testid="web-page"] { height:var(--input-viewport,100dvh); max-height:var(--input-viewport,100dvh); overflow-y:auto; overflow-x:hidden; }
[data-testid="web-page-content"] { flex-shrink:0; min-height:100%; }
[data-testid="web-page-content"] > * { flex-shrink:0; }
[data-testid="web-page-content"] > div { min-height:min-content; }
[data-testid="web-lobby"], [data-testid="web-stats"] {
  overflow-y:auto; overflow-x:hidden; justify-content:flex-start; width:100%; max-width:600px; align-self:center;
}
[data-testid="web-lobby"] > *, [data-testid="web-stats"] > * { flex-shrink:0; }
[data-testid="web-stats"] > div { min-height:min-content; }
[data-testid="web-game"] { overflow:hidden; justify-content:flex-start; }
/* 6-3: the table artwork scales itself (contain) and scrolls internally when too short; it takes all the height left. */
[data-testid="web-game-header"], [data-testid="web-game-footer"] {
  width:100%; max-width:900px; align-self:center; flex-shrink:0;
}
[data-testid="web-game-table"] { align-self:stretch; width:100%; min-height:0; flex-grow:1; flex-shrink:1; }
[data-testid="web-game-footer"] { margin-top:0; }
[data-testid="web-modal-overlay"] {
  position:fixed !important; left:0; right:0; top:var(--visual-top,0px); bottom:auto;
  height:var(--input-viewport,100dvh) !important; max-height:var(--input-viewport,100dvh); box-sizing:border-box;
  padding-top:max(12px,env(safe-area-inset-top)) !important;
  padding-bottom:max(12px,env(safe-area-inset-bottom)) !important;
  padding-left:max(16px,env(safe-area-inset-left)) !important;
  padding-right:max(16px,env(safe-area-inset-right)) !important;
}
[data-testid="web-modal-panel"] {
  width:100%; max-width:480px; align-self:center; max-height:100%; overflow-y:auto; flex-shrink:1;
}
[data-testid="web-modal-panel"] > * { flex-shrink:0; }
[data-testid="modal-scroll-body"] { flex-shrink:1 !important; min-height:0 !important; }
/* FT-BUG-014 chat: never taller than the visible area (landscape keyboard); header and input stay, the list shrinks. */
[data-chat-panel="true"] { min-height:min(280px,100%); }
[data-chat-panel="true"] > [data-testid="chat-list"] { flex-shrink:1 !important; min-height:0 !important; }
[data-testid="web-review"] { overflow:hidden; }
@container table-shell (max-height:600px) {
  [data-testid="web-page-content"] { justify-content:flex-start; }
}
@container table-shell (min-aspect-ratio:1/1) and (max-height:600px) and (min-width:600px) {
  [data-testid="web-game"] { display:grid; grid-template-columns:minmax(0,1fr) 176px; grid-template-rows:50px minmax(275px,1fr); }
  [data-testid="web-game-header"] { grid-column:1 / span 2; grid-row:1; max-width:none; }
  [data-testid="web-game-table"] { grid-column:1; grid-row:2; width:100%; height:100%; min-height:275px; }
  [data-testid="web-game-footer"] { grid-column:2; grid-row:2; position:static; margin:48px 0 0; align-self:end; padding:8px; }
  [data-testid="web-game-actions"] { flex-direction:column; align-items:stretch; gap:8px; }
  [data-testid="web-game-actions"] > [role="button"] { flex:none; height:54px; min-height:54px; }
}
@media(prefers-reduced-motion:reduce) { *, *::before, *::after { animation-duration:0.01ms !important; transition-duration:0.01ms !important; } }
`;

export function useWebLayout() {
  useEffect(() => {
    const style=document.createElement('style');style.textContent=css;document.head.append(style);
    const viewport=document.querySelector('meta[name="viewport"]');
    const previous=viewport?.getAttribute('content');
    viewport?.setAttribute('content','width=device-width, initial-scale=1, viewport-fit=cover');
    const disposeViewport=watchWebViewport();
    return()=>{style.remove();disposeViewport();if(previous)viewport?.setAttribute('content',previous);};
  },[]);
}
