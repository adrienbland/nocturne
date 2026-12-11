# Privacy & Public Repository Hygiene

Nocturne is designed to be **100% public-repo safe** while still powering a deeply personalized private homelab.

## Golden Rules

1. **Zero Personal Data in Tracked Files:**
   * Never hardcode private/VPN IP addresses, personal domains, usernames, `/home/<user>` paths, school/employer names, or private server names in source code or docs.
   * Keep all personal configuration in `.env` and `config.local.json` (both ignored by `.gitignore`).
2. **No-Reply Git Identity:**
   * Configure a GitHub `noreply` email in the local repository (`git config user.email "<id>+<username>@users.noreply.github.com"`) so personal or academic emails never appear in commit history.
3. **Automated Pre-Commit Guard:**
   * `scripts/check-privacy.sh` runs from the versioned hook `.githooks/pre-commit` (enable once per clone: `git config core.hooksPath .githooks`).
   * It scans the **staged** content and blocks private/CGNAT/VPN IPs, personal e-mails (GitHub `noreply` allowed), Discord webhook URLs, GitHub/OpenAI/Pterodactyl tokens, private keys, password hashes and hardcoded `/home/<user>/` paths.
   * Put your own names, school, employer, domains and server names in a local `.privacy-blocklist` file (one term per line, ignored by Git): commits containing them are blocked, and the list itself never becomes public.
   * You can also audit the entire tracked repository at any time:

```bash
pnpm check:privacy -- --all
```
