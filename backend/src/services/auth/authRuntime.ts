import {recordCustomLogin} from './loginActivity.js';
import { createGraphMailer } from '../email/graphMailer.js';
import { environment } from '../../config/environment.js';
import { createAuthDatabase } from '../../config/authDatabase.js';
import { AuthRepository } from '../../repositories/auth.repository.js';
import { CustomAuthService } from './customAuth.service.js';

let runtime: { database: ReturnType<typeof createAuthDatabase>; service: CustomAuthService } | undefined;
export function customAuthHttpOptions() {
    return {exclusive:environment.authProvider==='custom',origins:environment.corsOrigins,secureCookies:environment.nodeEnv==='production'||environment.authCookieSecure};
}

/** Lazy initialization keeps legacy startup working until the custom-auth migration is ready. */
export function getCustomAuthService(): CustomAuthService {
    if (!runtime) {
        const database=createAuthDatabase(environment.databaseUrl,environment.databaseSslMode,
            environment.nodeEnv==='production',environment.databaseCaCert || undefined);
        const mailer=getAuthMailer();
        runtime={database,service:new CustomAuthService(new AuthRepository(database.sql),mailer?.sendPasswordReset ? {sendPasswordReset:mailer.sendPasswordReset} : undefined,token=>recordCustomLogin(database.sql,token))};
    }
    return runtime.service;
}

export async function closeCustomAuthDatabase(): Promise<void> {
    const current=runtime;runtime=undefined;
    await current?.database.close();
}

export function getCustomAuthDatabase(){getCustomAuthService();return runtime!.database.sql;}
export function getAuthMailer(){return createGraphMailer({tenantId:environment.tenantId,clientId:environment.clientId,clientSecret:environment.clientSecret,senderEmail:environment.senderEmail,loginUrl:environment.authLoginUrl,resetUrl:environment.authResetUrl,adminNotificationEmail:environment.adminNotificationEmail,allowInsecureLocal:environment.nodeEnv!=='production'});}
