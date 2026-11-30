/** Reads the Night/Day colour tokens for canvas drawing. */
export const tok=(name:string)=>getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const isDay=()=>document.documentElement.dataset.theme==='day';
/** A hex colour with alpha, for canvas fills. */
export function alpha(hex:string,a:number){
 const h=hex.replace('#','');const n=parseInt(h.length===3?h.split('').map(c=>c+c).join(''):h.slice(0,6),16);
 return 'rgba('+(n>>16&255)+','+(n>>8&255)+','+(n&255)+','+a+')';
}
/** Runs now and again whenever the theme changes. */
export function onTheme(run:()=>void){run();if(typeof window!=='undefined')window.addEventListener('fretsync-theme',run)}
