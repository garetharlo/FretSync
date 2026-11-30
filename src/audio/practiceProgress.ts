import {updateSong} from '../storage/database';
import type {LoopPass} from './songTransport';

export async function saveCompletedPass(event:LoopPass){
 if(event.hash&&event.clean){
  await updateSong(event.hash,{speedReached:event.completedSpeed});
 }
}
