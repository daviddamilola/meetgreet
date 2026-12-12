# Information Security Policy

*Company: Afribioanalytics. Effective 11 December 2026. Review: annually.*

## Purpose
Protect the confidentiality, integrity and availability of the Speed Meet for Zoom service and the
limited data it handles.

## Principles
1. **Data minimisation.** The service stores no personal data. Participant information is processed
   only inside the host's Zoom client.
2. **Least privilege.** Zoom scopes and SDK capabilities are limited to what the feature needs. Hosting
   and Marketplace accounts use strong unique passwords and multi-factor authentication.
3. **Secure by default.** TLS everywhere, OWASP security headers, CSRF-protected OAuth, signed webhooks.
4. **Secrets management.** Client secrets and tokens are held only in Railway environment variables.
   They are never committed, logged or pasted into shared documents. Rotation within 24 hours of any
   suspected exposure.
5. **Change control.** All changes go through version control with tests; see ssdlc.md.
6. **Logging.** Operational logs are kept 30 days and contain no participant names.
7. **Third parties.** Railway (hosting) and Zoom (platform) are the only processors. Their security
   pages are reviewed annually.

## Access control
- Production access (Railway, GitHub, Zoom Marketplace developer account) is limited to named
  maintainers and reviewed quarterly; access is removed within one business day of a role change.

## Acceptable use
Maintainers use the production environment only for operating the service. No production data is
copied to personal devices (there is none to copy).

## Compliance
This policy, the SSDLC, the incident response plan and the vulnerability management procedure
together form the security programme. Deviations are recorded with a reason and an owner.
