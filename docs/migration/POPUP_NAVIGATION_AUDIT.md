# Popup and document navigation audit

Reviewed active src window.open calls, programmatic target=_blank downloads and native new-tab anchors before consolidating the navigation fixes.

| Action | Finding / final behavior |
|---|---|
| Career Identity View Digital Resume | Native new-tab anchor with noopener/noreferrer (5fe6c96). |
| Shared resume View actions in Step1 and ResumeWorkspace | Reserve the tab before fetch; reuse it for blob delivery or direct-navigation fallback; report blocked popups. |
| Google Wallet | Reserve before requesting the save URL; stop with an allow-popups message if blocked; never retry window.open after await. |
| Career Identity resume download | Reserve a fallback tab before fetch; close it after successful download or reuse it if fetch fails. |
| Enhanced Digital Resume download | Both original-file fallback paths reuse a pre-reserved tab; successful downloads close the unused tab. |
| Apple Wallet | Existing synchronous click-to-pass URL retained. Package endpoint previously verified; adding on an Apple device remains a manual acceptance check. |
| Admin preview | Existing synchronous localStorage preview + window.open retained. |
| Gmail, WhatsApp, networking | Existing synchronous user-click navigation retained. No messages were sent. |
| Portfolio, LinkedIn, public/admin document previews and external resources | Native anchors retained. |
| Generated PNG/PDF/QR blob downloads | Downloads remain in the existing context; no delayed new-tab target is introduced. |

A successful download may briefly show its reserved fallback tab before it closes. This preserves a working fallback under popup blockers without removing download behavior. If the user closes a reserved tab while waiting, the code does not create a second popup.

Verification includes focused regression tests, production build and browser checks with Chrome popup blocking enabled. Production Google Wallet opened Google sign-in; Apple Wallet returned a .pkpass ZIP package. These checks do not establish successful addition to a user's wallet account or physical-device behavior.
