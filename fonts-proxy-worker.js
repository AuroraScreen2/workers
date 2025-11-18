// fonts-proxy-worker.js

const GOOGLE_FONTS_CSS = 'https://fonts.googleapis.com';
const GOOGLE_FONTS_STATIC = 'https://fonts.gstatic.com';

addEventListener('fetch', event => {
  event.respondWith(handleRequest(event));
});

async function handleRequest(event) {
  const request = event.request;
  const url = new URL(request.url);

  // We expect URLs like:
  // https://aurorascreen.org/fonts/...
  // Strip the /fonts prefix:
  let path = url.pathname.replace(/^\/fonts/, '') || '/';

  // Decide if this is CSS or a font file based on extension
  const isFontFile = /\.(woff2?|ttf|otf|eot)$/.test(path);

  const upstreamBase = isFontFile ? GOOGLE_FONTS_STATIC : GOOGLE_FONTS_CSS;
  const upstreamUrl = new URL(upstreamBase + path + url.search);

  const cache = caches.default;
  const cacheKey = new Request(upstreamUrl.toString(), request);

  // 1) Try cache first
  let cached = await cache.match(cacheKey);
  if (cached) {
    return cached;
  }

  // 2) Fetch from Google
  let upstreamRes = await fetch(upstreamUrl.toString(), {
    headers: {
      // Some Google Fonts endpoints behave better with a "real" UA
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
        '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    }
  });

  let response;

  // If CSS: rewrite URLs so fonts.gstatic.com -> this Worker (/fonts)
  const contentType = upstreamRes.headers.get('content-type') || '';
  if (contentType.includes('text/css')) {
    let css = await upstreamRes.text();

    // Replace font URLs:
    // https://fonts.gstatic.com/...  -->  https://yourdomain/fonts/...
    const workerOrigin = url.origin; // e.g. https://aurorascreen.org
    css = css.replace(/https:\/\/fonts\.gstatic\.com/g, workerOrigin + '/fonts');

    response = new Response(css, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: upstreamRes.headers
    });
  } else {
    // Font file or other content: just pass it through
    response = new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: upstreamRes.headers
    });
  }

  // Set strong caching
  response.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  response.headers.set('Access-Control-Allow-Origin', '*');

  // 3) Store in cache (async, doesn’t block response)
  event.waitUntil(cache.put(cacheKey, response.clone()));

  return response;
}
