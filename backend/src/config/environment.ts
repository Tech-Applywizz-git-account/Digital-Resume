/**
 * Environment Configuration
 *
 * Centralized typed access to environment variables.
 * Never reference process.env directly anywhere else.
 */
import 'dotenv/config';
import { isIP } from 'node:net';
export interface Environment {
    nodeEnv: string;
    authProvider:'custom';
    storageProvider:'s3';
    s3Region:string;
    s3AccessKeyId:string;
    s3SecretAccessKey:string;
    s3SessionToken:string;
    s3Bucket:string;
    s3Endpoint:string;
    s3ForcePathStyle:boolean;
    s3AssetBaseUrl:string;
    s3AssetSourceBaseUrl:string;
    s3BucketMapping:string;
    storageAllowedSourceOrigins:string;
    port: number;
    logLevel: string;


    // CORS — comma-separated origins, e.g. https://app.vercel.app,http://localhost:5173
    corsOrigins: string[];

    // Rate Limiting
    rateLimitWindowMs: number;
    rateLimitMax: number;

    azureEndpoint:string;
    azureApiKey:string;
    azureApiVersion:string;
    azureDeployment:string;
    azureMaxTokens:number;
    azureModel:string;
    aiProvider:'anthropic'|'azure';
    anthropicMaxTokens:number;

    // Microsoft Graph (Email)
    tenantId: string;
    clientId: string;
    clientSecret: string;
    senderEmail: string;
    authLoginUrl: string;
    authResetUrl: string;
    adminNotificationEmail:string;

    // Resume Parser Service
    resumeParserApiUrl: string;

    // CRM Tool Service
    crmBaseUrl: string;
    databaseUrl: string;
    databaseSslMode: string;
    databaseCaCert: string;
    authCookieSecure: boolean;
    trustedProxyCidrs: string[];
}

function requireEnv(key: string): string {
    const value = process.env[key];
    if (!value) {
        throw new Error(`Missing required environment variable: ${key}`);
    }
    return value;
}

function optionalEnv(key: string, defaultValue: string): string {
    return process.env[key] || defaultValue;
}

function optionalEnvInt(key: string, defaultValue: number): number {
    const raw = process.env[key];
    if (raw === undefined || raw === '') return defaultValue;
    const parsed = parseInt(raw, 10);
    return isNaN(parsed) ? defaultValue : parsed;
}

function trustedProxies(raw:string):string[] {
    const ranges=raw.split(',').map(value=>value.trim()).filter(Boolean);
    for (const range of ranges) {
        const parts=range.split('/'); const family=isIP(parts[0]);
        const prefix=parts[1]===undefined ? (family===4 ? 32 : 128) : Number(parts[1]);
        if (!family || parts.length>2 || !Number.isInteger(prefix) || prefix<=0 || prefix>(family===4?32:128)) {
            throw new Error('TRUSTED_PROXY_CIDRS must contain explicit proxy IP addresses or restricted CIDR ranges.');
        }
    }
    return ranges;
}

const selectedAuth=optionalEnv('AUTH_PROVIDER','custom');
if(selectedAuth!=='custom')throw new Error('This application requires AUTH_PROVIDER=custom');
const selectedStorage=optionalEnv('STORAGE_PROVIDER','s3');
if(selectedStorage!=='s3')throw new Error('This application requires STORAGE_PROVIDER=s3');

const selectedAI=optionalEnv('AI_PROVIDER','anthropic');
if(!['anthropic','azure'].includes(selectedAI))throw new Error('AI_PROVIDER must be anthropic or azure');

export const environment: Environment = {
    aiProvider:selectedAI as 'anthropic'|'azure',
    anthropicMaxTokens:optionalEnvInt('ANTHROPIC_MAX_TOKENS',800),
    nodeEnv: optionalEnv('NODE_ENV', 'development'),
    authProvider:selectedAuth,
    storageProvider:selectedStorage,
    s3Region:optionalEnv('S3_REGION',optionalEnv('AWS_REGION','')),
    s3AccessKeyId:optionalEnv('S3_ACCESS_KEY_ID',''),
    s3SecretAccessKey:optionalEnv('S3_SECRET_ACCESS_KEY',''),
    s3SessionToken:optionalEnv('S3_SESSION_TOKEN',''),
    s3Bucket:optionalEnv('S3_BUCKET',''),
    s3Endpoint:optionalEnv('S3_ENDPOINT',''),
    s3ForcePathStyle:optionalEnv('S3_FORCE_PATH_STYLE','false')==='true',
    s3AssetBaseUrl:optionalEnv('S3_ASSET_BASE_URL',''),
    s3AssetSourceBaseUrl:optionalEnv('S3_ASSET_SOURCE_BASE_URL',''),
    s3BucketMapping:optionalEnv('S3_BUCKET_MAPPING',''),
    storageAllowedSourceOrigins:optionalEnv('STORAGE_ALLOWED_SOURCE_ORIGINS','https://applywizz-prod.s3.us-east-2.amazonaws.com,https://applywizz-prod-v2.s3.us-east-2.amazonaws.com'),
    port: optionalEnvInt('PORT', 4000),
    logLevel: optionalEnv('LOG_LEVEL', 'info'),


    corsOrigins: optionalEnv(
        'CORS_ORIGIN',
        'http://localhost:5173,http://localhost:3000',
    )
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),

    rateLimitWindowMs: optionalEnvInt('RATE_LIMIT_WINDOW_MS', 60000),
    rateLimitMax: optionalEnvInt('RATE_LIMIT_MAX', 100),

    azureEndpoint:optionalEnv('AZURE_OPENAI_ENDPOINT',''),
    azureApiKey:optionalEnv('AZURE_OPENAI_API_KEY',''),
    azureApiVersion:optionalEnv('AZURE_OPENAI_API_VERSION',''),
    azureDeployment:optionalEnv('AZURE_OPENAI_DEPLOYMENT',''),
    azureMaxTokens:optionalEnvInt('AZURE_MAX_TOKENS',800),
    azureModel:optionalEnv('AZURE_OPENAI_MODEL',''),

    tenantId: optionalEnv('TENANT_ID', ''),
    clientId: optionalEnv('CLIENT_ID', ''),
    clientSecret: optionalEnv('CLIENT_SECRET', ''),
    senderEmail: optionalEnv('SENDER_EMAIL', ''),
    authLoginUrl: optionalEnv('AUTH_LOGIN_URL','https://digital-resume-bice.vercel.app/auth'),
    authResetUrl: optionalEnv('AUTH_RESET_URL',''),
    adminNotificationEmail:optionalEnv('ADMIN_NOTIFICATION_EMAIL','support@applywizz.com'),

    resumeParserApiUrl: optionalEnv('RESUME_PARSER_API_URL', 'https://resumeparser.applywizard.ai/api/parse'),
    crmBaseUrl: optionalEnv('CRM_BASE_URL', optionalEnv('crm_base_url', 'https://applywizz-crm-tool.vercel.app')),
    databaseUrl: optionalEnv('DATABASE_URL', ''),
    databaseSslMode: optionalEnv('DATABASE_SSL_MODE', 'verify-full'),
    databaseCaCert: optionalEnv('DATABASE_CA_CERT', ''),
    authCookieSecure: optionalEnv('AUTH_COOKIE_SECURE', optionalEnv('NODE_ENV','development')==='production' ? 'true' : 'false')==='true',
    trustedProxyCidrs:trustedProxies(optionalEnv('TRUSTED_PROXY_CIDRS','')),
};
