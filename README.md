# FetchZkConfigProvider: HTML-as-Key-Material Bug

Minimal reproduction of a bug in `@midnight-ntwrk/midnight-js-fetch-zk-config-provider@3.0.0`.

## The Bug

`FetchZkConfigProvider.sendRequest()` does not validate the `Content-Type` of HTTP responses.
When hosted behind any SPA server (Vite, Netlify, nginx with `try_files`, etc.), requests for
non-existent ZK artifacts receive `index.html` (HTTP 200, `text/html`) instead of a 404.

The HTML bytes are then passed through `createProverKey()` / `createVerifierKey()` / `createZKIR()`
and treated as valid key material. When forwarded to the proof server, this causes a 400 Bad Request.

This is especially problematic for built-in circuits like zswap, whose keys are not shipped
with the application but are available on the proof server. Normally, a failed fetch would let
the proof server use its own built-in copy of these keys. Instead, the silent HTML success
causes the proof server to receive garbage key material, resulting in a 400 — with no
indication that the root cause is an SPA fallback, not a real key.

## Affected Code

```javascript
// index.mjs — sendRequest() only checks response.ok, no Content-Type check
async sendRequest(url, circuitId, ext, responseType) {
    const response = await this.fetchFunc(`${this.baseURL}/${url}/${circuitId}${ext}`, {
        method: 'GET'
    });
    if (response.ok) {
        // ← No Content-Type validation here
        return responseType === 'text'
            ? (await response.text())
            : (await response.arrayBuffer().then((ab) => new Uint8Array(ab)));
    }
    throw new Error(response.statusText);
}
```

## Reproduction

```bash
bun install
bun run dev
# Open http://localhost:5173 in a browser
# Check the browser console
```

### Expected Output

```
[FILE EXISTS]  getProverKey('real_circuit'): ~14000 bytes    ← actual binary prover key
[FILE MISSING] Error: Not Found                              ← should fail for missing file
```

### Actual Output

```
[FILE EXISTS]  getProverKey('real_circuit'): ~14000 bytes              ← correct
[FILE MISSING] getProverKey('nonexistent_circuit'): ~725 bytes         ← HTML bytes!
[FILE MISSING] Content is HTML: true
[FILE MISSING] First 200 chars: <!DOCTYPE html>...
```

## Affected Version

- `@midnight-ntwrk/midnight-js-fetch-zk-config-provider@3.0.0`

## Suggested Fix

Validate `Content-Type` header in `sendRequest()`:

```javascript
if (response.ok) {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
        throw new Error(
            `Expected binary ZK artifact but received text/html for ${circuitId}${ext}. ` +
            `This usually means the file does not exist and the server returned an SPA fallback page.`
        );
    }
    // ... existing logic
}
```

## Workaround

Pass a custom `fetch` function that rejects HTML responses:

```typescript
const safeFetch: typeof fetch = async (input, init) => {
    const response = await fetch(input, init);
    const contentType = response.headers.get('content-type') || '';
    if (response.ok && contentType.includes('text/html')) {
        return new Response(null, { status: 404, statusText: 'SPA fallback detected' });
    }
    return response;
};

const provider = new FetchZkConfigProvider(baseURL, safeFetch);
```
