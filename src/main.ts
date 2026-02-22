import { FetchZkConfigProvider } from '@midnight-ntwrk/midnight-js-fetch-zk-config-provider';

const output = document.getElementById('output')!;
const log = (msg: string) => {
  console.log(msg);
  output.textContent += msg + '\n';
};

output.textContent = '';

const baseURL = window.location.origin + '/midnight/demo';
// cross-fetch passes native fetch unbound, causing "Illegal invocation" in browsers.
// Passing a bound fetch explicitly works around this.
const provider = new FetchZkConfigProvider(baseURL, window.fetch.bind(window));

// --- Test 1: File exists on disk ---
// URL: /midnight/demo/keys/real_circuit.prover
// Expected: binary prover key data (~14KB)
try {
  const realKey = await provider.getProverKey('real_circuit');
  log(`[FILE EXISTS] getProverKey('real_circuit'): ${realKey.byteLength} bytes`);
  log(`[FILE EXISTS] First 20 bytes: [${Array.from(new Uint8Array(realKey.buffer).slice(0, 20)).join(', ')}]`);
} catch (e) {
  log(`[FILE EXISTS] Error: ${e}`);
}

log('');

// --- Test 2: File does NOT exist on disk ---
// URL: /midnight/demo/keys/nonexistent_circuit.prover
// Vite SPA fallback serves index.html as 200 OK with text/html Content-Type.
// FetchZkConfigProvider only checks response.ok — no Content-Type validation.
// Result: HTML bytes are returned as "valid" ProverKey material.
try {
  const fakeKey = await provider.getProverKey('nonexistent_circuit');
  log(`[FILE MISSING] getProverKey('nonexistent_circuit'): ${fakeKey.byteLength} bytes`);

  // Decode to prove it's HTML, not binary key material
  const text = new TextDecoder().decode(new Uint8Array(fakeKey.buffer));
  const isHtml = text.includes('<!DOCTYPE html>') || text.includes('<html');
  log(`[FILE MISSING] Content is HTML: ${isHtml}`);
  log(`[FILE MISSING] First 200 chars:\n${text.slice(0, 200)}`);

  log('');
  log('=== BUG CONFIRMED ===');
  log('FetchZkConfigProvider returned HTML (index.html) as prover key material.');
  log('This happens because:');
  log('  1. The .prover file does not exist on the server');
  log('  2. Vite (and any SPA server) returns index.html with 200 OK for unknown routes');
  log('  3. FetchZkConfigProvider.sendRequest() only checks response.ok');
  log('  4. No Content-Type validation is performed');
  log('  5. The HTML bytes are wrapped in createProverKey() and returned');
  log('');
  log('When these HTML bytes are sent to the proof server as key material,');
  log('the proof server returns a 400 Bad Request error.');
} catch (e) {
  log(`[FILE MISSING] Error (this means the server returned 404 — bug does not trigger): ${e}`);
}
