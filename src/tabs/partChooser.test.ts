import {describe,expect,it} from 'vitest';
import {partLabel} from './partChooser';

describe('plain words for parts',()=>{
 it('describes a part with its note count, and says when a part is not a guitar part',()=>{
  const part={name:'Lead guitar',notes:475,drums:false,usable:true,strings:6};
  expect(partLabel(part)).toBe('Lead guitar, 475 notes');
  expect(partLabel({...part,notes:3321})).toBe('Lead guitar, 3,321 notes');
  expect(partLabel({...part,notes:1})).toBe('Lead guitar, 1 note');
  expect(partLabel({...part,name:'Drums',drums:true,usable:false})).toBe('Drums, not a guitar part');
  expect(partLabel({...part,name:'Strings',strings:0,usable:false})).toBe('Strings, not a guitar part');
 });
});
