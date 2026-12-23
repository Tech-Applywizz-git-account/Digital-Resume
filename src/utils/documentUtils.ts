import {reservePendingTab,navigatePendingTab} from './pendingTab';
import { showToast } from "../components/ui/toast";

/**
 * Opens a document (PDF/Doc) in a new tab using a Blob URL to hide sensitive backend information
 * like Supabase project IDs, bucket names, and user emails.
 * 
 * @param url The actual backend URL (e.g. Supabase storage URL)
 * @param filename Optional filename for the document
 */
export const viewDocumentSafe = async (url: string, filename?: string) => {
  if (!url) return;

  // If it's already a blob URL, just open it
  if (url.startsWith('blob:')) {
    window.open(url, '_blank');
    return;
  }

  // Open synchronously in the user-gesture turn so browsers don't block it after await.
  const newTab = reservePendingTab();
  if (!newTab) {
    showToast("Please allow popups to view the resume", "warning");
    return;
  }

  try {
    // Fetching directly allows creating a blob URL that hides the underlying storage path.
    const response = await fetch(url);
    if (!response.ok) throw new Error("Could not fetch document");

    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);
    if(!navigatePendingTab(newTab,blobUrl))URL.revokeObjectURL(blobUrl);
  } catch (err) {
    console.error("❌ Safe viewer failed:", err);
    // Fallback to direct navigation in the already-opened tab (avoids S3 CORS issues).
    navigatePendingTab(newTab,url);
  }
};
