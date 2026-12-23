import { authenticatedFetch } from '../../services/appAuth';
import { apiUrl } from '../../lib/apiBase';
export type AdminRole = 'admin' | 'super_admin';
export interface AdminAccount {
    email: string;
    role: AdminRole;
    created_at: string;
}
export async function adminRequest<T>(path: string, init?: RequestInit, token?: string): Promise<T> {
    const accessToken = undefined;
    const headers = new Headers(init?.headers);
    headers.delete('Authorization');
    if (init?.body instanceof FormData)
        headers.delete('Content-Type');
    else if (init?.body && !headers.has('Content-Type'))
        headers.set('Content-Type', 'application/json');
    const response = await authenticatedFetch(apiUrl(`/api/v1/admin${path}`), {
        ...init,
        cache: 'no-store',
        headers,
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body || !('data' in body)) {
        throw new Error(body?.error?.message || body?.message || `Unable to load admin data (${response.status}).`);
    }
    return body.data;
}
export const getAdminRole = async (token?: string) => (await adminRequest<{
    role: AdminRole | null;
}>('/me', undefined, token)).role;
export const adminDestination = (role: AdminRole) => role === 'super_admin' ? '/admin/overview' : '/digital-resume-dashboard';
