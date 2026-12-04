// Shared by check-images.mjs and match-images.mjs: does an image link actually load?
// Returns true (it loads), false (the server says it doesn't exist: 403/404/410),
// or null (couldn't tell: timeouts or server errors, even after retrying).

export async function imageWorks(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'HEAD',
        headers: { 'User-Agent': 'catalog-image-check' },
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok) return true;
      if ([403, 404, 410].includes(res.status)) return false;
    } catch {
      // timeout or network error: retry
    }
    await new Promise((r) => setTimeout(r, 1000 * attempt));
  }
  return null;
}
