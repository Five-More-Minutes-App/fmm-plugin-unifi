# Changelog

## 1.1.0

Runs on the Five More Minutes Home Hub, set up entirely from the settings page.

- On the Hub (`FMM_HUB_SECRET` set by the Hub) the Hub signs the parent in: no `ADMIN_TOKEN`, and the page accepts only
  requests the Hub let through.
- The UniFi console can be set up on the settings page: address, account, password, and the parent's own confirmation of
  the console's certificate, which is then pinned. Nothing is sent to an unconfirmed certificate. `UNIFI_URL` and friends
  still work, and win when set.
- The console connection goes through `HTTPS_PROXY` with CONNECT when one is set (the Hub's proxy is a plugin's only way
  out); the certificate is still checked end to end. Five More Minutes itself is reached through it too
  (`NODE_USE_ENV_PROXY=1`).

## 1.0.0

First release.

- Blocks chosen devices on a UniFi network while Five More Minutes has the computer locked, or whenever no timer is running.
- Settings page (English and Swedish) protected by an admin token.
- Certificate pinning, CA file or (named-insecure) unchecked TLS for the UniFi console.
- Lets everything back online when anything goes wrong, when stopped, and with `--release`.
- `--check` diagnoses the whole setup without changing anything.
