import {getCustomAuthDatabase} from '../auth/authRuntime.js';
import {storageService} from '../storage/storage.service.js';
import {RecordingWriteService} from './recordingWrite.service.js';
export const getRecordingWriteService=()=>new RecordingWriteService(getCustomAuthDatabase(),storageService);
