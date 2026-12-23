import {getCustomAuthDatabase} from '../auth/authRuntime.js';
import {CustomCareerIdentityAdminService} from './customAdmin.service.js';
export function getCustomCareerIdentityAdminService(){return new CustomCareerIdentityAdminService(getCustomAuthDatabase());}
