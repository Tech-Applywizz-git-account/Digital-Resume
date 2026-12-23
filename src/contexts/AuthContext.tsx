import { createContext, useContext, ReactNode, useState, useEffect, useRef } from 'react';
import { browserAuth } from '../services/appAuth';
import type { BrowserAuthUser } from '../services/browserAuthClient';
interface User {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    name: string;
    roles?: string[];
    tier?: 'digital_resume' | 'career_identity' | null;
}
interface AuthContextType {
    isAuthenticated: boolean;
    initializing: boolean;
    user: User | null;
    login: (email: string, password: string) => Promise<void>;
    logout: () => Promise<void>;
    loading: boolean;
    error: string | null;
}
interface SignupData {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
}
// ✅ Create context
const AuthContext = createContext<AuthContextType | undefined>(undefined);
export function AuthProvider({ children }: {
    children: ReactNode;
}) {
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [user, setUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [initializing, setInitializing] = useState(true);
    const authEpoch = useRef(0);
    const customCacheEmail = useRef<string | null>(null);
    const customCacheUserId = useRef<string | null>(null);
    const adoptCustomUser = (identity: BrowserAuthUser) => {
        customCacheEmail.current = identity.email;
        customCacheUserId.current = identity.id;
        localStorage.removeItem('authToken');
        localStorage.removeItem('userData');
        if (identity.isCrm) {
            localStorage.setItem('is_crm_user', 'true');
            localStorage.setItem('crm_user_email', identity.crmEmail || identity.email);
        }
        else {
            localStorage.removeItem('is_crm_user');
            localStorage.removeItem('crm_user_email');
        }
        setUser({ ...identity, firstName: identity.firstName || identity.email.split('@')[0], lastName: identity.lastName || '', name: identity.name || identity.email.split('@')[0] });
        setIsAuthenticated(true);
    };
    // Track verified OTPs locally (email -> true)
    useEffect(() => {
        {
            let cancelled = false;
            const epoch = ++authEpoch.current;
            // Never accept a previous localStorage marker as a custom-auth session.
            localStorage.removeItem('authToken');
            localStorage.removeItem('userData');
            const unsubscribe = browserAuth.onUnauthorized(() => {
                ++authEpoch.current;
                clearSessionCache();
                sessionStorage.removeItem('admin_email');
                sessionStorage.removeItem('digital_resume_admin_access');
                setUser(null);
                setIsAuthenticated(false);
            });
            void browserAuth.session().then(identity => {
                if (cancelled || epoch !== authEpoch.current)
                    return;
                if (identity)
                    adoptCustomUser(identity);
                else {
                    setUser(null);
                    setIsAuthenticated(false);
                }
            }).catch(() => {
                if (!cancelled)
                    setError('Unable to check your session. Please try again.');
            })
                .finally(() => {
                if (!cancelled)
                    setInitializing(false);
            });
            return () => { cancelled = true; unsubscribe(); };
        }
    }, []);
    const clearError = () => setError(null);
    // ✅ LOGIN
    const login = async (email: string, password: string): Promise<void> => {
        {
            ++authEpoch.current;
            setLoading(true);
            setError(null);
            clearSessionCache();
            setUser(null);
            setIsAuthenticated(false);
            try {
                adoptCustomUser(await browserAuth.login(email, password));
            }
            catch (error: any) {
                setError(error.message || 'Login failed.');
                throw error;
            }
            finally {
                setLoading(false);
                setInitializing(false);
            }
            return;
        }
    };
    const clearSessionCache = () => {
        // 1. Identify current user info for specific cache clearing
        const userDataStr = localStorage.getItem('userData');
        let emailKey = customCacheEmail.current ? customCacheEmail.current.replace(/[^a-zA-Z0-9]/g, '_') : '';
        if (userDataStr) {
            try {
                const pd = JSON.parse(userDataStr);
                if (pd.email)
                    emailKey = pd.email.replace(/[^a-zA-Z0-9]/g, '_');
            }
            catch (e) { }
        }
        // 2. Define global keys to clear
        const globalKeys = [
            'authToken',
            'userData',
            'is_crm_user',
            'crm_user_email',
            'last_careercasts',
            'last_premium_active',
            'last_credits',
            'current_job_request_id',
            'uploadedResumeUrl',
            'resumeFileName',
            'resumeFullText',
            'teleprompterText',
            'teleprompterSpeed',
            'careercast_jobTitle',
            'careercast_jobDescription',
            'recordedVideoUrl',
            'userCountry'
        ];
        globalKeys.forEach(key => localStorage.removeItem(key));
        customCacheEmail.current = null;
        if (customCacheUserId.current) {
            localStorage.removeItem(`pending_resume_create_${customCacheUserId.current}`);
            localStorage.removeItem(`pending_recording_job_${customCacheUserId.current}`);
            localStorage.removeItem(`pending_step2_job_${customCacheUserId.current}`);
        }
        customCacheUserId.current = null;
        // 3. Define user-specific keys to clear if we found an email
        if (emailKey) {
            const userKeys = [
                `last_careercasts_${emailKey}`,
                `last_premium_active_${emailKey}`,
                `last_credits_${emailKey}`
            ];
            userKeys.forEach(key => localStorage.removeItem(key));
        }
    };
    const logout = async () => {
        {
            ++authEpoch.current;
            try {
                await browserAuth.logout();
            }
            catch (error: any) {
                setError(error.message || 'Sign-out failed. Please try again.');
                throw error;
            }
            clearSessionCache();
            sessionStorage.removeItem('admin_email');
            sessionStorage.removeItem('digital_resume_admin_access');
            setUser(null);
            setIsAuthenticated(false);
            return;
        }
    };
    const contextValue: AuthContextType = {
        isAuthenticated,
        initializing,
        user,
        login,
        logout,
        loading,
        error,
    };
    return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
}
export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined)
        throw new Error('useAuth must be used within an AuthProvider');
    return context;
}
export const useAuthContext = useAuth;
