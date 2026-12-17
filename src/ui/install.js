// install.js — the Quickzy app is for Windows only. Phones and tablets use
// the website: there is no "install" or "add to home screen" offer on them.

const listeners = new Set();
const ua = () => navigator.userAgent || '';
/** Inside the Quickzy for Windows app (the live site or the copy it ships with). */
export const inDesktopApp = () => /Electron/i.test(ua()) || location.protocol === 'quickzy:';
/** A phone or tablet. */
export const isPhone = () => /iphone|ipad|ipod|android|mobi/i.test(ua()) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** A Windows computer in a normal browser: it can download Quickzy for Windows. */
export const onWindows = () => /Windows/i.test(ua()) && !inDesktopApp() && !isPhone();
/** Show "Get the app" here? Only on Windows. */
export const canInstall = () => onWindows();
export const WINDOWS_ZIP = '/download/Quickzy-Windows.zip';
export const onInstallChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

export function setupInstall() {
  // phones: never let the browser offer to install Quickzy as an app
  addEventListener('beforeinstallprompt', (e) => e.preventDefault());
  // the offline copy of the website's pages (not in the tests)
  if ('serviceWorker' in navigator && !navigator.webdriver && location.protocol === 'https:') {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}

/** Download Quickzy for Windows. */
export function install() {
  const a = document.createElement('a');
  a.href = WINDOWS_ZIP; a.download = 'Quickzy-Windows.zip';
  document.body.append(a); a.click(); a.remove();
}
