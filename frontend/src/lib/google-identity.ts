/**
 * Google Identity Services loader. The GIS script is loaded once, on
 * demand — the sign-in pages render the official Google button only when
 * a client ID is configured (VITE_GOOGLE_CLIENT_ID).
 */

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const GIS_SCRIPT_ID = 'google-identity-services';

let scriptLoadPromise: Promise<void> | null = null;

/** Google OAuth client ID from the frontend env. Null when Google sign-in is not configured. */
export function getGoogleClientId(): string | null {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
  return clientId !== undefined && clientId !== '' ? clientId : null;
}

/** Loads the Google Identity Services script once; resolves when `window.google.accounts.id` is ready. */
export function loadGoogleIdentityScript(): Promise<void> {
  if (window.google?.accounts?.id !== undefined) {
    return Promise.resolve();
  }
  if (scriptLoadPromise !== null) {
    return scriptLoadPromise;
  }
  scriptLoadPromise = new Promise<void>((resolve, reject) => {
    const existingScript = document.getElementById(GIS_SCRIPT_ID);
    if (existingScript !== null) {
      existingScript.addEventListener('load', () => resolve(), { once: true });
      existingScript.addEventListener(
        'error',
        () => reject(new Error('Google sign-in failed to load')),
        { once: true },
      );
      return;
    }
    const script = document.createElement('script');
    script.id = GIS_SCRIPT_ID;
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = (): void => resolve();
    script.onerror = (): void => reject(new Error('Google sign-in failed to load'));
    document.head.appendChild(script);
  });
  return scriptLoadPromise;
}
