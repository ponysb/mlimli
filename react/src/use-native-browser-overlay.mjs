import { useLayoutEffect } from 'react';

// Native WebContentsView/BrowserView layers ignore DOM z-index. Keep them
// detached for the whole overlay lifetime, even if bounds polling continues.
export function useNativeBrowserOverlay(visible) {
  useLayoutEffect(() => {
    const desktop = window.desktop;
    // Chromium hit-tests frameless window drag regions independently of DOM
    // stacking. Disable the covered titlebar while a meeting overlay is open.
    document.documentElement.toggleAttribute('data-meeting-overlay', Boolean(visible));
    desktop?.setAppBrowserOccluded?.(Boolean(visible))?.catch(() => {});
    return () => { document.documentElement.removeAttribute('data-meeting-overlay'); desktop?.setAppBrowserOccluded?.(false)?.catch(() => {}); };
  }, [Boolean(visible)]);
}
