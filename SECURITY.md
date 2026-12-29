# Security model

[中文安全说明](docs/Security.zh-CN.md) · [Quick start](README.md)

NearPort encrypts transfer data between a Windows process and a browser tab. The client code, the two devices and the QR invitation must be trustworthy. The default flow sends the initial page over HTTP. **Use it on a trusted private network only.**

## What to trust

| Mode | What the phone opens | Trust assumptions |
| --- | --- | --- |
| Send by QR | A page served by the Windows app | Trust the LAN to deliver the original page and JavaScript. Passive observers see traffic metadata. An active attacker who changes the page could see the content and keys. |
| Offline receiver | An exported file copied by a separate trusted channel | Verify the file source and integrity first. Open it locally and scan the invitation from inside the receiver. |
| Your HTTPS site | The unmodified receiver hosted on a dedicated HTTPS origin you control | Trust the site, DNS and certificate chain, the deployment and the browser. Verify the origin before allowing local network access. |
| Plain QR | The text or link itself | No confidentiality. Anyone who sees the code can read it. |

Comparing digits helps the operator recognize the intended session. It cannot prove that the browser received honest code. The [W3C security considerations](https://www.w3.org/TR/webcrypto-1/#security-considerations) discuss script injection by network intermediaries.

## What happens after a scan

1. Windows creates a fresh ephemeral key pair and a 20-byte random invitation. The QR link carries the 32-byte PC public key and the invitation in its [URL fragment](https://www.rfc-editor.org/rfc/rfc3986#section-3.5). The browser normally omits the fragment from the HTTP request. The page attempts to clear it from the address bar. QR readers, extensions and browser history may retain a copy. Treat the entire invitation as a secret.
2. A fresh browser key pair and the PC key establish directional session keys with libsodium [crypto_kx](https://doc.libsodium.org/key_exchange). [crypto_kdf](https://doc.libsodium.org/key_derivation) separates request, response and verification uses. Each endpoint computes its own six-digit display. Both displays must agree before the operator approves the device. One peer is allowed per session.
3. The receiver sends encrypted requests to `POST /channel`. The command, IDs, names, content and acknowledgments are inside the authenticated payload. Requests use [XChaCha20-Poly1305](https://doc.libsodium.org/secret-key_cryptography/aead/chacha20-poly1305/xchacha20poly1305_construction) with 24-byte random nonces. The PC tracks accepted nonces for the active peer and rejects repeats. The per-session limit is 131,072 requests.
4. Each response uses an independent [secretstream](https://doc.libsodium.org/secret-key_cryptography/secretstream). Associated data binds records to the request nonce. The receiver checks the final tag, declared length and end of the stream before reporting success. Control data is padded in 4 KiB units and bulk data in 64 KiB units.
5. Requests for approval expire after 90 seconds. Denial, expiry and a new QR invalidate the old invitation. Session keys are kept in memory. Refreshing the page requires a new pairing. A session lasts at most three hours. Clearing key buffers cannot rule out copies in runtime memory, swap or crash dumps.

## Hosting a receiver

1. Before connecting, choose **Security → Export receiver**. Copy the file to a dedicated HTTPS origin you control. Serve the exact exported bytes as UTF-8 HTML. Compare the deployed file's SHA-256 digest with the export. A valid certificate authenticates a site, but the site's scripts still have access to the invitation and plaintext.
2. Avoid redirects, analytics, script injection, third-party resources and sharing the origin with unrelated applications. Recommended headers include `Referrer-Policy: no-referrer`, `Cache-Control: no-store` and `X-Frame-Options: DENY`. Use a dedicated origin where local access is compatible with your security settings.
3. In **Security → Use your own HTTPS site**, enter the final HTTPS URL without credentials, query or fragment. NearPort validates the URL format. You are responsible for verifying the site, certificate and contents. The selection resets when the desktop app closes.
4. Scan and verify the domain before accepting a local network prompt. The receiver fetches transfer data directly from the PC. The web server can still observe the page visit. The browser may block cross-origin access to private IPs. See [Chrome's local network access guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access). Keep browser protections enabled.

With either independent receiver, the PC does not serve the client page or scripts. On the LAN it only accepts the encrypted channel. Browser origin checks supplement the invitation and key checks.

## Limits and reporting

- The app binds to a selected private IPv4 address on a temporary port and restricts callers to the same subnet. Do not expose it using port forwarding. The built-in demo binds to loopback.
- Observers may still see IP addresses, HTTP headers, timing, direction, frequency and approximate sizes. Padding does not provide anonymity or prevent traffic analysis.
- This is transfer protection. Both endpoints have the plaintext. Temporary files, downloaded files, clipboard, browser storage and backups are outside the channel. Withdrawal stops future access and cannot erase copies.
- Website previews have a restricted sandbox. Only preview trusted files. The browser may need substantial memory to download large files.
- The Windows binary is unsigned. Compare SHA-256 over an independent trusted channel. No independent security audit has been performed.
- Testing covers Windows loopback with WebView2, mobile-sized Edge contexts and a simulated HTTPS origin. It does not establish real phone, Wi-Fi or hosted deployment compatibility.

Report suspected security issues privately to the repository owner. Use synthetic examples. Never post live invitations, QR images, session keys, tokens or personal files in issues.
