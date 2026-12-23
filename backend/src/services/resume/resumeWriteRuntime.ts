import { getCustomAuthDatabase } from '../auth/authRuntime.js';
import { storageService } from '../storage/storage.service.js';
import { ResumeWriteService } from './resumeWrite.service.js';
export const getResumeWriteService=()=>new ResumeWriteService(getCustomAuthDatabase(),storageService);
