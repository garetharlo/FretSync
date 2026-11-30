import {Capacitor,SystemBars,SystemBarsStyle} from '@capacitor/core';

/** True inside the Capacitor (Android) app, false in a browser. Used only for what the native shell needs. */
export function isNativeApp():boolean{
 try{return Capacitor.isNativePlatform()}catch{return false}
}

/** Native app only: light status bar icons on the night theme, dark ones on the day theme, following the page's theme. */
export function followThemeWithSystemBars(){
 if(!isNativeApp())return;
 const apply=()=>void SystemBars.setStyle({style:document.documentElement.dataset.theme==='day'?SystemBarsStyle.Light:SystemBarsStyle.Dark}).catch(()=>{});
 apply();
 new MutationObserver(apply).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
}
