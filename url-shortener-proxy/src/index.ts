const PAGES_URL = 'https://url-shortener-3jt.pages.dev';

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const targetUrl = PAGES_URL + url.pathname + url.search;

    const proxyRequest = new Request(targetUrl, {
      method: request.method,
      headers: request.headers,
      body: request.body,
    });

    proxyRequest.headers.delete('Host');

    return fetch(proxyRequest);
  },
};
