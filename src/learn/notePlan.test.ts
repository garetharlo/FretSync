import {describe,expect,it} from 'vitest';
import {filtersForDetail,resultLine} from './notePlan';

describe('song detail and result line',()=>{
 it.each([
  [false,8,38,'Found a clear lead line'],
  [true,24,666,'Busy recording: showing the strongest notes only, use Detail to see more'],
  [true,0,19,'No clear guitar found'],
 ])('describes a %s mix with %i shown', (mix,shown,detected,expected)=>{
  expect(resultLine(mix,shown,detected)).toBe(expected);
 });
 it('moves note count, confidence and minimum length together in the Detail preset',()=>{
  const presets=[0,50,60,100].map(detail=>filtersForDetail(true,detail));
  expect(presets.map(p=>p.mode)).toEqual(['lead','lead','chords','everything']);
  expect(presets[0].threshold).toBeGreaterThan(presets[1].threshold);
  expect(presets[1].threshold).toBeGreaterThan(presets[3].threshold);
  expect(presets[0].minLength).toBeGreaterThan(presets[1].minLength);
  expect(presets[1].minLength).toBeGreaterThan(presets[3].minLength);
 });
});
