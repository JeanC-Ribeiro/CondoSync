import helmet from 'helmet';
import { config } from '../config/env.js';

function directives({ inlineStyles = false } = {}) {
  return {
    defaultSrc: ["'self'"],
    baseUri: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: inlineStyles ? ["'self'", "'unsafe-inline'"] : ["'self'"],
    imgSrc: ["'self'", 'data:', 'blob:'],
    fontSrc: ["'self'", 'data:'],
    connectSrc: ["'self'"],
    objectSrc: ["'none'"],
    frameAncestors: ["'none'"],
    formAction: ["'self'"],
    upgradeInsecureRequests: config.isProduction ? [] : null,
  };
}

export const securityHeaders = helmet({
  contentSecurityPolicy: { useDefaults: false, directives: directives() },
  crossOriginEmbedderPolicy: false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  hsts: config.isProduction ? { maxAge: 31536000, includeSubDomains: true } : false,
});

export const docsSecurityHeaders = helmet.contentSecurityPolicy({
  useDefaults: false,
  directives: directives({ inlineStyles: true }),
});

export function permissionsPolicy(_req, res, next) {
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  next();
}
