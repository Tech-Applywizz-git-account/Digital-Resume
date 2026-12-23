import {describe,it,expect} from 'vitest';
import {bindRecordingSelection} from '../../src/services/recordingClient';
describe('recording selection across tabs',()=>{
 it('keeps the initialized resume and rejects a different tab selection before upload',async()=>{
  let selected='resume-a';const binding=bindRecordingSelection(()=>selected,value=>{selected=value;});
  expect(binding.current()).toBe('resume-a');await Promise.resolve();selected='resume-b';
  expect(()=>binding.current()).toThrow(/selection changed/i);expect(selected).toBe('resume-b');
 });
 it('adopts a newly created placeholder job only if selection did not change while creating it',async()=>{
  let selected:string|null='api-resume';const binding=bindRecordingSelection(()=>selected,value=>{selected=value;});
  binding.adopt('real-job-a');expect(binding.current()).toBe('real-job-a');selected='real-job-b';
  expect(()=>binding.adopt('late-job-a')).toThrow(/selection changed/i);expect(selected).toBe('real-job-b');
 });
});
