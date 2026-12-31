# Filament Manager — Security Policy

## Supported Versions

This repository contains the development and testing environment
for Filament Manager. It is not the production application.

Security fixes are prioritized for the current development version.
Previous beta versions are not actively maintained.

## Reporting a Vulnerability

Please report suspected security vulnerabilities privately using
GitHub's private vulnerability reporting feature under the
Security and quality tab of this repository.

Do not disclose security vulnerabilities through public issues,
discussions, pull requests, or other public channels.

When submitting a report, please include:

- The affected application version.
- A description of the vulnerability.
- Steps to reproduce the issue safely.
- The potential security impact.
- Relevant screenshots or logs with sensitive information removed.

Never include passwords, authentication tokens, private inventory
data, backup files, or personal account information.

## Responsible Security Testing

Security testing must not:

- Access accounts or data without authorization.
- Modify or destroy another user's information.
- Disrupt application availability.
- Perform denial-of-service attacks.
- Attempt to compromise the production environment.

Use synthetic data and authorized test environments whenever possible.

## Vulnerability Handling

Reports will be reviewed as maintainer availability permits.
Confirmed vulnerabilities will be prioritized according to their
severity and potential impact.

Security fixes should be tested before production deployment.
Specific response or resolution times are not guaranteed.

## Security Practices

The project aims to maintain:

- Secure authentication and access controls.
- Restricted API usage.
- Automated vulnerability and secret scanning.
- Input and backup validation.
- Secure backup and recovery procedures.
- Controlled dependency updates.
- Separation of test and production environments.

Security is an ongoing development requirement.

Automated scanning and security controls reduce risk but do not
guarantee that the application is free of vulnerabilities.

Thank you for helping keep Filament Manager secure.
