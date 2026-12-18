async function parseResponse(response) {
  const result = await response.json().catch(error => {
    if (error.name === 'AbortError') throw error;
    return {};
  });
  if (!response.ok) {
    const error = new Error(result.error || `Request failed (${response.status}).`);
    error.status = response.status;
    error.retryAfter = Number(response.headers.get('Retry-After')) || 0;
    throw error;
  }
  return result;
}

export async function requestAdminApi(url, options, apiKey, onUnauthorized) {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const response = await fetch(url, {
    ...options,
    headers: {
      ...(options.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
      'x-admin-key': apiKey
    }
  });
  if (response.status === 401) onUnauthorized?.();
  if (response.ok && options.headers?.Accept === 'text/event-stream') return response;
  return parseResponse(response);
}

export async function verifyAdminKey(apiKey) {
  // Retry only this read-only check while the gateway or contact service restarts.
  // Never replay a saved inquiry, chat message or upload.
  const deadline = performance.now() + 10000;
  for (const delay of [0, 1000, 2000, 3000]) {
    if (performance.now() + delay >= deadline) break;
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    const remaining = deadline - performance.now();
    if (remaining <= 0) break;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(3500, remaining));
    try {
      const response = await fetch('/api/contact/verify', {
        headers: { 'x-admin-key': apiKey }, signal: controller.signal, cache: 'no-store', redirect: 'error'
      });
      const result = await parseResponse(response);
      if (result?.success !== true || result.verified !== true) {
        throw new Error('Unexpected sign-in response. Check the API server.');
      }
      return;
    } catch (error) {
      const unavailable = [502, 504].includes(error.status) || (error.status === 503 && error.retryAfter > 0);
      if (!unavailable && !controller.signal.aborted && !(error instanceof TypeError)) throw error;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('The sign-in service is unavailable. Please try again shortly.');
}
