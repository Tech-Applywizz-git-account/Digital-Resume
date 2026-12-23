import { apiUrl, API_BASE_URL } from '../lib/apiBase';
import { createBrowserAuthClient } from './browserAuthClient';
// The migrated application has one authentication authority.
const configuredProvider = import.meta.env.VITE_AUTH_PROVIDER;
if (configuredProvider && configuredProvider !== 'custom')
    throw new Error('This application requires custom authentication.');
export const usesCustomAuth = true;
export const browserAuth = createBrowserAuthClient(apiUrl);
/** Existing backend API calls can use cookies without fabricating a Supabase token. */
export async function authenticatedFetch(input: string, init: RequestInit = {}): Promise<Response> {
    {
        const path = API_BASE_URL && input.startsWith(API_BASE_URL + '/api/v1/') ? input.slice(API_BASE_URL.length) : input;
        return browserAuth.fetch(path, init);
    }
}
