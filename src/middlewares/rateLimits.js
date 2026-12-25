import { ipKeyGenerator, rateLimit } from 'express-rate-limit';

function limitHandler(_req, res) {
  res.status(429).json({
    error: {
      code: 'limite_excedido',
      message: 'Muitas requisições. Aguarde alguns minutos e tente novamente.',
    },
  });
}

function createLimiter({ windowMinutes, limit, keyGenerator, skipSuccessfulRequests = false }) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: limitHandler,
    skipSuccessfulRequests,
    ...(keyGenerator ? { keyGenerator } : {}),
  });
}

function emailKey(req) {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 160) : '';
  return `${ipKeyGenerator(req.ip)}|${email}`;
}

export function buildRateLimiters({ multiplier = 1 } = {}) {
  return {
    api: createLimiter({ windowMinutes: 15, limit: 900 * multiplier }),
    publicApi: createLimiter({ windowMinutes: 15, limit: 600 * multiplier }),
    loginByIp: createLimiter({ windowMinutes: 15, limit: 30 * multiplier }),
    loginByAccount: createLimiter({
      windowMinutes: 15,
      limit: 5 * multiplier,
      keyGenerator: emailKey,
      skipSuccessfulRequests: true,
    }),
    portalLoginByIp: createLimiter({ windowMinutes: 15, limit: 30 * multiplier }),
    portalLoginByAccount: createLimiter({
      windowMinutes: 15,
      limit: 5 * multiplier,
      keyGenerator: (req) => `${req.params.slug}|${emailKey(req)}`,
      skipSuccessfulRequests: true,
    }),
    portalVotes: createLimiter({ windowMinutes: 15, limit: 120 * multiplier }),
    demoStart: createLimiter({ windowMinutes: 60, limit: 6 * multiplier }),
    uploads: createLimiter({ windowMinutes: 60, limit: 60 * multiplier }),
    reports: createLimiter({ windowMinutes: 15, limit: 60 * multiplier }),
  };
}
