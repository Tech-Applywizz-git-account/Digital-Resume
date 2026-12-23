import {reservePendingTab,navigatePendingTab} from '../utils/pendingTab';
import { apiUrl } from '../lib/apiBase';
import { createAsyncTargetGuard } from '../services/asyncTargetGuard';
import { getPublicResume, saveOwnerPortfolio } from '../services/publicResume';
import React, { useEffect, useState } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import { Button } from "../components/ui/button";
import { Download, ArrowLeft, LogOut, Link, CheckCircle, Loader2, X, AlertCircle, Link2, Pencil, Sparkles } from "lucide-react";
import { useAuthContext } from "../contexts/AuthContext";
import { PDFDocument, PDFName, PDFNumber, PDFArray, PDFString, rgb } from "pdf-lib";
import { showToast } from "../components/ui/toast";
import ResumeChatPanel from "../components/ResumeChatPanel";
import { trackEvent, trackSessionEnd } from "../utils/tracking";
import { extractTextFromBuffer } from "../utils/textExtraction";
import { useSubscriptionTier } from "../features/subscription/hooks/useSubscriptionTier";
import { isSafeUUID } from "../utils/uuidHelpers";
// --- Play Intro Button Canvas Generator ---
// Layout: inline-flex, h=28px, padding: 6px 8px 5px 8px, align-items: flex-start, gap: 6px
// Icon: 17x17 | Shadow: 2px 2px 4.1px rgba(0,0,0,0.25)
const generatePlayIntroImage = async (text: string, iconSrc: string, width: number): Promise<string | null> => {
    return new Promise(async (resolve) => {
        try {
            if (document.fonts)
                await document.fonts.load('500 10px Poppins');
        }
        catch (_) { }
        const height = 28;
        const dpr = 4;
        const sml = 5, smr = 7, smt = 5, smb = 7; // shadow margins (extra for shadow extent)
        const canvas = document.createElement('canvas');
        canvas.width = (width + sml + smr) * dpr;
        canvas.height = (height + smt + smb) * dpr;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            resolve(null);
            return;
        }
        ctx.scale(dpr, dpr);
        ctx.translate(sml, smt);
        // Shadow: 2px right, 2px down, 4.1px blur
        ctx.shadowColor = 'rgba(0,0,0,0.25)';
        ctx.shadowOffsetX = 2;
        ctx.shadowOffsetY = 2;
        ctx.shadowBlur = 4.1;
        // Background
        ctx.fillStyle = '#0A66C2';
        const r = 6;
        ctx.beginPath();
        ctx.moveTo(r, 0);
        ctx.lineTo(width - r, 0);
        ctx.quadraticCurveTo(width, 0, width, r);
        ctx.lineTo(width, height - r);
        ctx.quadraticCurveTo(width, height, width - r, height);
        ctx.lineTo(r, height);
        ctx.quadraticCurveTo(0, height, 0, height - r);
        ctx.lineTo(0, r);
        ctx.quadraticCurveTo(0, 0, r, 0);
        ctx.closePath();
        ctx.fill();
        // Border
        ctx.shadowColor = 'transparent';
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#CEDFF9';
        ctx.lineWidth = 2;
        ctx.stroke();
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            ctx.font = '500 10px Poppins, sans-serif';
            if ('letterSpacing' in ctx)
                (ctx as any).letterSpacing = '-0.006px';
            const iconW = 17, iconH = 17, gap = 6;
            const tm = ctx.measureText(text);
            const totalW = iconW + gap + tm.width;
            const startX = (width - totalW) / 2; // justify-content: center
            // Vertically center icon and text together within the button
            const centerY = height / 2;
            const iconY = centerY - iconH / 2;
            ctx.drawImage(img, startX, iconY, iconW, iconH);
            ctx.fillStyle = 'white';
            ctx.textBaseline = 'middle';
            ctx.fillText(text, startX + iconW + gap, centerY);
            resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = () => resolve(null);
        img.src = iconSrc;
    });
};
// --- Let's Talk Button Canvas Generator ---
// Layout: flex, w=97px, h=28px, padding: 5px 15px 6px 15px, align-items: flex-end, gap: 6px
// Icon: 15x13 | Shadow: -1px 1px 4px rgba(0,0,0,0.25)
const generateLetsTalkImage = async (text: string, iconSrc: string): Promise<string | null> => {
    return new Promise(async (resolve) => {
        try {
            if (document.fonts)
                await document.fonts.load('500 10px Poppins');
        }
        catch (_) { }
        const width = 97, height = 28;
        const dpr = 4;
        const sml = 7, smr = 5, smt = 5, smb = 7; // shadow left extended for -1px X shadow
        const canvas = document.createElement('canvas');
        canvas.width = (width + sml + smr) * dpr;
        canvas.height = (height + smt + smb) * dpr;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            resolve(null);
            return;
        }
        ctx.scale(dpr, dpr);
        ctx.translate(sml, smt);
        // Shadow: -1px left, 1px down, 4px blur
        ctx.shadowColor = 'rgba(0,0,0,0.25)';
        ctx.shadowOffsetX = -1;
        ctx.shadowOffsetY = 1;
        ctx.shadowBlur = 4;
        // Background
        ctx.fillStyle = '#0A66C2';
        const r = 6;
        ctx.beginPath();
        ctx.moveTo(r, 0);
        ctx.lineTo(width - r, 0);
        ctx.quadraticCurveTo(width, 0, width, r);
        ctx.lineTo(width, height - r);
        ctx.quadraticCurveTo(width, height, width - r, height);
        ctx.lineTo(r, height);
        ctx.quadraticCurveTo(0, height, 0, height - r);
        ctx.lineTo(0, r);
        ctx.quadraticCurveTo(0, 0, r, 0);
        ctx.closePath();
        ctx.fill();
        // Border
        ctx.shadowColor = 'transparent';
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#CEDFF9';
        ctx.lineWidth = 2;
        ctx.stroke();
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            ctx.font = '500 10px Poppins, sans-serif';
            if ('letterSpacing' in ctx)
                (ctx as any).letterSpacing = '-0.006px';
            const iconW = 15, iconH = 13, gap = 6;
            const tm = ctx.measureText(text);
            const totalW = iconW + gap + tm.width;
            const startX = (width - totalW) / 2; // justify-content: center
            // Vertically center icon and text together within the button
            const centerY = height / 2;
            const iconY = centerY - iconH / 2;
            ctx.drawImage(img, startX, iconY, iconW, iconH);
            ctx.fillStyle = 'white';
            ctx.textBaseline = 'middle';
            ctx.fillText(text, startX + iconW + gap, centerY);
            resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = () => resolve(null);
        img.src = iconSrc;
    });
};
const getProxiedUrl = (url: string | null) => {
    if (!url)
        return "";
    // If it's already a relative path (our proxy), return as is
    if (url.startsWith('/proxy-') || url.startsWith('/api/proxy-pdf'))
        return url;
    // Use our dynamic proxy for any S3, Vercel Blob, or Supabase URLs to bypass CORS
    if (url.includes('amazonaws.com') || url.includes('vercel-storage.com') || url.includes('supabase.co')) {
        return `${apiUrl('/api/v1/public/pdf')}?url=${encodeURIComponent(url)}`;
    }
    return url;
};
const FinalResult: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { user, logout } = useAuthContext();
    const { castId } = useParams<{
        castId: string;
    }>();
    const searchParams = new URLSearchParams(location.search);
    const idFromQuery = searchParams.get('id') || searchParams.get('resumeId');
    const urlFromQuery = searchParams.get('resumeUrl');
    const emailParam = searchParams.get('email');
    const portfolioTasks = React.useRef(createAsyncTargetGuard());
    portfolioTasks.current.setTarget(JSON.stringify([user?.id, castId || idFromQuery, emailParam]));
    useEffect(() => () => portfolioTasks.current.cancel(), []);
    // Resolves the tier for THIS resume (not the dashboard the visitor came
    // from — tier is a property of the resume/profile). Defaults to
    // "digital_resume" while loading and on any error, so Tier 1 behavior
    // below is guaranteed unchanged for every resume until a resume is
    // explicitly assigned "career_identity" tier.
    const { tier: legacyTier } = useSubscriptionTier(castId || idFromQuery);
    const [publicTier, setPublicTier] = useState<'digital_resume' | 'career_identity' | null>(null);
    const tier = publicTier;
    const [resumeUrl, setResumeUrl] = useState<string | null>(null);
    const [resumeFileName, setResumeFileName] = useState<string>(urlFromQuery ? (decodeURIComponent(urlFromQuery).split('/').pop()?.split('?')[0] || "Resume.pdf") : "Resume.pdf");
    const videoTarget = JSON.stringify([castId || idFromQuery, emailParam]);
    const [resolvedVideo, setResolvedVideo] = useState<{
        target: string;
        url: string | null;
    } | null>(null);
    const videoUrl = resolvedVideo?.target === videoTarget ? resolvedVideo.url : null;
    const [jobTitle, setJobTitle] = useState<string>("");
    const [loading, setLoading] = useState(!urlFromQuery && !!(castId || idFromQuery));
    const nameParamFromUrl = searchParams.get('candidateName') || searchParams.get('name');
    const [candidateName, setCandidateName] = useState<string>(nameParamFromUrl || "Candidate");
    const [portfolioUrl, setPortfolioUrl] = useState("");
    const [isEditingPortfolio, setIsEditingPortfolio] = useState(false);
    const [tempPortfolioUrl, setTempPortfolioUrl] = useState("");
    const [resumeOwnerEmail, setResumeOwnerEmail] = useState<string | null>(emailParam ? decodeURIComponent(emailParam) : null);
    const [resumeOwnerAppEmail, setResumeOwnerAppEmail] = useState<string | null>(null);
    const [resumeOwnerUserId, setResumeOwnerUserId] = useState<string | null>(null);
    const [hasManuallyUpdatedPortfolio, setHasManuallyUpdatedPortfolio] = useState(false);
    const isFromPdf = searchParams.get('from') === 'pdf' || searchParams.get('source') === 'pdf';
    const initialId = castId || idFromQuery;
    const [isSyncingWithVercel, setIsSyncingWithVercel] = useState(initialId === 'profile' || !!emailParam);
    // Determine external visitor status immediately if possible
    const [isExternalVisitor, setIsExternalVisitor] = useState(!!(!user && initialId));
    // Panel State
    const initialMode = searchParams.get('mode') as 'chat' | 'video' | 'resume' | null;
    const [isPanelOpen, setIsPanelOpen] = useState(isFromPdf && !!initialMode);
    const [panelMode, setPanelMode] = useState<'chat' | 'video' | 'resume'>(initialMode || 'chat');
    const [showDownloadPrompt, setShowDownloadPrompt] = useState(false); // shown only after download completes
    const [copied, setCopied] = useState(false);
    const pendingAutoDownload = React.useRef(new URLSearchParams(location.search).get('autoDownload') === 'true');
    // ✅ Tracking Implementation
    useEffect(() => {
        const currentCastId = castId || searchParams.get('id');
        if (currentCastId) {
            // 1. Initial Page Load Event
            trackEvent('page_load', currentCastId);
            // 2. Detect if visitor arrived by clicking "Play Intro" button inside the PDF
            //    URL shape: /final-result/XXX?from=pdf&mode=video&source=pdf
            const fromPdfSource = searchParams.get('source') === 'pdf';
            const modeIsVideo = searchParams.get('mode') === 'video';
            if (fromPdfSource && modeIsVideo) {
                trackEvent('play_intro', currentCastId);
            }
            // 3. Session Duration Tracking
            const handleUnload = () => {
                trackSessionEnd(currentCastId);
            };
            window.addEventListener('beforeunload', handleUnload);
            return () => {
                window.removeEventListener('beforeunload', handleUnload);
            };
        }
    }, [castId, location.search]);
    // ✅ Handle URL query parameters for mode
    useEffect(() => {
        // Set window name to help with targeting from external sources
        window.name = "careercast_main";
        const params = new URLSearchParams(location.search);
        const mode = params.get('mode');
        const fromPdf = params.get('from') === 'pdf' || params.get('source') === 'pdf';
        // Update panel state if URL changes after mount
        if (fromPdf && (mode === 'video' || mode === 'chat' || mode === 'resume')) {
            // PREVENT auto-opening chat if no portfolio exists
            if (mode === 'chat' && !portfolioUrl) {
                console.log("🚫 Blocking chat auto-open: No portfolio available.");
                return;
            }
            if (!isPanelOpen || panelMode !== mode) {
                setPanelMode(mode as 'chat' | 'video' | 'resume');
                setIsPanelOpen(true);
            }
        }
        else if (!mode && isPanelOpen) {
            // ✅ If mode is removed from URL, ensure panel closes
            setIsPanelOpen(false);
        }
    }, [location.search, isPanelOpen, panelMode, portfolioUrl]); // Added dependencies back for correctness
    useEffect(() => {
        const controller = new AbortController();
        let cancelled = false;
        const id = castId || idFromQuery || localStorage.getItem('current_job_request_id');
        const email = emailParam || (!id || id === 'profile' || id === 'api-resume' ? user?.email : null);
        setLoading(true);
        setIsSyncingWithVercel(false);
        setResumeUrl(null);
        setResolvedVideo({ target: videoTarget, url: null });
        setPortfolioUrl('');
        setTempPortfolioUrl('');
        setCandidateName('Candidate');
        setResumeOwnerUserId(null);
        setPublicTier(null);
        void getPublicResume(id, email, controller.signal).then(data => {
            if (cancelled)
                return;
            setResumeUrl(data.resumeUrl);
            setResumeFileName(data.fileName);
            setJobTitle(data.jobTitle || 'Resume');
            setCandidateName(data.candidateName || 'Candidate');
            setResumeOwnerEmail(data.email);
            setResumeOwnerAppEmail(data.appEmail);
            setResumeOwnerUserId(data.userId);
            setResolvedVideo({ target: videoTarget, url: data.videoUrl });
            setPortfolioUrl(data.portfolioUrl || '');
            setTempPortfolioUrl(data.portfolioUrl || '');
            setPublicTier(data.tier);
            setIsExternalVisitor(!user || user.id !== data.userId);
        }).catch(error => {
            if (!cancelled && error.name !== 'AbortError')
                showToast(error.message || 'Resume unavailable.', 'error');
        }).finally(() => {
            if (!cancelled)
                setLoading(false);
        });
        return () => { cancelled = true; controller.abort(); };
    }, [user?.id, videoTarget]);
    // ✅ Load data from localStorage or Supabase
    useEffect(() => {
        return;
    }, [user, videoTarget]);
    // ✅ Auto-Download Logic — Fires when data is ready and name is resolved (or timeout)
    useEffect(() => {
        if (!pendingAutoDownload.current || !resumeUrl || loading || isSyncingWithVercel)
            return;
        const tryDownload = () => {
            if (!pendingAutoDownload.current)
                return;
            pendingAutoDownload.current = false;
            console.log("📥 Auto-downloading for:", candidateName);
            handleDownloadEnhanced();
            const newParams = new URLSearchParams(location.search);
            newParams.delete('autoDownload');
            navigate(`${location.pathname}?${newParams.toString()}`, { replace: true });
        };
        // If name is already resolved, download immediately
        if (candidateName && candidateName !== "Candidate") {
            tryDownload();
            return;
        }
        // Otherwise, wait up to 4s for name resolution
        const timeout = setTimeout(() => {
            if (pendingAutoDownload.current) {
                console.log("📥 Auto-download timeout: falling back to current name:", candidateName);
                tryDownload();
            }
        }, 4000);
        return () => clearTimeout(timeout);
    }, [resumeUrl, loading, isSyncingWithVercel, candidateName]);
    // ✅ Extract Candidate Name from Resume Text if still missing
    useEffect(() => {
        const extractNameFromResume = async () => {
            // Only run if we have a resume and don't have a resolved name yet
            if (resumeUrl && candidateName === "Candidate") {
                try {
                    console.log("🔍 Attempting to extract name from resume text...");
                    const res = await fetch(resumeUrl);
                    const buffer = await res.arrayBuffer();
                    const text = await extractTextFromBuffer(buffer, resumeFileName);
                    if (text) {
                        // Heuristic for name: first 30 characters often contain the name
                        // We split by space and take the first few chunks, filtering out non-alpha characters
                        const words = text.split(/\s+/).filter(w => w.length > 1);
                        // Common resume headers to skip
                        const stopWords = ['resume', 'profile', 'summary', 'contact', 'curriculum', 'vitae', 'cv'];
                        let startIndex = 0;
                        while (startIndex < words.length && stopWords.includes(words[startIndex].toLowerCase())) {
                            startIndex++;
                        }
                        // Take the next 2-4 words as the name
                        const nameWords = words.slice(startIndex, startIndex + 4);
                        const extractedName = nameWords.join(" ").trim();
                        if (extractedName.length > 3 && extractedName.length < 50) {
                            console.log("✨ Best guess name from resume:", extractedName);
                            // Sanitize name: remove non-alphanumeric (keep spaces)
                            const sanitized = extractedName.replace(/[^a-zA-Z\s]/g, '').trim();
                            if (sanitized.length > 3) {
                                setCandidateName(sanitized);
                            }
                        }
                    }
                }
                catch (err) {
                    console.error("Error extracting name from resume:", err);
                }
            }
        };
        extractNameFromResume();
    }, [resumeUrl, candidateName, resumeFileName]);
    // ✅ Sync with Vercel User Details API for resume; Supabase is authoritative for portfolio
    useEffect(() => {
        return;
    }, [resumeOwnerEmail, resumeOwnerAppEmail, user, resumeOwnerUserId, castId, idFromQuery]);
    const handleSavePortfolio = async () => {
        {
            const id = castId || idFromQuery || localStorage.getItem('current_job_request_id');
            if (!id || !isSafeUUID(id) || !user?.id || user.id !== resumeOwnerUserId) {
                showToast('Only the resume owner can update this portfolio.', 'error');
                return;
            }
            const stamp = portfolioTasks.current.capture();
            try {
                const saved = await saveOwnerPortfolio(id, tempPortfolioUrl.trim());
                if (!portfolioTasks.current.isCurrent(stamp))
                    return;
                setPortfolioUrl(saved.url);
                setTempPortfolioUrl(saved.url);
                setHasManuallyUpdatedPortfolio(true);
                setIsEditingPortfolio(false);
                showToast('Portfolio updated successfully for this resume', 'success');
            }
            catch (error: any) {
                if (portfolioTasks.current.isCurrent(stamp))
                    showToast(error.message || 'Unable to save portfolio.', 'error');
            }
            return;
        }
    };
    const closePanel = () => {
        // When closing, remove the mode from URL. The useEffect will handle setting isPanelOpen to false.
        // This avoids race conditions where the panel re-opens before the URL updates.
        const params = new URLSearchParams(location.search);
        params.delete('mode');
        navigate(`${location.pathname}?${params.toString()}`, { replace: true });
    };
    const handleLogout = async () => {
        await logout();
        navigate("/");
    };
    const enhancePDF = async (resumeUrlStr: string, currentRequestId: string) => {
        try {
            const emailsToTry = [resumeOwnerEmail, resumeOwnerAppEmail].filter(Boolean) as string[];
            const emailParam = emailsToTry[0] ? `&email=${encodeURIComponent(emailsToTry[0])}` : '';
            const resumeUrlParam = resumeUrlStr ? `&resumeUrl=${encodeURIComponent(resumeUrlStr)}` : '';
            // Chat button → this app's own /chat page (portfolio iframe + chat panel side-by-side)
            const hasPortfolio = !!portfolioUrl;
            const chatUrl = hasPortfolio
                ? `${window.location.origin}/chat?resumeId=${currentRequestId}${emailParam}${resumeUrlParam}&portfolio=${encodeURIComponent(portfolioUrl)}&mode=chat`
                : `${window.location.origin}/chat?resumeId=${currentRequestId}${emailParam}${resumeUrlParam}&source=pdf&mode=chat`;
            // Play Intro button → Career Identity page if career_identity, else final-result page
            const isCareerIdentity = tier === 'career_identity';
            const portfolioParam = hasPortfolio ? `&portfolio=${encodeURIComponent(portfolioUrl)}` : '';
            const playIntroUrl = isCareerIdentity
                ? `${window.location.origin}/career-identity/${currentRequestId}?source=pdf&autoPlayVideo=true${emailParam}${resumeUrlParam}`
                : `${window.location.origin}/final-result/${currentRequestId}?from=pdf&mode=video&source=pdf${emailParam}${resumeUrlParam}${portfolioParam}`;
            const hasVideo = !!videoUrl;
            // Use our robust proxy path to avoid CORS issues when fetching the actual PDF bytes
            const proxiedUrl = getProxiedUrl(resumeUrlStr);
            let response = await fetch(proxiedUrl);
            if (!response.ok)
                response = await fetch(proxiedUrl, { credentials: 'include' });
            if (!response.ok)
                throw new Error("Failed to fetch PDF");
            const arrayBuffer = await response.arrayBuffer();
            const pdfDoc = await PDFDocument.load(arrayBuffer);
            const pages = pdfDoc.getPages();
            const firstPage = pages[0];
            const { width, height } = firstPage.getSize();
            const context = pdfDoc.context;
            // --- Precise Legacy Button Cleanup ---
            // If this resume was already enhanced, we need to find the specific buttons to erase.
            let annots = firstPage.node.lookup(PDFName.of("Annots"));
            const rectsToClear: {
                x: number;
                y: number;
                w: number;
                h: number;
            }[] = [];
            if (annots instanceof PDFArray) {
                const remainingAnnots = context.obj([]);
                for (let i = 0; i < annots.size(); i++) {
                    const annot = annots.lookup(i);
                    const rect = (annot as any).lookup?.(PDFName.of("Rect"));
                    const action = (annot as any).lookup?.(PDFName.of("A"));
                    const uri = action?.lookup?.(PDFName.of("URI"));
                    let shouldRemove = false;
                    if (rect instanceof PDFArray && rect.size() === 4) {
                        const rx1 = (rect.lookup(0) as PDFNumber).value();
                        const ry1 = (rect.lookup(1) as PDFNumber).value();
                        const rx2 = (rect.lookup(2) as PDFNumber).value();
                        const ry2 = (rect.lookup(3) as PDFNumber).value();
                        // 1. Check if the link is physically in the top-right "button zone"
                        const isInZone = rx1 > (width * 0.4) && ry1 > (height - 150);
                        // 2. Precise Dimension Matching: Our buttons are strictly 28px high.
                        // Resume text links are typically 10-14px.
                        const h = ry2 - ry1;
                        const w = rx2 - rx1;
                        const isButtonSized = h > 24 && h < 32 && w > 80 && w < 120;
                        // 3. Fingerprint URI Check: Match our exact internal link schema
                        const uriStr = uri instanceof PDFString ? uri.asString().toLowerCase() : "";
                        const isOurExactLink = (uriStr.includes("final-result") && uriStr.includes("mode=video") && uriStr.includes("source=pdf")) ||
                            (uriStr.includes("/chat") && uriStr.includes("mode=chat") && (uriStr.includes("resumeid=") || uriStr.includes("castid=")));
                        // Only remove if it's in the zone AND matches our physical size AND matches our URL fingerprint
                        if (isInZone && isButtonSized && isOurExactLink) {
                            shouldRemove = true;
                            // Erase with zero padding to protect neighboring text
                            rectsToClear.push({
                                x: rx1,
                                y: ry1,
                                w: (rx2 - rx1),
                                h: (ry2 - ry1)
                            });
                        }
                    }
                    if (!shouldRemove) {
                        remainingAnnots.push(annot!);
                    }
                }
                if (rectsToClear.length > 0) {
                    console.log(`🧹 Clearing ${rectsToClear.length} legacy buttons precisely.`);
                    rectsToClear.forEach(r => {
                        firstPage.drawRectangle({
                            x: r.x,
                            y: r.y,
                            width: r.w,
                            height: r.h,
                            color: rgb(1, 1, 1),
                        });
                    });
                    firstPage.node.set(PDFName.of("Annots"), remainingAnnots);
                }
            }
            const btnW_play = 105;
            const btnW_chat = 100;
            const btnH = 28;
            const gap = 10;
            const margin = 20;
            const topMargin = 5;
            // Always render both buttons when their respective conditions are met
            // Chat button always draws regardless of portfolio
            const totalW = (hasVideo ? (btnW_play + gap) : 0) + btnW_chat;
            let currentX = width - totalW - margin;
            const btnY = height - btnH - topMargin;
            // Draw Chat Button (Let's talk) — w=97px, h=28px, align-items: flex-end, icon 15x13
            // Always render regardless of portfolio — the chat URL already handles both cases
            {
                const chatButtonDataUrl = await generateLetsTalkImage("Let's Talk", "/Vector.svg");
                if (chatButtonDataUrl) {
                    const chatBytes = await fetch(chatButtonDataUrl).then(r => r.arrayBuffer());
                    const chatImg = await pdfDoc.embedPng(chatBytes);
                    // Canvas includes shadow margins: sml=7, smr=5, smt=5, smb=7
                    const drawW = 97 + 7 + 5;
                    const drawH = 28 + 5 + 7;
                    const drawX = currentX - 7; // offset left for sml
                    const drawY = btnY - 5; // offset up for smt
                    firstPage.drawImage(chatImg, { x: drawX, y: drawY, width: drawW, height: drawH });
                    const chatLink = context.obj({
                        Type: PDFName.of("Annot"), Subtype: PDFName.of("Link"),
                        Rect: context.obj([PDFNumber.of(currentX), PDFNumber.of(btnY), PDFNumber.of(currentX + btnW_chat), PDFNumber.of(btnY + btnH)]),
                        Border: context.obj([PDFNumber.of(0), PDFNumber.of(0), PDFNumber.of(0)]),
                        A: context.obj({ S: PDFName.of("URI"), URI: PDFString.of(chatUrl) })
                    });
                    const existingAnnots = firstPage.node.lookup(PDFName.of("Annots"));
                    if (existingAnnots instanceof PDFArray) {
                        existingAnnots.push(chatLink);
                    }
                    else {
                        firstPage.node.set(PDFName.of("Annots"), context.obj([chatLink]));
                    }
                    currentX += btnW_chat + gap;
                }
            }
            // Draw Play Intro Button — align-items: flex-start, icon 17x17
            if (hasVideo) {
                const playButtonDataUrl = await generatePlayIntroImage("Play Intro", "/Frame 215.svg", btnW_play);
                if (playButtonDataUrl) {
                    const playBytes = await fetch(playButtonDataUrl).then(r => r.arrayBuffer());
                    const playImg = await pdfDoc.embedPng(playBytes);
                    // Canvas includes shadow margins: sml=5, smr=7, smt=5, smb=7
                    const drawW = btnW_play + 5 + 7;
                    const drawH = 28 + 5 + 7;
                    const drawX = currentX - 5; // offset for sml
                    const drawY = btnY - 5; // offset for smt
                    firstPage.drawImage(playImg, { x: drawX, y: drawY, width: drawW, height: drawH });
                    const playLink = context.obj({
                        Type: PDFName.of("Annot"), Subtype: PDFName.of("Link"),
                        Rect: context.obj([PDFNumber.of(currentX), PDFNumber.of(btnY), PDFNumber.of(currentX + btnW_play), PDFNumber.of(btnY + btnH)]),
                        Border: context.obj([PDFNumber.of(0), PDFNumber.of(0), PDFNumber.of(0)]),
                        A: context.obj({ S: PDFName.of("URI"), URI: PDFString.of(playIntroUrl) })
                    });
                    const existingAnnots = firstPage.node.lookup(PDFName.of("Annots"));
                    if (existingAnnots instanceof PDFArray) {
                        existingAnnots.push(playLink);
                    }
                    else {
                        firstPage.node.set(PDFName.of("Annots"), context.obj([playLink]));
                    }
                }
            }
            const modifiedPdfBytes = await pdfDoc.save();
            return URL.createObjectURL(new Blob([new Uint8Array(modifiedPdfBytes)], { type: "application/pdf" }));
        }
        catch (error) {
            console.error("Error enhancing PDF:", error);
            throw error;
        }
    };
    const handleDownloadEnhanced = async () => {
        if(!resumeUrl)return;
        const fallbackTab=reservePendingTab();
        let usedFallback=false;
        try {
            if (!resumeUrl)
                return;
            const currentCastId = castId || localStorage.getItem("current_job_request_id") || "profile";
            // Build the download filename using the candidate's name from the resume
            let resolvedName = candidateName && candidateName !== "Candidate"
                ? candidateName
                : (resumeFileName && resumeFileName !== "Resume.pdf"
                    ? resumeFileName.split('.')[0].split('?')[0]
                        .replace(/^user_careercast_\d+(_|$)/i, '')
                        .replace(/_Digitalresume|_resume/gi, '')
                    : "Candidate");
            if (!resolvedName || resolvedName.trim() === "" || resolvedName === "_") {
                resolvedName = resumeFileName && resumeFileName !== "Resume.pdf"
                    ? resumeFileName.split('.')[0].split('?')[0]
                    : "Candidate";
            }
            let safeFileName = resolvedName.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
            if (!safeFileName || safeFileName === "" || safeFileName === "_") {
                safeFileName = "resume";
            }
            const downloadFileName = `${safeFileName}_digitalresume.pdf`;
            const isPdf = resumeUrl.toLowerCase().split('?')[0].endsWith('.pdf') || resumeUrl.includes('.pdf?');
            if (!isPdf) {
                showToast("Enhancement is only available for PDF files. Downloading original.", "warning");
                try {
                    const proxiedUrl = getProxiedUrl(resumeUrl);
                    const response = await fetch(proxiedUrl);
                    const blob = await response.blob();
                    const downloadUrl = window.URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = downloadUrl;
                    a.download = downloadFileName;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    window.URL.revokeObjectURL(downloadUrl);
                }
                catch (err) {
                    usedFallback=navigatePendingTab(fallbackTab,resumeUrl);
                    if(!usedFallback)showToast('Please allow popups and retry the resume download.','warning');
                }
                return;
            }
            // ✅ Tracking PDF Download
            trackEvent('pdf_download', currentCastId);
            try {
                console.log("🛠️ Attempting enhanced PDF generation...");
                const enhancedUrl = await enhancePDF(resumeUrl, currentCastId);
                const response = await fetch(enhancedUrl);
                const blob = await response.blob();
                const downloadUrl = window.URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = downloadUrl;
                a.download = downloadFileName;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                window.URL.revokeObjectURL(downloadUrl);
                setShowDownloadPrompt(true);
            }
            catch (enhanceErr) {
                console.error("❌ Enhancement failed, trying proxied original download:", enhanceErr);
                try {
                    const proxiedUrl = getProxiedUrl(resumeUrl);
                    const response = await fetch(proxiedUrl);
                    const blob = await response.blob();
                    const downloadUrl = window.URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = downloadUrl;
                    a.download = downloadFileName;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    window.URL.revokeObjectURL(downloadUrl);
                    setShowDownloadPrompt(true);
                    showToast("Downloaded original resume (enhancement failed)", "warning");
                }
                catch (finalErr) {
                    console.error("❌ Final fallback failed:", finalErr);
                    usedFallback=navigatePendingTab(fallbackTab,resumeUrl);
                    if(!usedFallback)showToast('Please allow popups and retry the resume download.','warning');
                    if(usedFallback)showToast("Opening original resume in new tab", "warning");
                }
            }
        }
        catch (err) {
            console.error("Download process error:", err);
            showToast("Download failed", "error");
        }finally{if(!usedFallback)fallbackTab?.close();}
    };
    return (<div className="min-h-screen bg-gray-50">


      <header className="fixed top-0 left-0 right-0 bg-white/95 backdrop-blur-md border-b shadow-md z-[100] h-auto min-h-[4.5rem] md:h-20">
        <div className="max-w-7xl mx-auto h-full flex flex-wrap md:flex-nowrap items-center justify-between md:justify-start gap-2 md:gap-3 px-3 sm:px-4 py-2.5 md:py-0 shadow-none">
          {user && !isFromPdf && (<Button variant="outline" onClick={() => {
                const isAdmin = sessionStorage.getItem('digital_resume_admin_access') === 'true';
                if (isAdmin) {
                    // Use browser back — keeps the dashboard mounted with its scroll position intact
                    sessionStorage.setItem('skip_admin_sync', 'true');
                    navigate(-1);
                }
                else {
                    navigate("/dashboard");
                }
            }} className="flex items-center gap-1.5 border-gray-300 text-gray-700 h-9 md:h-10 shrink-0 px-2.5 md:px-3">
              <ArrowLeft className="h-4 w-4"/>
              <span className="text-xs md:text-sm font-medium">Back<span className="hidden sm:inline"> to Dashboard</span></span>
            </Button>)}
          {user && !isFromPdf && (<div className="flex items-center shrink-0">
              {isEditingPortfolio ? (<div className="flex items-center gap-2 bg-white border border-blue-400 rounded-xl p-1 pr-2 shadow-md animate-in fade-in zoom-in duration-200 h-11 w-full sm:w-auto">
                  <input type="text" placeholder="https://yourportfolio.com" value={tempPortfolioUrl} onChange={(e) => setTempPortfolioUrl(e.target.value)} className="h-full px-3 bg-transparent border-none text-sm focus:outline-none flex-1 sm:w-48 xl:w-64" autoFocus onKeyDown={(e) => {
                    if (e.key === 'Enter')
                        handleSavePortfolio();
                    if (e.key === 'Escape')
                        setIsEditingPortfolio(false);
                }}/>
                  <div className="flex items-center gap-1">
                    <button onClick={handleSavePortfolio} className="p-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm" title="Save portfolio URL">
                      <CheckCircle className="h-4 w-4"/>
                    </button>
                    <button onClick={() => { setIsEditingPortfolio(false); setTempPortfolioUrl(portfolioUrl); }} className="p-1.5 bg-gray-100 text-gray-600 rounded-lg hover:bg-gray-200 transition-colors shadow-sm" title="Cancel">
                      <X className="h-4 w-4"/>
                    </button>
                  </div>
                </div>) : (<div className="group relative rounded-xl p-[1px] bg-gradient-to-r from-blue-400 via-indigo-400 to-blue-400 shadow-sm transition-all duration-300 cursor-pointer shrink-0" onClick={() => {
                    if ((!user?.id || user.id !== resumeOwnerUserId))
                        return;
                    setTempPortfolioUrl(portfolioUrl);
                    setIsEditingPortfolio(true);
                }}>
                  <div className="bg-white rounded-[11px] h-9 md:h-11 px-3 md:px-4 flex items-center gap-2 md:gap-3 transition-colors">
                    <div className="flex items-center justify-center w-7 h-7 md:w-8 md:h-8 bg-gray-50 rounded-lg transition-all duration-300">
                      <Link2 className="h-3.5 w-3.5 md:h-4 md:w-4 text-gray-400 transition-all duration-300"/>
                    </div>

                    <div className="flex flex-col justify-center min-w-0">
                      <span className="text-[8px] md:text-[10px] uppercase tracking-wider font-bold text-gray-400 leading-tight">
                        Portfolio
                      </span>
                      {portfolioUrl ? (<div className="text-[11px] md:text-sm font-bold text-gray-800 truncate max-w-[80px] min-[400px]:max-w-[120px] sm:max-w-[180px] xl:max-w-[300px] leading-tight">
                          {portfolioUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                        </div>) : (<span className="text-[11px] md:text-sm font-semibold text-blue-400 leading-tight">
                          + Add portfolio
                        </span>)}
                    </div>

                    <div className="ml-auto p-1 md:p-1.5 text-gray-400 rounded-lg transition-all hover:bg-gray-100">
                      <Pencil className="h-3 w-3 md:h-3.5 md:w-3.5"/>
                    </div>
                  </div>
                </div>)}
            </div>)}

          {/* Primary Action Group: Visible to both owner and visitor */}
          {(user || isExternalVisitor) && (<div className="flex items-center gap-2 md:contents">
              <Button variant="outline" onClick={handleDownloadEnhanced} className="flex items-center gap-1.5 border-blue-500 text-blue-600 h-9 md:h-10 px-2.5 md:px-4 shrink-0 transition-opacity" disabled={!resumeUrl || loading || isSyncingWithVercel}>
                {loading || isSyncingWithVercel ? <Loader2 className="h-4 w-4 animate-spin"/> : <Download className="h-4 w-4"/>}
                <span className="text-xs md:text-sm font-semibold hidden lg:inline">Download Enhanced Resume</span>
                <span className="text-xs md:text-sm font-semibold lg:hidden">Download</span>
              </Button>

              <Button variant="outline" onClick={() => {
                const currentCastId = castId || idFromQuery || localStorage.getItem("current_job_request_id");
                const emailsToTry = [resumeOwnerEmail, resumeOwnerAppEmail].filter(Boolean) as string[];
                const emailParamValue = emailsToTry[0] ? `?email=${encodeURIComponent(emailsToTry[0])}` : '';
                const shareableLink = `${window.location.origin}/final-result/${currentCastId || "profile"}${emailParamValue}`;
                navigator.clipboard.writeText(shareableLink).then(() => {
                    setCopied(true);
                    showToast('Link copied to clipboard! Share the link.', 'success');
                    setTimeout(() => setCopied(false), 2000);
                }).catch(err => {
                    console.error('Copy failed:', err);
                    showToast('Failed to copy link. Please try again.', 'error');
                });
            }} className={`flex items-center gap-1.5 h-9 md:h-10 px-2.5 md:px-4 shrink-0 transition-all duration-300 ${copied
                ? 'border-emerald-500 bg-emerald-50 text-emerald-600 shadow-inner'
                : 'border-green-500 text-green-600 hover:bg-green-50'}`}>
                {copied ? <CheckCircle className="h-4 w-4 animate-in zoom-in"/> : <Link className="h-4 w-4"/>}
                <span className="text-xs md:text-sm font-semibold hidden sm:inline">
                  {copied ? 'Copied!' : 'Copy Link'}
                </span>
                <span className="text-xs md:text-sm font-semibold sm:hidden">
                  {copied ? 'Copied' : 'Copy'}
                </span>
              </Button>
            </div>)}

          {videoUrl && (<button onClick={() => {
                const currentCastId = castId || idFromQuery || "profile";
                trackEvent('play_intro', currentCastId);
                // Play the intro video in place on this same page
                const params = new URLSearchParams(location.search);
                params.set('mode', 'video');
                navigate(`${location.pathname}?${params.toString()}`, { replace: true });
                setPanelMode('video');
                setIsPanelOpen(true);
            }} className="inline-flex items-center justify-center gap-1.5 md:gap-[8px] h-9 md:h-10 px-2.5 md:px-4 rounded-lg bg-[#0A66C2] text-white border-2 border-[#CEDFF9] hover:brightness-110 shadow-[2px_2px_4.1px_0_rgba(0,0,0,0.25)] transition-all shrink-0 whitespace-nowrap" style={{
                fontFamily: 'Poppins, sans-serif',
                fontSize: '12px',
                fontWeight: 600,
                letterSpacing: '-0.006px',
                color: '#FFF',
                textAlign: 'center'
            }}>
              <img src="/Frame 215.svg" alt="Play" className="w-3.5 h-3.5 md:w-5 md:h-5 shrink-0"/>
              <span className="hidden min-[400px]:inline">Play Intro</span>
              <span className="min-[400px]:hidden text-[11px]">Intro</span>
            </button>)}

          {tier === 'career_identity' && (<button onClick={() => {
                const currentCastId = castId || idFromQuery || "profile";
                navigate(`/career-identity/${currentCastId}`);
            }} className="inline-flex items-center justify-center gap-1.5 md:gap-[8px] h-9 md:h-10 px-2.5 md:px-4 rounded-lg bg-gradient-to-r from-amber-500 to-amber-600 text-white border-2 border-amber-200 hover:brightness-110 shadow-[2px_2px_4.1px_0_rgba(0,0,0,0.25)] transition-all shrink-0 whitespace-nowrap text-xs md:text-sm font-semibold">
              <Sparkles className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0 text-white"/>
              <span className="hidden min-[450px]:inline">Career Identity</span>
              <span className="min-[450px]:hidden text-[11px]">CI</span>
            </button>)}

          {!!portfolioUrl && (<button onClick={() => {
                const currentCastId = castId || idFromQuery || "profile";
                trackEvent('lets_talk', currentCastId);
                const emailsToTry = [resumeOwnerEmail, resumeOwnerAppEmail].filter(Boolean) as string[];
                const emailParamForChat = emailsToTry[0] ? `&email=${encodeURIComponent(emailsToTry[0])}` : '';
                const resumeUrlParamForChat = resumeUrl ? `&resumeUrl=${encodeURIComponent(resumeUrl)}` : '';
                const portfolioParamForChat = `&portfolio=${encodeURIComponent(portfolioUrl)}`;
                // Redirect to the dedicated Portfolio + Chat page
                navigate(`/chat?resumeId=${currentCastId}${emailParamForChat}${resumeUrlParamForChat}${portfolioParamForChat}&mode=chat`);
            }} className="flex items-center justify-center gap-1.5 md:gap-[8px] h-9 md:h-10 px-2.5 md:px-4 rounded-lg bg-[#0A66C2] text-white border-2 border-[#CEDFF9] hover:brightness-110 shadow-[-1px_1px_4px_0_rgba(0,0,0,0.25)] transition-all shrink-0 whitespace-nowrap" style={{
                fontFamily: 'Poppins, sans-serif',
                fontSize: '12px',
                fontWeight: 600,
                letterSpacing: '-0.006px',
                color: '#FFF',
                textAlign: 'center'
            }}>
              <img src="/Vector.svg" alt="Chat" className="w-3.5 h-3 md:w-[18px] md:h-[16px] shrink-0"/>
              <span className="hidden min-[400px]:inline">Let's Talk</span>
              <span className="min-[400px]:hidden text-[11px]">Talk</span>
            </button>)}

          <div className="flex items-center gap-3 ml-auto">
            {user && !isFromPdf && (<Button variant="outline" onClick={handleLogout} className="h-9 md:h-10 px-3 md:px-4 border-gray-300 text-gray-600 hover:bg-gray-50 transition-colors shrink-0">
                <LogOut className="h-4 w-4 md:mr-2"/>
                <span className="text-xs md:text-sm font-medium hidden sm:inline">Logout</span>
              </Button>)}
          </div>
        </div>
      </header>

      <div className="relative pt-[120px] min-[520px]:pt-[100px] md:pt-24 pb-10 min-h-screen scrollbar-hide">
        <div className="w-full max-w-7xl mx-auto px-4 pt-5">
          {/* Success Onboarding Banner */}
          {showDownloadPrompt && !isExternalVisitor && !isFromPdf && (<div className="mb-5 flex justify-start">
              <div className="inline-flex items-center gap-3 bg-gradient-to-r from-blue-600 to-indigo-700 rounded-xl px-4 py-3 shadow-lg relative pr-10 animate-in fade-in slide-in-from-top-2 duration-500">
                <div className="bg-white/20 p-1.5 rounded-lg shrink-0">
                  <CheckCircle className="w-4 h-4 text-white"/>
                </div>
                <p className="text-white text-sm font-bold whitespace-nowrap">
                  Your digital resume is downloaded! 🎉
                </p>
                <button onClick={() => setShowDownloadPrompt(false)} className="absolute top-1.5 right-1.5 text-white/60 hover:text-white transition-colors">
                  <X className="w-3.5 h-3.5"/>
                </button>
              </div>
            </div>)}

          {resumeUrl ? (<div className="w-full bg-white shadow-2xl rounded-xl border border-slate-200 overflow-hidden relative">
              {/* Optional: Add a notice for Word docs */}
              {(resumeUrl.toLowerCase().endsWith('.docx') || resumeUrl.toLowerCase().endsWith('.doc')) && (<div className="bg-amber-50 border-b border-amber-100 px-4 py-2 flex items-center justify-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600"/>
                  <p className="text-xs text-amber-800 font-medium">
                    Viewing Word Document. For the best experience and to use the "Enhanced Resume" features, we recommend uploading a <strong>PDF</strong>.
                  </p>
                </div>)}

              <iframe src={resumeUrl.toLowerCase().endsWith('.docx') || resumeUrl.toLowerCase().endsWith('.doc')
                ? `https://docs.google.com/gview?url=${encodeURIComponent(resumeUrl)}&embedded=true`
                : `${resumeUrl}#zoom=100&view=FitH`} title="Resume Preview" className="w-full border-0 min-h-[500px] md:min-h-[1100px] h-[70vh] md:h-auto" style={{ display: 'block', width: '100%' }} allowFullScreen/>
            </div>) : (loading || isSyncingWithVercel) ? (<div className="min-h-[400px] flex items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600"/>
            </div>) : (<div className="min-h-[400px] flex items-center justify-center text-gray-500">No resume available.</div>)}
        </div>
      </div>



      {isPanelOpen && (panelMode !== 'video' || videoUrl) && (<ResumeChatPanel isOpen={isPanelOpen} onClose={closePanel} mode={panelMode} videoUrl={videoUrl} resumeUrl={resumeUrl} ownerId={resumeOwnerUserId} ownerEmail={resumeOwnerEmail} onModeChange={(m: 'chat' | 'video' | 'resume') => setPanelMode(m)} onDownload={handleDownloadEnhanced} isDataLoading={loading} recruiterMode={true} hideNavigation={true}/>)}
    </div>);
};
export default FinalResult;
