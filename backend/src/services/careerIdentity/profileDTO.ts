export function toCareerIdentityProfileDTO(
        ciData: Record<string, unknown>,
        castId: string,
        userId: string
    ): Record<string, unknown> {
        const clarity = (ciData.clarity as any) ?? {
            projectId: null,
            accountEmail: null,
            accountType: null,
            role: 'member',
            status: 'disabled',
            clientConsent: { accepted: false, acceptedAt: null, revokedAt: null },
            notes: null,
        };

        return {
            id: userId,
            resumeId: castId,
            userId: userId,
            themeId: ciData.themeId ?? null,
            status: ciData.status ?? 'draft',
            workflowStatus: ciData.workflowStatus ?? 'not_submitted',
            content: ciData.content ?? {},
            ...(ciData.submissionId ? { submissionId: ciData.submissionId, walletPassUrl: ciData.walletPassUrl ?? null } : {}),
            createdAt: ciData.createdAt ?? null,
            updatedAt: ciData.updatedAt ?? null,
            clarity,
            clarityProjectId: clarity.status === 'active' ? clarity.projectId : null,
            clarityStatus: clarity.status ?? 'disabled',
            clarityClientConsent: clarity.clientConsent ?? { accepted: false, acceptedAt: null, revokedAt: null },
            clarityAccountEmail: clarity.accountEmail ?? null,
        };
    }

