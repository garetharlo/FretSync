import {detectPitch} from './pitch';
self.onmessage=({data})=>{const result=detectPitch(new Float32Array(data.samples),data.sampleRate);self.postMessage({...result,time:data.time})};
