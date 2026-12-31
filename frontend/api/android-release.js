// The newest Android release, for the /android page.
//
// The page used to hard-code the version and the APK link, so it went stale
// with every release. It asks here instead, and this asks GitHub. The CDN
// keeps the answer for five minutes, so a new release shows up on its own
// within that, and visitors never call GitHub themselves: its API allows only
// 60 unauthenticated calls an hour per IP address, and many phones share one.

const REPO = 'ab007shetty/ViMusicAndroid';
const GITHUB = `https://github.com/${REPO}`;
const DOWNLOAD_PREFIX = `${GITHUB}/releases/download/`;
const TIMEOUT_MS = 5000;

// The API knows the exact APK file name, the same way the app's own updater
// finds it: the first .apk attached to the latest release.
async function fromApi() {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'vimusic-web' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`GitHub API answered ${res.status}`);
  const release = await res.json();
  const apk = (release.assets || []).find((asset) => asset.name.endsWith('.apk'));
  return describe(release.tag_name, apk?.browser_download_url);
}

// For when the API refuses (rate limit). GitHub's web page redirects
// /releases/latest to the newest tag without counting against that limit.
// The APK name is guessed from how every release so far has named it, and is
// only used if GitHub confirms the file exists; otherwise the button opens the
// release page, which is never wrong.
async function fromRedirect() {
  const res = await fetch(`${GITHUB}/releases/latest`, {
    method: 'HEAD',
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const tag = /\/releases\/tag\/([^/?#]+)$/.exec(res.headers.get('location') || '')?.[1];
  if (!tag) throw new Error(`GitHub's latest-release redirect had no tag (${res.status})`);
  const version = decodeURIComponent(tag).replace(/^v/, '');
  const guess = `${DOWNLOAD_PREFIX}${tag}/ViMusic-release-${version}.apk`;
  const check = await fetch(guess, {
    method: 'HEAD',
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return describe(decodeURIComponent(tag), check.status === 302 ? guess : undefined);
}

function describe(tag, apkUrl) {
  const version = String(tag || '').replace(/^v/, '');
  if (!/^\d+(\.\d+){1,3}$/.test(version)) throw new Error(`Unexpected release tag "${tag}"`);
  const releaseUrl = `${GITHUB}/releases/tag/${encodeURIComponent(tag)}`;
  return {
    version,
    apkUrl: typeof apkUrl === 'string' && apkUrl.startsWith(DOWNLOAD_PREFIX) ? apkUrl : releaseUrl,
    releaseUrl,
  };
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    let release;
    try {
      release = await fromApi();
    } catch (apiError) {
      console.warn('android-release: API failed, using the redirect:', apiError.message);
      release = await fromRedirect();
    }
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=86400');
    return res.status(200).json(release);
  } catch (error) {
    console.error('android-release:', error.message);
    // Not cached, so the next visitor tries GitHub again. The page keeps its
    // built-in release meanwhile.
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'Could not reach GitHub' });
  }
}
