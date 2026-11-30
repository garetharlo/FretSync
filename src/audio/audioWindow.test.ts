import {describe,it,expect} from 'vitest';
import * as tf from '@tensorflow/tfjs';
import {BasicPitch} from '@spotify/basic-pitch';
import {audioWindow,WINDOW_SAMPLES,WINDOW_HOP,PREFIX_SAMPLES} from './audioWindow';
describe('streamed Basic Pitch input windows',()=>{
 it.each([200,43844,80000])('matches the original framing exactly for %i samples',async length=>{
  await tf.setBackend('cpu');const samples=Float32Array.from({length},(_,i)=>Math.sin(i*.01));
  // prepareData does not access the model; call it without loading weights.
  tf.engine().startScope();try{
   const [original]=await BasicPitch.prototype.prepareData.call({} as BasicPitch,samples);
   const values=await original.data();expect(original.shape[0]).toBe(Math.ceil((length+PREFIX_SAMPLES)/WINDOW_HOP));
   for(let i=0;i<original.shape[0];i++)expect(audioWindow(samples,i)).toEqual(values.slice(i*WINDOW_SAMPLES,(i+1)*WINDOW_SAMPLES));
  }finally{tf.engine().endScope()}
 });
});
