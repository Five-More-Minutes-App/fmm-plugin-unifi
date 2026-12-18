// @ts-check
//
// The UniFi console, when it is set up on the settings page instead of with settings. That is how it is done on the Home
// Hub, where a parent never sees a command line: the page asks for the address, the account and its password, checks
// them, and asks the parent to confirm the console's certificate before anything is sent to it.
//
// What the page saves is one small file next to the plugin's state, written atomically and readable only by the account
// that runs the plugin. The password is in it, because the plugin has to sign in again after every restart; it never
// leaves the plugin's own volume, and the page never shows it again.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Secret } from './secret.js';
import { UnifiError } from './unifi.js';

/**
 * @typedef {object} Connection
 * @property {string} url           the console's origin, https://...
 * @property {string} username
 * @property {Secret} password
 * @property {string} site
 * @property {'unifi-os' | 'classic'} kind
 * @property {string | null} fingerprint  the certificate the parent confirmed; null when the console's is trusted as usual
 */

export class ConnectionStore {
  #file;

  /** @param {string} directory */
  constructor(directory) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    this.#file = join(directory, 'unifi-connection.json');
  }

  /** @returns {Connection | null} */
  load() {
    if (!existsSync(this.#file)) return null;
    try {
      const raw = JSON.parse(readFileSync(this.#file, 'utf8'));
      if (typeof raw?.url !== 'string' || typeof raw?.username !== 'string' || typeof raw?.password !== 'string') return null;
      return {
        url: raw.url,
        username: raw.username,
        password: new Secret(raw.password),
        site: typeof raw.site === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(raw.site) ? raw.site : 'default',
        kind: raw.kind === 'classic' ? 'classic' : 'unifi-os',
        fingerprint: typeof raw.fingerprint === 'string' ? raw.fingerprint : null,
      };
    } catch {
      return null;
    }
  }

  /** @param {Connection} connection */
  save(connection) {
    const temp = `${this.#file}.tmp`;
    writeFileSync(temp, JSON.stringify({
      version: 1,
      url: connection.url,
      username: connection.username,
      password: connection.password.reveal(),
      site: connection.site,
      kind: connection.kind,
      fingerprint: connection.fingerprint,
    }), { mode: 0o600 });
    renameSync(temp, this.#file);
  }
}

/**
 * Stands in for the UniFi client the rest of the plugin talks to, so the console can be set up, or changed, while the
 * plugin runs. Until it is set up every call fails the way an unreachable console does, which the blocker already treats
 * as "nothing to do yet, and never leave anyone blocked".
 */
export class SwitchableUniFi {
  /** @type {import('./unifi.js').UniFi | null} */
  #current = null;

  /** @param {import('./unifi.js').UniFi | null} [initial] */
  constructor(initial = null) {
    this.#current = initial;
  }

  get configured() {
    return this.#current !== null;
  }

  /** @param {import('./unifi.js').UniFi} next */
  async use(next) {
    const previous = this.#current;
    this.#current = next;
    await previous?.close();
  }

  #inner() {
    if (!this.#current) throw new UnifiError('unexpected', 'The UniFi console is not set up yet. Open the settings page and connect it.');
    return this.#current;
  }

  async check() { return await this.#inner().check(); }
  async clients() { return await this.#inner().clients(); }
  /** @param {string[]} macs */
  async blocked(macs) { return await this.#inner().blocked(macs); }
  /** @param {string} mac */
  async block(mac) { return await this.#inner().block(mac); }
  /** @param {string} mac */
  async unblock(mac) { return await this.#inner().unblock(mac); }
  async close() { await this.#current?.close(); }
}
