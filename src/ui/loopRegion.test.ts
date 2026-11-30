import {describe,it,expect} from 'vitest';
import {normalizeLoop,closestHandle,loopViewport} from './loopRegion';
describe('short loop editing',()=>{
 it('swaps reversed endpoints',()=>expect(normalizeLoop(8,3,10)).toEqual([3,8]));
 it('keeps a quarter-second loop at either end of a track',()=>{expect(normalizeLoop(10,10,10)).toEqual([9.75,10]);expect(normalizeLoop(0,0,10)).toEqual([0,.25])});
 it('clamps points to the track',()=>expect(normalizeLoop(-4,30,10)).toEqual([0,10]));
 it('handles a track shorter than the minimum',()=>expect(normalizeLoop(0,.1,.1)).toEqual([0,.1]));
 it('chooses the nearest overlapping handle in pixels',()=>{expect(closestHandle(108,100,110)).toBe('b');expect(closestHandle(102,100,110)).toBe('a');expect(closestHandle(130,100,110)).toBeNull()});
 it('zooms to the loop with margins inside the track',()=>{expect(loopViewport(2,3,180)).toEqual([1.88,3.12]);expect(loopViewport(0,1,180)[0]).toBe(0)});
});
