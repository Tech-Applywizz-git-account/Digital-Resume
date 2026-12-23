import { getCustomAuthDatabase } from '../auth/authRuntime.js';
import { CustomCareerIdentityProfileService } from './customProfile.service.js';
import { assetUrl,sourceUrl } from './assetReferences.js';
import { assignRandomAvatar,assignRandomTheme,fetchClientGender } from './clientOnboarding.service.js';
export function getCustomCareerIdentityProfileService(){return new CustomCareerIdentityProfileService(getCustomAuthDatabase(),{
 assetUrl,sourceUrl,theme:assignRandomTheme,
 async avatar(emails){for(const email of emails){const {gender}=await fetchClientGender(email);if(gender)return {gender,profileImageUrl:assignRandomAvatar(gender)};}return null;},
});}
