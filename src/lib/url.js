const HOST_RE = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;

function getSafeBaseUrl(req) {
  if (process.env.APP_BASE_URL) {
    return process.env.APP_BASE_URL.replace(/\/+$/, '');
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('APP_BASE_URL must be configured in production to generate absolute links.');
  }
  const host = String(req.get('host') || '');
  if (!HOST_RE.test(host)) {
    throw new Error('Invalid Host header.');
  }
  const protocol = req.protocol === 'https' ? 'https' : 'http';
  return `${protocol}://${host}`;
}

module.exports = { getSafeBaseUrl };
