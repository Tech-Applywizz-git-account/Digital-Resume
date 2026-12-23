import {createCustomTierRouter} from './customOwner.routes.js';import {getOwnerWorkspaceService} from '../../services/profile/ownerWorkspaceRuntime.js';import {getCustomAuthService,customAuthHttpOptions} from '../../services/auth/authRuntime.js';
export const subscriptionRouter=createCustomTierRouter(getOwnerWorkspaceService,getCustomAuthService,customAuthHttpOptions());
