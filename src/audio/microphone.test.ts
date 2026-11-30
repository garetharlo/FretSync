import {describe,it,expect,vi} from 'vitest';
import {MicrophoneManager} from './microphone';
function stream(){const stop=vi.fn();return {active:true,getTracks:()=>[{stop,addEventListener:vi.fn()}]} as unknown as MediaStream}
describe('one shared microphone owner',()=>{
 it('coalesces concurrent permission requests and reuses an active stream',async()=>{const media=stream(),request=vi.fn(async()=>media),manager=new MicrophoneManager(request);const [a,b]=await Promise.all([manager.start(),manager.start()]);expect(a).toBe(b);expect(await manager.start()).toBe(media);expect(request).toHaveBeenCalledTimes(1);expect(manager.state).toBe('listening');manager.stop();expect(media.getTracks()[0].stop).toHaveBeenCalled();expect(manager.state).toBe('off')});
 it('reports denial and allows a later request',async()=>{const request=vi.fn().mockRejectedValueOnce(new DOMException('denied','NotAllowedError')).mockResolvedValueOnce(stream()),manager=new MicrophoneManager(request);await expect(manager.start()).rejects.toThrow();expect(manager.state).toBe('denied');await manager.start();expect(request).toHaveBeenCalledTimes(2);expect(manager.state).toBe('listening')});
 it('stops a stream granted after its owner has left',async()=>{let resolve!:(s:MediaStream)=>void;const manager=new MicrophoneManager(()=>new Promise(r=>resolve=r));const pending=manager.start();manager.stop();const media=stream();resolve(media);await expect(pending).rejects.toThrow('cancelled');expect(media.getTracks()[0].stop).toHaveBeenCalled();expect(manager.state).toBe('off')});
 it('reports unsupported input without guessing',async()=>{const manager=new MicrophoneManager(undefined);await expect(manager.start()).rejects.toThrow();expect(manager.state).toBe('unsupported')});
});
