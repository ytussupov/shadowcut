import type { NextConfig } from 'next';

const media = [
  './node_modules/ffmpeg-static/ffmpeg',
  './node_modules/@echogarden/espeak-ng-emscripten/*',
  './assets/**/*',
];

const files = 'https://*.supabase.co';
const csp = [
  "default-src 'self'", "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'", "form-action 'self'",
  // Next.js puts its page data into inline scripts. All text from people and AI is escaped by React.
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'", `img-src 'self' data: ${files}`, `media-src 'self' ${files}`, "connect-src 'self'",
].join('; ');

const config: NextConfig = {
  // These ship a binary / a data file next to their JS, so they must not be bundled.
  serverExternalPackages: ['ffmpeg-static', '@echogarden/espeak-ng-emscripten'],
  outputFileTracingIncludes: { '/api/**': media },
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'Content-Security-Policy', value: csp },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'same-origin' },
    ] }];
  },
};
export default config;
