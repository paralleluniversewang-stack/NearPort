# NearPort

**Send files and text between a Windows PC and a phone on the same Wi-Fi.** Scan once with the phone camera, compare six digits and allow the connection on the PC. The phone uses its browser. No account, mobile app or cloud relay is required.

[Quick start](docs/Quickstart.en.txt) · [简体中文](docs/Quickstart.zh-CN.txt) · [Security model](SECURITY.md) · [中文安全说明](docs/Security.zh-CN.md)

![A sailboat and an envelope cross from a laptop to a phone](docs/nearport.svg)

> **Use the default QR flow on trusted private Wi-Fi only.** File contents, names, text and previews are encrypted. The PC serves the initial browser code over HTTP. An active network attacker could replace that code. For stronger protection, use a [separately trusted receiver](SECURITY.md#what-to-trust).

## Your first transfer

1. On Windows 10 or 11 x64, extract `NearPort-2.1.0-Windows-x64.zip` and open **NearPort.exe**. The portable build includes .NET. If Windows needs WebView2, install the [Evergreen Runtime from Microsoft](https://developer.microsoft.com/en-us/microsoft-edge/webview2/#download-section).
2. Connect both devices to the same private network. Drop a file on NearPort and click **Send by QR**. Scan the QR with the phone camera and open the link in the system browser.
3. Check that all six digits match, then click **Codes match · Allow** on the PC. The digits are for comparison. You never type them.
4. Preview or download the file on the phone. Click **Disconnect** when finished.

**Want to try it without a phone?** Leave the outbox empty and click **Try it here**. Open the seaside postcard, add a postmark and try sending a note back. The demo uses loopback only.

The interface starts in English or Simplified Chinese according to the device language. The control at the top of either screen switches languages without creating a new pairing. The PC and phone can use different languages.

## What you can do

| Task | How |
| --- | --- |
| Send photos back to Windows | Click **Connect**, scan, tap **Send to PC**, then accept the file list on the desktop. **Inbox** opens the destination. |
| Move a screenshot or note | Paste with **Ctrl+V** on Windows, or choose **Write text** and add it to the outbox. |
| Show a website on a phone | Add an HTML file, a published folder or a ZIP. Use **Find assets** for local references. Open the page on the phone without unpacking it. |
| Update a preview | Save the original, then refresh the item under **Sharing**. The phone reloads the open preview. |
| Share a short public link offline | **Plain QR** puts up to 720 bytes directly in a QR code. Anyone who sees it can read it. Use **Send by QR** for encrypted text. |

One phone connects at a time. Incoming batches allow up to 100 files, 4 GB per file and 8 GB total. Browser memory, storage and background restrictions affect practical limits. Keep the page open during a transfer. Reloading the tab clears its session keys. Disconnect on the PC and scan again.

Downloaded copies remain on the receiving device. Network addresses, timing and approximate sizes are visible. The preview sandbox limits scripts and external resources. Only open files you trust. The Windows package is unsigned. Verify its SHA-256 against a trusted copy of the checksum.

## Build from source

Use **64-bit Windows**, **PowerShell 7**, **Node.js 22 or later** with npm, and the WebView2 Runtime. The visual checks and quick-start artwork use Microsoft Edge. Use a short local checkout path.

```powershell
git clone https://github.com/paralleluniversewang-stack/NearPort.git
Set-Location NearPort
.\tools\bootstrap.ps1
.\tools\build.ps1 -Publish
```

The executable is `build\Ship\NearPort.exe`. The bootstrap installs the pinned .NET 10 SDK and WebView2 SDK in the checkout, restores locked Node and NuGet dependencies, and checks the encryption libraries. It needs network access the first time. Use `.\tools\bootstrap.ps1 -Offline` after the dependencies are cached. No machine-wide SDK install is required.

## Verify a build

```powershell
npm run check:ui
.\tools\build.ps1 -Probe
.\tools\test-suite.ps1
.\tools\build.ps1 -Publish
.\tools\test-exe.ps1
node .\tools\poster.cjs
node .\tools\audit.cjs
```

Run the GUI tests in an interactive Windows session. The probe uses synthetic files, isolated profiles and loopback sockets. The test suite decodes actual desktop QR images, checks mixed-language sessions, compares transferred bytes, verifies approval and expiry, and rejects tampered, truncated or replayed records. The HTTPS test uses an in-memory page. Physical phones, router isolation and real HTTPS deployments need separate testing.

To package the tested executable, run the following in order. The packaging script refuses to overwrite an existing version.

```powershell
.\tools\release.ps1
.\tools\test-exe.ps1 -FromZip
.\tools\test-release.ps1
```

Results are written to `dist\2.1.0`. The ZIP contains the executable, two illustrated quick starts, both text guides and third-party notices. The optional offline receiver is embedded in the executable. Export it from **Security**.

## Project layout

- [Windows host](src/host) — WebView2, local listener, session approval, files and native crypto.
- [Interface](src/ui) — desktop and browser views, language controls, receiver, encrypted requests and preview sandbox.
- [Tests](qa) — synthetic loopback and Windows release checks.
- [Build tools](tools) — pinned dependencies, embedding, packaging and artifact verification.

NearPort uses libsodium for cryptographic operations. The application protocol has not received an independent security audit. See [SECURITY.md](SECURITY.md) before transferring sensitive material.
