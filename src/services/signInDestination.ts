import { browserAuth } from './appAuth';
import { adminDestination } from '../features/admin/adminApi';
export async function resolveSignedInDestination(_session?: unknown): Promise<string> {
    {
        const identity = await browserAuth.session();
        if (!identity)
            return '/auth';
        const role = identity.roles.includes('super_admin') ? 'super_admin' : identity.roles.includes('admin') ? 'admin' : null;
        sessionStorage.removeItem('digital_resume_admin_access');
        sessionStorage.removeItem('admin_email');
        if (role) {
            sessionStorage.setItem('digital_resume_admin_access', 'true');
            sessionStorage.setItem('admin_email', identity.email);
            return adminDestination(role);
        }
        return identity.tier === 'career_identity' ? '/career-identity-dashboard' : identity.tier === 'digital_resume' ? '/dashboard' : '/';
    }
}
