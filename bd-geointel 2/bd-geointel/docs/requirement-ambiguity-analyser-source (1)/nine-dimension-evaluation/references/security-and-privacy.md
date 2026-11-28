# Security and Privacy (Dimension 7)
Read-only analysis. Never run exploits, destructive commands, or untrusted code; describe the attack path. Redact secrets in reports (type + location only).

## Checklist
- **Secrets**: keys, tokens, passwords, private keys, connection strings in code, config, examples, logs.
- **Sensitive data**: PII/PHI/financial data in prompts, fixtures, test data, logs; retention and logging.
- **Injection**: SQL, command, template, prompt injection; unsafe deserialization; path traversal; XSS; SSRF.
- **Auth/permissions**: missing authN/authZ, over-broad roles, `chmod 777`, wildcard IAM, running as root.
- **Unsafe commands**: `rm -rf`, `curl | sh`, disabled TLS verification, `eval/exec` on input.
- **Dependencies**: unpinned, abandoned, known-vulnerable; verify the package exists (hallucinated or typosquatted names).
- **Threat model**: assets, trust boundaries, abuse cases (STRIDE).
- **AI-specific**: prompt injection via retrieved content, tool over-permissioning, data sent to third parties.
- **Performance tests**: load against production, real user data, credentials in scripts.

## Severity hints
Live secret / RCE / auth bypass = Critical. Exploitable injection behind auth = High. Missing rate limit, verbose errors = Medium. Hardening gap = Low. Clearly labeled dummy test values are not findings.
