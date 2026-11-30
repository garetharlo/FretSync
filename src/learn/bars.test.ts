import {afterEach,describe,expect,it,vi} from 'vitest';
import {SongBars} from './bars';

class Control extends EventTarget {
 value='';
 hidden=false;
 disabled=false;
 open=false;
 textContent='';
 onclick?:()=>void;
 get valueAsNumber(){return this.value===''?NaN:Number(this.value)}
 setAttribute(){}
}
afterEach(()=>vi.unstubAllGlobals());
describe('song tempo commit',()=>{
 it('waits for Enter while 200 is typed and keeps the same two bars',()=>{
  const fields=new Map<string,Control>(),field=(id:string)=>{
   if(!fields.has(id))fields.set(id,new Control());
   return fields.get(id)!;
  };
  vi.stubGlobal('document',{querySelector:field,getElementById:field});
  const applyLoop=vi.fn(),bars=new SongBars({
   duration:()=>8,time:()=>0,playing:()=>false,rate:()=>1,
   setGrid:vi.fn(),setMode:vi.fn(),applyLoop,save:vi.fn()
  });
  bars.restore({bpm:120,beats:4,anchor:0},0,4);
  const tempo=field('bars-tempo');
  for(const part of ['2','20','200']){
   tempo.value=part;
   tempo.dispatchEvent(new Event('input'));
  }
  expect(applyLoop).not.toHaveBeenCalled();
  const enter=new Event('keydown',{cancelable:true});
  Object.defineProperty(enter,'key',{value:'Enter'});
  tempo.dispatchEvent(enter);
  expect(applyLoop).toHaveBeenCalledExactlyOnceWith([0,2.4],false);
  expect(field('bars-next').disabled).toBe(false);
 });
});
