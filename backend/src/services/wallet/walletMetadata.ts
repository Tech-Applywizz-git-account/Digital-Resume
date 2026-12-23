import type {WalletCardData} from './wallet.types.js';
const DEFAULT_WALLET_GREETING = "Hi ✋, I'm";

function normalizeWalletTitle(...values: Array<string | null | undefined>): string | null {
    for (const value of values) {
        const trimmed = value?.trim();
        if (!trimmed) continue;
        if (trimmed.toLowerCase() === 'new digital resume') continue;
        return trimmed;
    }
    return DEFAULT_WALLET_GREETING;
}

export function publicCareerIdentityUrl(castId: string): string {
    const base = (process.env.CAREER_IDENTITY_PUBLIC_URL || 'https://applywizz.com').replace(/\/$/, '');
    if (base.includes('/career-identity/')) {
        return base;
    }
    return `${base}/career-identity/${castId}`;
}

function calculateExperienceYears(expList?: any[], fallback?: any): string {
    if (fallback) {
        const str = String(fallback).trim();
        const match = str.match(/\d+/);
        if (match) return `${match[0]}+`;
        return str;
    }
    if (!Array.isArray(expList) || expList.length === 0) return '3+';
    let totalMonths = 0;
    for (const item of expList) {
        if (!item?.startDate) continue;
        const start = new Date(item.startDate);
        const end = item.endDate && item.endDate.toLowerCase() !== 'present' ? new Date(item.endDate) : new Date();
        if (!isNaN(start.getTime()) && !isNaN(end.getTime())) {
            const months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
            if (months > 0) totalMonths += months;
        }
    }
    const years = Math.max(1, Math.round(totalMonths / 12));
    return `${years}`;
}

export function buildWalletCardData(castId:string,record:any,userId:string,userProfile:any,project:any,version:any,assets:{resumeUrl:string|null;videoUrl:string|null;portfolioUrl:string|null},assetPath='/api/v1/career-identity/profile/public'):WalletCardData{
    const ciData=(userProfile?.career_identity_data??{}) as Record<string,any>;
    const content: Record<string, any> = version?.content ?? ciData.content ?? {};
    const publicId = version ? project!.id : castId;
    const hero: Record<string, any> = content.hero || {};
    const contact: Record<string, any> = content.contact || {};

    if (version) {
        const apiBase = process.env.BACKEND_PUBLIC_URL || process.env.API_BASE_URL || process.env.RENDER_EXTERNAL_URL;
        const publicPage = publicCareerIdentityUrl(publicId);
        const assetBase = apiBase ? `${apiBase.replace(/\/$/, '')}${assetPath}/${publicId}/assets` : null;
        assets.resumeUrl = assetBase ? `${assetBase}/resume` : publicPage;
        assets.videoUrl = assetBase ? `${assetBase}/video` : `${publicPage}?autoPlayVideo=true`;
    }

    const skillsCount = Array.isArray(content.skills) && content.skills.length > 0 ? content.skills.length : 12;
    const projectsCount = Array.isArray(content.projects) && content.projects.length > 0 ? content.projects.length : 8;
    const experienceYears = calculateExperienceYears(content.experience, hero.experienceYears);
    const bookingUrl = `${publicCareerIdentityUrl(publicId)}?action=schedule`;
    const openToWork = hero.openToWork !== undefined ? !!hero.openToWork : true;
    const openToWorkText = hero.openToWorkText || hero.tagline || hero.headline || 'Looking for full-time and contract opportunities in AI/ML, Data Analytics and related roles.';

    return {
        fullName: hero.fullName || userProfile?.full_name || userProfile?.first_name || null,
        jobTitle: normalizeWalletTitle(hero.headline, record.job_title),
        headline: hero.headline || null,
        location: contact.location || null,
        email: contact.email || userProfile?.email || null,
        phone: contact.phone || null,
        linkedin: contact.linkedin || null,
        profileImageUrl: hero.profileImageUrl || null,
        careerIdentityUrl: publicCareerIdentityUrl(publicId),
        castId: publicId,
        company: record.company_name || null,
        verified: hero.verified !== undefined ? !!hero.verified : true,
        openToWork,
        openToRelocate: !!hero.openToRelocate,
        remote: !!hero.remote,
        immediateJoiner: !!hero.immediateJoiner,
        experienceYears,
        skillsCount,
        projectsCount,
        resumeUrl: assets.resumeUrl,
        videoUrl: assets.videoUrl,
        portfolioUrl: contact.website || assets.portfolioUrl,
        bookingUrl,
        openToWorkText: openToWork ? openToWorkText : null,
    };
}

export function walletAvailability(wallet:any){
    const appleReady = !!(
        process.env.APPLE_PASS_TYPE_IDENTIFIER &&
        process.env.APPLE_TEAM_IDENTIFIER &&
        process.env.APPLE_PASS_SIGNER_CERT_BASE64 &&
        process.env.APPLE_PASS_SIGNER_KEY_BASE64 &&
        process.env.APPLE_WWDR_CERT_BASE64
    );
    const googleReady = !!(
        process.env.GOOGLE_WALLET_ISSUER_ID &&
        (process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_KEY)
    );

    return {
        apple: appleReady,
        google: googleReady,
        visualCard: true,
        walletPassUrl: (wallet.walletPassUrl as string) || null,
        walletCardUrl: (wallet.walletCardUrl as string) || null,
    };
}
