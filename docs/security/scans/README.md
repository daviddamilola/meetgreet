# Scan results (11 December 2026)

- **SAST:** Semgrep 1.x, rulesets p/typescript, p/javascript, p/owasp-top-ten, p/nodejs. 88 rules, 70 files, **0 findings** (`semgrep.txt`, `semgrep.json`).
- **DAST:** OWASP ZAP baseline (ghcr.io/zaproxy/zaproxy:stable) against a production build. **0 failures, 5 warnings, 63 passes** (`zap-report.html`, `zap-report.json`).
  Accepted warnings: Non-Storable Content (Cache-Control: no-store is deliberate for HTML/API), CSP wildcard (`wss:` for same-origin websockets), Modern Web Application (informational), Sub Resource Integrity (Google Fonts stylesheet cannot carry a hash), Cross-Origin-Embedder-Policy (would block the fonts; app loads no cross-origin scripts other than appssdk.zoom.us).
- **Dependencies:** `npm audit --omit=dev` on server and client: 0 vulnerabilities after upgrading to NestJS 11.
