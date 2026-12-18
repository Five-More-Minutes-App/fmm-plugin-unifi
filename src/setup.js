// @ts-check
//
// Setting the console up from the settings page: the address, the account, its password, and the parent's own "yes,
// that is my console" for its certificate. Nothing is saved, and nothing is sent to the console beyond what checking it
// takes, until the sign-in has worked.

import { validateUnifiUrl } from './config.js';
import { Secret } from './secret.js';
import { UnifiError } from './unifi.js';

const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/**
 * @param {{ unifi: import('./connection.js').SwitchableUniFi, connections: import('./connection.js').ConnectionStore,
 *           fromSettings: { url: string, username: string } | null,
 *           make: (connection: import('./connection.js').Connection) => import('./unifi.js').UniFi,
 *           probe: (url: URL) => Promise<string>, onConnected: () => void,
 *           log: { info: (m: string) => void, warn: (m: string) => void } }} parts
 */
export function createSetup({ unifi, connections, fromSettings, make, probe, onConnected, log }) {
  return {
    /** What the page shows. Never the password. */
    describe() {
      if (fromSettings) return { source: 'settings', configured: true, url: fromSettings.url, username: fromSettings.username };
      const saved = connections.load();
      return {
        source: 'page',
        configured: unifi.configured,
        url: saved?.url ?? null,
        username: saved?.username ?? null,
        kind: saved?.kind ?? 'unifi-os',
        site: saved?.site ?? 'default',
        fingerprint: saved?.fingerprint ?? null,
        hasPassword: Boolean(saved),
      };
    },

    /**
     * @param {any} body
     * @returns {Promise<{ status: number, body: object }>}
     */
    async connect(body) {
      if (fromSettings) {
        return { status: 409, body: { error: 'The UniFi console is set with the plugin\'s settings (UNIFI_URL), so it cannot be changed here.' } };
      }

      /** @type {string[]} */
      const problems = [];
      const typedUrl = typeof body?.url === 'string' ? body.url.trim().slice(0, 200) : '';
      if (!typedUrl) problems.push('Type the address of your UniFi console, for example https://192.168.1.1.');
      const url = typedUrl ? validateUnifiUrl(typedUrl, problems) : undefined;
      const username = typeof body?.username === 'string' ? body.username.trim().slice(0, 100) : '';
      if (!username) problems.push('Type the user name of the UniFi account made for this plugin.');
      const kind = body?.kind === 'classic' ? 'classic' : 'unifi-os';
      const site = typeof body?.site === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(body.site) ? body.site : 'default';

      const saved = connections.load();
      const typed = typeof body?.password === 'string' ? body.password.slice(0, 200) : '';
      // Left empty, the password already saved is kept, but only for the same console and account.
      const password = typed || (saved && saved.url === url && saved.username === username ? saved.password.reveal() : '');
      if (!password) problems.push('Type the password of that account.');

      /** @type {string | null} */
      let fingerprint = null;
      if (typeof body?.trustFingerprint === 'string' && body.trustFingerprint) {
        const given = body.trustFingerprint.toUpperCase();
        if (!FINGERPRINT.test(given)) problems.push('That is not a certificate fingerprint.');
        else fingerprint = given;
      } else if (saved && saved.url === url) {
        fingerprint = saved.fingerprint;
      }

      if (problems.length > 0 || !url) return { status: 400, body: { error: problems.join(' ') } };

      /** @type {import('./connection.js').Connection} */
      const connection = { url, username, password: new Secret(password), site, kind, fingerprint };
      const candidate = make(connection);

      let devices = 0;
      try {
        await candidate.check();
        devices = (await candidate.clients()).length;
      } catch (error) {
        await candidate.close().catch(() => {});
        if (error instanceof UnifiError && error.kind === 'tls') {
          const seen = error.fingerprint ?? await probe(new URL(url)).catch(() => null);
          return {
            status: 409,
            body: {
              needsTrust: true,
              fingerprint: seen,
              error: fingerprint
                ? 'The console presented a different certificate from the one you confirmed before.'
                : 'Your console uses a certificate of its own. Check that this is your console, then confirm it.',
            },
          };
        }
        return { status: error instanceof UnifiError && error.kind === 'auth' ? 400 : 502, body: { error: error instanceof Error ? error.message : 'Could not reach the console.' } };
      }

      connections.save(connection);
      await unifi.use(candidate);
      log.info(`UniFi console set up on the settings page: ${url}, ${devices} devices known.`);
      onConnected();
      return { status: 200, body: { connected: true, devices } };
    },
  };
}
