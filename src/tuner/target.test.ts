import {describe,it,expect} from 'vitest';
import {DEFAULT_SETTINGS} from '../app/settings';
import {tunerTarget} from './target';

describe('guitar tuner targets',()=>{
 it('calls F2 100 cents sharp on low E in Automatic and in tune only in Any note',()=>{
  const hz=87.30705785825;
  expect(tunerTarget(hz,DEFAULT_SETTINGS,'auto')).toMatchObject({string:0,target:40,matched:false});
  expect(tunerTarget(hz,DEFAULT_SETTINGS,'auto').cents).toBeCloseTo(100);
  expect(tunerTarget(hz,DEFAULT_SETTINGS,'chromatic')).toMatchObject({string:null,target:41,matched:true});
 });
 it('uses the lower string at an exact midpoint between strings',()=>{
  expect(tunerTarget(Math.sqrt(82.4068892282*110),DEFAULT_SETTINGS,'auto').string).toBe(0);
 });
 it.each([
  ['Standard',82.406889,40],['Drop D',73.416192,38],['DADGAD',73.416192,38],
  ['Open G',73.416192,38],['Open D',73.416192,38],['Eb Standard',77.781746,39]
 ])('uses the sounding low string of %s',(tuningName,hz,target)=>{
  expect(tunerTarget(hz,{...DEFAULT_SETTINGS,tuningName},'auto')).toMatchObject({string:0,target,matched:true});
 });
 it('uses capo and reference A and respects a manually selected string',()=>{
  const settings={...DEFAULT_SETTINGS,capo:2,referenceA:432};
  const hz=432*2**(-27/12);
  expect(tunerTarget(hz,settings,'auto')).toMatchObject({target:42,string:0,matched:true});
  expect(tunerTarget(hz,settings,'1')).toMatchObject({target:47,string:1,matched:false});
  expect(tunerTarget(hz,{...settings,capo:0},'auto').matched).toBe(false);
  expect(tunerTarget(hz,{...settings,referenceA:440},'auto').matched).toBe(false);
 });
});
