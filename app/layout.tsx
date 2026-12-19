import type { Metadata } from 'next';
import { ReactNode } from 'react';
import { ToastProvider } from '@/components/Toast';

export const metadata: Metadata = {
  title: { default: 'Kobotap Control Room', template: '%s · Kobotap Control Room' },
  description: 'Kobotap Back Office & Multi-Currency Control Room',
  icons: {
    icon: [
      { url: '/favicon.ico' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
    ],
    apple: '/apple-touch-icon.png',
  },
};

/* Applied before first paint: restores Paces theme and layout attributes with clean light sidebar */
const THEME_INIT = `(function(){try{
var t=localStorage.getItem('pacesTheme')||'light';
document.documentElement.setAttribute('data-bs-theme',t);
var s=localStorage.getItem('pacesSidenavSize')||'default';
document.documentElement.setAttribute('data-sidenav-size',s);
document.documentElement.setAttribute('data-menu-color','light');
document.documentElement.setAttribute('data-topbar-color','light');
}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html suppressHydrationWarning lang="en" data-bs-theme="light" data-menu-color="light" data-topbar-color="light" data-sidenav-size="default">
      <head>
        <link rel="stylesheet" href="/paces/css/vendors.min.css" />
        <link rel="stylesheet" href="/paces/css/app.min.css" />
        <link rel="stylesheet" href="/paces/css/exchange.css" />
        <link rel="stylesheet" href="/paces/css/workspace.css" />
      </head>
      <body>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
