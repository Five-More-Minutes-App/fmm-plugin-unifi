// Running on the Five More Minutes Home Hub: the Hub signs the parent in, the console is set up on the settings page, and
// the only way out is the Hub's proxy.

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { loadConfig } from '../src/config.js';
import { ConnectionStore, SwitchableUniFi } from '../src/connection.js';
import { FiveMoreMinutes } from '../src/fmm-client.js';
import { Secret } from '../src/secret.js';
import { Blocker } from '../src/service.js';
import { createSetup } from '../src/setup.js';
import { Store } from '../src/store.js';
import { probeCertificate, proxyFor } from '../src/transport.js';
import { UniFi } from '../src/unifi.js';
import { createWeb } from '../src/web.js';
import { KEY, startMock } from './mock-fmm.js';
import { FIXTURE_FINGERPRINT, startUnifi } from './mock-unifi.js';

const HUB_SECRET = 'hub-secret-0123456789abcdef';
const cleanups = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });

const hubEnv = (extra = {}) => ({
  FMM_URL: 'https://api.fivemoreminutes.app',
  FMM_API_KEY: KEY,
  FMM_HUB_SECRET: HUB_SECRET,
  ...extra,
});

describe('settings on the Home Hub', () => {
  it('needs neither an admin token nor the console: the page sets the console up', () => {
    const config = loadConfig(hubEnv());
    assert.equal(config.unifi, null);
    assert.equal(config.admin.token, null);
    assert.equal(config.admin.hubSecret?.reveal(), HUB_SECRET);
  });

  it('still takes the console from settings when all of it is given', () => {
    const config = loadConfig(hubEnv({ UNIFI_URL: 'https://192.168.1.1', UNIFI_USERNAME: 'fmm', UNIFI_PASSWORD: 'pw' }));
    assert.equal(config.unifi?.url, 'https://192.168.1.1');
  });

  it('says what is missing when only part of the console is given', () => {
    assert.throws(() => loadConfig(hubEnv({ UNIFI_URL: 'https://192.168.1.1' })), /UNIFI_USERNAME is not set/);
  });

  it('run by hand, still needs the admin token and the console', () => {
    assert.throws(() => loadConfig({ FMM_URL: 'https://api.fivemoreminutes.app', FMM_API_KEY: KEY }), (e) => /ADMIN_TOKEN is not set/.test(e.message) && /UNIFI_URL is not set/.test(e.message));
  });
});

describe('the way out through the Hub\'s proxy', () => {
  it('is used for the console when HTTPS_PROXY is set, and not for what NO_PROXY names', () => {
    assert.equal(proxyFor('192.168.1.1', { HTTPS_PROXY: 'http://proxy:3128' })?.host, 'proxy:3128');
    assert.equal(proxyFor('192.168.1.1', {}), null);
    assert.equal(proxyFor('192.168.1.1', { HTTPS_PROXY: 'http://proxy:3128', NO_PROXY: '192.168.1.1' }), null);
  });

  it('tunnels the TLS connection, so the certificate is still checked end to end', async () => {
    const console = await startUnifi({ tls: true });
    const proxy = await startConnectProxy();
    cleanups.push(() => console.close(), () => proxy.close());

    useProxy(proxy.url);

    assert.equal(await probeCertificate(new URL(console.url)), FIXTURE_FINGERPRINT);
    const unifi = new UniFi({ url: console.url, username: console.username, password: console.password, tls: { fingerprint: FIXTURE_FINGERPRINT }, timeoutMs: 2000 });
    cleanups.push(() => unifi.close());
    assert.equal((await unifi.clients()).length, 3);
    assert.ok(proxy.tunnels.length >= 2, 'both went through the proxy');
  });

  it('says plainly when the Hub does not let the plugin reach the console', async () => {
    const console = await startUnifi({ tls: true });
    const proxy = await startConnectProxy({ refuse: true });
    cleanups.push(() => console.close(), () => proxy.close());
    useProxy(proxy.url);

    await assert.rejects(probeCertificate(new URL(console.url)), /LOCAL_DEVICE/);
  });
});

describe('setting the console up on the page', () => {
  async function page({ tls = true } = {}) {
    const fmmServer = await startMock();
    const console = await startUnifi({ tls });
    const dir = mkdtempSync(join(tmpdir(), 'fmm-unifi-hub-'));
    const store = new Store(dir);
    const connections = new ConnectionStore(dir);
    const unifi = new SwitchableUniFi(null);
    const log = { info() {}, warn() {}, error() {} };
    const blocker = new Blocker({
      fmm: new FiveMoreMinutes({ url: fmmServer.url, apiKey: KEY, timeoutMs: 2000 }),
      unifi, store, log, failOpenSeconds: 300, reconcileSeconds: 60, retry: { minMs: 50, maxMs: 200 }, waitSeconds: 1,
    });
    const make = (c) => new UniFi({ url: c.url, username: c.username, password: c.password, site: c.site, kind: c.kind, tls: c.fingerprint ? { fingerprint: c.fingerprint } : {}, timeoutMs: 2000 });
    const setup = createSetup({ unifi, connections, make, log, fromSettings: null, probe: (url) => probeCertificate(url), onConnected: () => blocker.reconcile() });
    const web = createWeb({
      blocker, unifi, store, log, setup, token: null, hubSecret: new Secret(HUB_SECRET),
      publicDir: new URL('../public/', import.meta.url), iconPath: new URL('../icon.png', import.meta.url),
    });
    const port = await web.listen(0, '127.0.0.1');
    await blocker.start();
    cleanups.push(async () => { await blocker.stop(); await web.close(); await console.close(); await fmmServer.close(); rmSync(dir, { recursive: true, force: true }); });

    const call = (path, { method = 'GET', body, hub = HUB_SECRET } = {}) => fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: {
        ...(hub ? { 'X-FMM-Hub': hub } : {}),
        ...(method !== 'GET' ? { 'X-Requested-With': 'fmm-unifi' } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { call, console, dir, unifi };
  }

  it('lets in only what carries the Hub\'s secret, and has no sign-in of its own', async () => {
    const { call } = await page();
    assert.equal((await call('/api/status', { hub: null })).status, 401);
    assert.equal((await call('/api/status', { hub: 'not-the-secret-at-all' })).status, 401);
    assert.equal((await call('/api/status')).status, 200);
    assert.deepEqual(await (await call('/api/session')).json(), { authenticated: true, hub: true });
    assert.equal((await call('/api/login', { method: 'POST', body: { token: 'anything-anything' } })).status, 404);
  });

  it('asks the parent to confirm the certificate first, sending the password nowhere until then', async () => {
    const { call, console, dir, unifi } = await page();
    const typed = { url: console.url, username: console.username, password: console.password };

    const first = await call('/api/connection', { method: 'PUT', body: typed });
    assert.equal(first.status, 409);
    const asked = await first.json();
    assert.equal(asked.needsTrust, true);
    assert.equal(asked.fingerprint, FIXTURE_FINGERPRINT);
    assert.equal(console.world.logins, 0, 'nothing was sent to an unconfirmed certificate');
    assert.equal(unifi.configured, false);

    const second = await call('/api/connection', { method: 'PUT', body: { ...typed, trustFingerprint: asked.fingerprint } });
    assert.equal(second.status, 200);
    assert.deepEqual(await second.json(), { connected: true, devices: 3 });
    assert.equal(unifi.configured, true);

    const described = await (await call('/api/connection')).json();
    assert.equal(described.fingerprint, FIXTURE_FINGERPRINT);
    assert.equal(described.hasPassword, true);
    assert.equal(JSON.stringify(described).includes(console.password), false, 'the page is never sent the password');

    const file = join(dir, 'unifi-connection.json');
    assert.equal(statSync(file).mode & 0o777, 0o600);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).fingerprint, FIXTURE_FINGERPRINT);

    // The devices can be listed now, through the console it just connected.
    assert.equal((await (await call('/api/clients')).json()).clients.length, 3);
  });

  it('keeps the saved password when the field is left empty, for the same console and account', async () => {
    const { call, console } = await page({ tls: false });
    const url = console.url;
    assert.equal((await call('/api/connection', { method: 'PUT', body: { url, username: console.username, password: console.password } })).status, 200);
    assert.equal((await call('/api/connection', { method: 'PUT', body: { url, username: console.username, password: '' } })).status, 200);
    assert.equal((await call('/api/connection', { method: 'PUT', body: { url, username: 'someone-else', password: '' } })).status, 400);
  });

  it('says when the account is not accepted, and saves nothing', async () => {
    const { call, console, unifi } = await page({ tls: false });
    const response = await call('/api/connection', { method: 'PUT', body: { url: console.url, username: console.username, password: 'wrong-password' } });
    assert.equal(response.status, 400);
    assert.equal(unifi.configured, false);
  });
});

/** Points the plugin at a proxy for one test, as the Hub does, with nothing left out of it. */
function useProxy(url) {
  const names = ['HTTPS_PROXY', 'https_proxy', 'NO_PROXY', 'no_proxy'];
  const saved = Object.fromEntries(names.map((n) => [n, process.env[n]]));
  for (const n of names) delete process.env[n];
  process.env.HTTPS_PROXY = url;
  cleanups.push(() => { for (const n of names) { if (saved[n] === undefined) delete process.env[n]; else process.env[n] = saved[n]; } });
}

/** A CONNECT proxy like the Hub's: it relays to whatever it is asked for, or refuses everything. */
async function startConnectProxy({ refuse = false } = {}) {
  const tunnels = [];
  const server = createServer();
  server.on('connect', (req, client, head) => {
    if (refuse) {
      client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    const [host, port] = req.url.split(':');
    tunnels.push(req.url);
    const upstream = net.connect(Number(port), host, () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head.length) upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    });
    upstream.on('error', () => client.destroy());
    client.on('error', () => upstream.destroy());
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const sockets = new Set();
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    tunnels,
    close: () => new Promise((resolve) => { for (const s of sockets) s.destroy(); server.close(() => resolve()); }),
  };
}
