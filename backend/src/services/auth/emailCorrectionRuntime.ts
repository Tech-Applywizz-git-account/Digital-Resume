import {getCustomAuthDatabase,getAuthMailer} from './authRuntime.js';import {EmailCorrectionService} from './emailCorrection.service.js';
let runtime:EmailCorrectionService|undefined;
export function getEmailCorrectionService(){if(!runtime){const mailer=getAuthMailer();runtime=new EmailCorrectionService(getCustomAuthDatabase(),mailer?.sendEmailCorrection);}return runtime;}
