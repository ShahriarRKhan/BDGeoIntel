# Manual Test Evidence

Store evidence here only when it is safe and approved to keep. Evidence files are ignored by Git by default through this folder's `.gitignore`.

## Naming

Use a run and case identifier, for example:

```text
RUN-20261203-01_TC-UPLOAD-004_01.png
RUN-20261203-01_TC-UPLOAD-004_02.txt
```

Reference each evidence file from the relevant row in the run record.

## Capture guidelines

- Prefer a focused screenshot of the relevant UI state or a sanitized response excerpt.
- Capture enough context to identify the test case and outcome, but do not expose passwords, tokens, cookies, API keys, private storage paths, or unrelated user data.
- For upload/extraction errors, capture the visible error and status. Redact account email addresses if not required to reproduce the issue.
- Do not save raw uploaded documents or extracted private content as evidence unless explicitly approved for the disposable test environment.
- Do not commit evidence to the repository unless the project owner approves it and confirms it contains no sensitive information.
- Delete evidence that contains credentials or sensitive data; do not merely mark it as redacted in the run record.
