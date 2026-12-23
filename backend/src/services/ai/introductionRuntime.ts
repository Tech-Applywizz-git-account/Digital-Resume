import {environment} from '../../config/environment.js';
import {getCustomAuthDatabase} from '../auth/authRuntime.js';
import {IntroductionService,createAzureIntroductionProvider} from './introduction.service.js';
import {createAnthropicProvider} from './anthropicProvider.js';
export const getIntroductionService=()=>new IntroductionService(getCustomAuthDatabase(),environment.aiProvider==='azure'?createAzureIntroductionProvider({endpoint:environment.azureEndpoint,apiKey:environment.azureApiKey,apiVersion:environment.azureApiVersion,deployment:environment.azureDeployment,maxTokens:environment.azureMaxTokens,model:environment.azureModel}):createAnthropicProvider({maxTokens:environment.anthropicMaxTokens}));
