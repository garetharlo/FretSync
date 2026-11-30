import {afterEach,describe,expect,it,vi} from 'vitest';
import {Player} from './player';

const audition=vi.hoisted(()=>({
 context:{
  currentTime:2,sampleRate:48000,destination:{},resume:vi.fn(),
  createBuffer:vi.fn(),createBufferSource:vi.fn(),createGain:vi.fn()
 },
}));
vi.mock('./runtime',()=>({audioRuntime:{context:audition.context,onStop:vi.fn()}}));
const source=()=>({start:vi.fn(),stop:vi.fn(),connect:vi.fn(),disconnect:vi.fn()});
const gain=()=>({gain:{value:1,setValueAtTime:vi.fn(),linearRampToValueAtTime:vi.fn()},connect:vi.fn(),disconnect:vi.fn()});
afterEach(()=>vi.resetAllMocks());
function stepTwice(){
 const first=source(),second=source(),voice=gain();
 audition.context.createBuffer.mockReturnValue({getChannelData:()=>new Float32Array(38400)});
 audition.context.createBufferSource.mockReturnValueOnce(first).mockReturnValueOnce(second);
 audition.context.createGain.mockReturnValueOnce(voice).mockReturnValueOnce(gain());
 const player=new Player();
 player.audition([60]);
 player.audition([64]);
 return {first,second,voice};
}

describe('step audition envelopes',()=>{
 it('stops the previous pluck when a new step sounds',()=>{
  const {first,second}=stepTwice();
  expect(first.stop).toHaveBeenCalledOnce();
  expect(second.stop).not.toHaveBeenCalled();
 });
 it('releases the previous pluck with a short fade before stopping its source',()=>{
  const {first,second,voice}=stepTwice();
  expect(first.start).toHaveBeenCalledOnce();
  expect(second.start).toHaveBeenCalledOnce();
  expect(voice.gain.linearRampToValueAtTime).toHaveBeenCalledExactlyOnceWith(0,2.008);
  expect(first.stop).toHaveBeenCalledExactlyOnceWith(2.008);
  expect(second.stop).not.toHaveBeenCalled();
 });
});
