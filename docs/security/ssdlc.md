# Secure Software Development Lifecycle (SSDLC)

*Company: Afribioanalytics. Product: Speed Meet for Zoom. Owner: [name, role]. Effective 11 December 2026.*

## 1. Scope
Covers all code in the `meetgreet` repository: the Zoom App client, the NestJS server and the
build/deploy pipeline to Railway.

## 2. Lifecycle stages and controls
| Stage | Control |
|---|---|
| Requirements | Each feature is described before coding (README, ZOOM.md). Data handled by the feature is listed; the default is to process in the client and store nothing. |
| Design | Threat review for anything touching OAuth, webhooks, secrets or headers (see technical-design.md). Least privilege for Zoom scopes and SDK capabilities. |
| Implementation | TypeScript strict mode. No secrets in source; `.env` is git-ignored and `.env.example` documents variables. Framework escaping (React) and an explicit escape helper for server HTML. |
| Testing | Unit tests (Vitest) for scheduling, orchestration, OAuth context decryption and webhook signatures; browser end-to-end tests (Playwright) against a built server. Tests must pass before deploy. |
| Dependency management | Lockfiles committed; `npm audit` on every build; dependencies updated at least monthly or within 7 days of a high/critical advisory. |
| Static analysis | Semgrep (default rulesets) run before each release; findings triaged, high/critical fixed before deploy. |
| Dynamic analysis | OWASP ZAP baseline scan of the production URL before each release that changes server routes or headers. |
| Release | Deploy from the main branch via Railway CLI; each deploy is a commit with a descriptive message. Rollback by redeploying the previous Railway deployment. |
| Operations | Secrets live in Railway variables only; rotated on suspicion of exposure and after any shared-screen or chat exposure. Logs retained 30 days. |

## 3. Roles
A single maintainer currently performs development, review and operations. Changes to
authentication, webhook handling or security headers are self-reviewed against the checklist in
section 4 and recorded in the commit message.

## 4. Pre-release checklist
- [ ] Unit and e2e tests pass.
- [ ] `npm audit` shows no high/critical issues, or exceptions are recorded with a reason.
- [ ] Semgrep run; no unresolved high findings.
- [ ] Security headers present on `/zoom`, `/zoom/privacy`, `/zoom/terms`, `/zoom/support`, `/zoom/docs`.
- [ ] No new Zoom scopes or SDK capabilities without updating the Technical Design and Privacy Policy.
- [ ] Secrets unchanged in source (grep for client secret patterns).

## 5. Training and awareness
The maintainer reviews the OWASP Top 10 and Zoom's app security requirements annually and before
each Marketplace submission.
