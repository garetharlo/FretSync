/** The part chooser: one radio button per part of a tab file. Stage 3 (opening a tab file from this device) uses it. */
import type {TabTrackInfo} from './readTab';

const count=(n:number)=>n.toLocaleString('en-US')+(n===1?' note':' notes');
/** One part of a tab in plain words, such as "Lead guitar, 475 notes". */
export function partLabel(track:Pick<TabTrackInfo,'name'|'notes'|'drums'|'usable'|'strings'>):string{
 if(track.drums||!track.strings)return track.name+', not a guitar part';
 return track.name+', '+count(track.notes);
}

/** Fills `list` with the parts and returns the one chosen to start with (none when no part can be used). */
export function renderPartList(list:HTMLElement,tracks:readonly TabTrackInfo[]):TabTrackInfo|undefined{
 list.replaceChildren();
 const first=tracks.find(t=>t.recommended)??tracks.find(t=>t.usable);
 for(const track of tracks){
  const label=document.createElement('label'),input=document.createElement('input'),text=document.createElement('span');
  label.className='find-tab-part'+(track.usable?'':' unavailable');
  input.type='radio';input.name='find-tab-part';input.value=String(track.index);input.disabled=!track.usable;input.checked=track===first;
  text.textContent=partLabel(track);
  label.append(input,text);
  if(track.recommended){const tag=document.createElement('em');tag.textContent='Recommended';label.append(tag)}
  list.append(label);
 }
 return first;
}
