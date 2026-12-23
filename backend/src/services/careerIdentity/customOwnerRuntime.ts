import { getCustomAuthDatabase } from '../auth/authRuntime.js';
import { CustomCareerIdentityOwnerService } from './customOwner.service.js';
import { assetUrl,sourceUrl,requireSourceUrl } from './assetReferences.js';
import { assignRandomAvatar,assignRandomTheme,fetchClientGender } from './clientOnboarding.service.js';
export function getCustomCareerIdentityOwnerService(){return new CustomCareerIdentityOwnerService(getCustomAuthDatabase(),{
    assetUrl,sourceUrl,requireSourceUrl,theme:assignRandomTheme,
    async avatar(emails){
        for(const email of emails){const {gender}=await fetchClientGender(email);if(gender)return {gender,profileImageUrl:assignRandomAvatar(gender)};}
        return null;
    },
});}
