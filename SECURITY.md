## Security

- No API keys, tokens, or credentials are embedded in this repository.
- STRIX is local-first: notes are stored in the vault folder you choose.
- The optional `server/` is a local/self-hosted prototype for sync/collaboration. Do not expose it publicly without adding authentication, TLS, validation, and access controls.
- Plugins are local JavaScript files loaded from your vault (`.strix/plugins`). Treat plugins as trusted code only.
- If you discover a security issue, please avoid posting secrets in public issues and report it privately to the maintainer.
