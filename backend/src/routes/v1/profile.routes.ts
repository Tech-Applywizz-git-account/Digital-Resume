import {createCustomProfileRouter} from './customOwner.routes.js';import {getOwnerWorkspaceService} from '../../services/profile/ownerWorkspaceRuntime.js';import {getCustomAuthService,customAuthHttpOptions} from '../../services/auth/authRuntime.js';
export default createCustomProfileRouter(getOwnerWorkspaceService,getCustomAuthService,customAuthHttpOptions());
