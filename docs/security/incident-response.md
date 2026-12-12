# Incident Response Plan

*Company: Afribioanalytics. Contact: confilifebio@gmail.com. Effective 11 December 2026.*

## Definitions
A **security incident** is any event that compromises or threatens the confidentiality, integrity or
availability of the service, including exposure of credentials, unauthorised access to hosting or
Marketplace accounts, a vulnerability being exploited, or a dependency compromise.

## Severity
| Level | Example | Target response |
|---|---|---|
| S1 | Credentials or tokens exposed; active exploitation | Contain within 1 hour |
| S2 | Exploitable vulnerability found, no evidence of abuse | Fix or mitigate within 72 hours |
| S3 | Hardening gap, misconfiguration without exposure | Fix in next release |

## Process
1. **Detect**: reports to confilifebio@gmail.com, Railway alerts, Zoom notifications, dependency advisories.
2. **Triage** (owner: maintainer on duty): confirm, assign severity, open an incident note with a timeline.
3. **Contain**: rotate the affected secret (Zoom client secret, Secret Token, Railway token);
   redeploy; if needed unlist the app or disable the install route by removing ZOOM_CLIENT_ID.
4. **Eradicate and recover**: fix root cause, redeploy, verify with tests and a ZAP baseline scan.
5. **Notify**: affected Zoom account admins and Zoom Marketplace (via the developer support channel)
   within 72 hours of confirming an incident that affects user data. Because the service stores no
   personal data, most incidents are limited to credential exposure.
6. **Review**: post-incident write-up within 7 days; actions tracked to completion and reflected in
   the SSDLC checklist.

## Contacts
- Primary: [name], confilifebio@gmail.com, [phone if any]
- Hosting: Railway support
- Platform: Zoom Developer Support
