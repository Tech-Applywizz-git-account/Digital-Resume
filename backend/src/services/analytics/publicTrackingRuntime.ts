import {getCustomAuthDatabase} from '../auth/authRuntime.js';
import {PublicTrackingService} from './publicTracking.service.js';
import {createTrackingCountryLookup} from './trackingCountry.js';
const country=createTrackingCountryLookup();
export function getPublicTrackingService(){return new PublicTrackingService(getCustomAuthDatabase(),country);}
