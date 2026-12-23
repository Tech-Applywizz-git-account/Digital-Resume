import { getPublicResume } from '../services/publicResume';
import React, { useEffect, useState } from "react";
import ResumeChatPanel from "../components/ResumeChatPanel";
import { trackEvent, trackSessionEnd } from "../utils/tracking";
const ChatPage: React.FC = () => {
    const params = new URLSearchParams(window.location.search);
    const resumeId = params.get("resumeId") || params.get("id");
    const source = params.get("source");
    const modeParam = params.get("mode") as "chat" | "video" | "resume" | null;
    const openVideo = params.get("openVideo") === "true" || modeParam === 'video';
    const urlFromQuery = params.get("resumeUrl");
    const ownerEmail = params.get("email") || null;
    const [resumeUrl, setResumeUrl] = useState<string | null>(null);
    const [videoUrl, setVideoUrl] = useState<string | null>(null);
    const [dbPortfolioUrl, setDbPortfolioUrl] = useState<string | null>(null);
    const [ownerId, setOwnerId] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const portfolioUrl = dbPortfolioUrl || (null);
    const iframeRef = React.useRef<HTMLIFrameElement | null>(null);
    const [panelMode, setPanelMode] = useState<"chat" | "video" | "resume">(modeParam || (openVideo ? "video" : "chat"));
    const hasTracked = React.useRef(false);
    // ✅ Ensure panel is open if mode is explicitly requested
    const [isPanelOpen, setIsPanelOpen] = useState(true);
    useEffect(() => {
        if (modeParam) {
            setIsPanelOpen(true);
            setPanelMode(modeParam);
        }
    }, [modeParam]);
    // ✅ Centralized Tracking Implementation
    useEffect(() => {
        if (!resumeId || hasTracked.current)
            return;
        trackEvent('page_load', resumeId);
        hasTracked.current = true;
        if (source === 'pdf') {
            trackEvent('lets_talk', resumeId);
        }
        const handleUnload = () => {
            trackSessionEnd(resumeId);
        };
        window.addEventListener('beforeunload', handleUnload);
        return () => {
            window.removeEventListener('beforeunload', handleUnload);
        };
    }, [resumeId]);
    const handlePortfolioInteraction = () => {
        if (resumeId) {
            trackEvent('portfolio_click', resumeId);
        }
    };
    useEffect(() => {
        const controller = new AbortController();
        let cancelled = false;
        setLoading(true);
        setResumeUrl(null);
        setVideoUrl(null);
        setDbPortfolioUrl(null);
        setOwnerId(null);
        void getPublicResume(resumeId, params.get('email'), controller.signal).then(data => {
            if (!cancelled) {
                setResumeUrl(data.resumeUrl);
                setVideoUrl(data.videoUrl);
                setDbPortfolioUrl(data.portfolioUrl);
                setOwnerId(data.userId);
            }
        }).catch(error => {
            if (!cancelled && error.name !== 'AbortError')
                console.error('Resume unavailable.');
        }).finally(() => {
            if (!cancelled)
                setLoading(false);
        });
        return () => { cancelled = true; controller.abort(); };
    }, [resumeId, params.get('email')]);
    useEffect(() => {
        document.title = "Chat with Resume";
        return;
    }, [resumeId]);
    // ✅ Reload iframe when panel closes so Three.js reinitialises at full width
    useEffect(() => {
        if (!isPanelOpen) {
            const timer = setTimeout(() => {
                if (iframeRef.current) {
                    const src = iframeRef.current.src;
                    iframeRef.current.src = "";
                    requestAnimationFrame(() => {
                        if (iframeRef.current)
                            iframeRef.current.src = src;
                    });
                }
            }, 320);
            return () => clearTimeout(timer);
        }
    }, [isPanelOpen]);
    return (<div className="flex flex-col md:flex-row w-full h-screen overflow-hidden relative bg-black">
            {/* ── LEFT/TOP: Portfolio Section ── */}
            <div onClick={handlePortfolioInteraction} className={`relative overflow-hidden min-w-0 bg-black transition-all duration-300 ease-in-out
                    ${isPanelOpen ? 'h-[40vh] md:h-full flex-1' : 'h-full flex-1'}
                `}>
                {portfolioUrl ? (<iframe ref={iframeRef} src={portfolioUrl} title="Portfolio" className="w-full h-full border-0 block" allow="fullscreen"/>) : (<div className="w-full h-full flex flex-col items-center justify-center text-center p-8 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white">
                        <div className="w-16 h-16 rounded-2xl bg-white/10 backdrop-blur-sm flex items-center justify-center mb-4 border border-white/10">
                            <svg className="w-8 h-8 text-teal-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                        </div>
                        <h2 className="text-xl font-bold mb-2">Interactive Portfolio & AI Chat</h2>
                        <p className="text-slate-400 text-sm max-w-md mb-6">Ask questions on the right to interact with the candidate's verified background and resume.</p>
                        <button onClick={() => window.location.href = `/final-result/${resumeId || 'profile'}`} className="px-4 py-2 bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl text-xs font-semibold transition-all">
                            View Digital Resume
                        </button>
                    </div>)}

                {loading && (<div className="absolute inset-0 bg-black/15 flex items-center justify-center pointer-events-none z-10">
                        <div className="w-9 h-9 border-3 border-white/30 border-t-teal-400 rounded-full animate-spin"/>
                    </div>)}

                {!isPanelOpen && (<button onClick={() => setIsPanelOpen(true)} className="absolute right-6 bottom-6 w-15 h-15 rounded-full bg-[#0B4F6C] text-white border-0 shadow-2xl cursor-pointer flex items-center justify-center z-[100] transition-all duration-300 hover:scale-110 hover:-translate-y-1 active:scale-95">
                        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="m3 21 1.9-5.7a8.5 8.5 0 1 1 3.8 3.8z"/>
                        </svg>
                    </button>)}
            </div>

            {/* ── RIGHT/BOTTOM: Chat Panel Section ── */}
            <div className={`bg-white transition-all duration-300 ease-in-out z-20 overflow-hidden flex flex-col shadow-[-8px_0_32px_rgba(0,0,0,0.15)]
                    ${isPanelOpen
            ? 'h-[60vh] md:h-full w-full md:w-[320px] lg:w-[430px] opacity-100'
            : 'h-0 md:h-full w-full md:w-0 opacity-0 md:opacity-100'}
                `}>
                <div className="relative w-full h-full overflow-hidden">
                    <style>{`
                        .chat-column-wrap {
                            width: 100% !important;
                            height: 100% !important;
                        }
                        .chat-column-wrap > div {
                            position: absolute !important;
                            top: 0 !important;
                            right: 0 !important;
                            bottom: 0 !important;
                            left: 0 !important;
                            width: 100% !important;
                            max-width: 100% !important;
                            height: 100% !important;
                            border-radius: 0 !important;
                            box-shadow: none !important;
                            margin: 0 !important;
                            visibility: visible !important;
                            display: flex !important;
                        }
                        .chat-column-wrap > div > div:first-child {
                            border-radius: 0 !important;
                        }
                    `}</style>
                    <div className="chat-column-wrap w-full h-full">
                        <ResumeChatPanel isOpen={isPanelOpen} onClose={() => {
            setIsPanelOpen(false);
            setPanelMode('chat');
        }} mode={panelMode} videoUrl={videoUrl} resumeUrl={resumeUrl} ownerId={ownerId} ownerEmail={ownerEmail} onModeChange={(m) => setPanelMode(m)} isDataLoading={loading} recruiterMode={true}/>
                    </div>
                </div>
            </div>
        </div>);
};
export default ChatPage;
