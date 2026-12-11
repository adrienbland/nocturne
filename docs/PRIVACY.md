# Privacy & Public Repository Hygiene

Nocturne is designed to be **100% public-repo safe** while still powering a deeply personalized private homelab.

## Golden Rules

1. **Zero Personal Data in Tracked Files:**
   * Never hardcode private/VPN IP addresses, personal domains, usernames, `/home/<user>` paths, school/employer names, or private server names in source code or docs.
   * Keep all personal configuration in `.env` and `config.local.json` (both ignored by `.gitignore`).
2. **No-Reply Git Identity:**
   * Configure a GitHub `noreply` email in the local repository (`git config user.email "<id>+<username>@users.noreply.github.com"`) so personal or academic emails never appear in commit history.
3. **Automated Pre-Commit Guard:**
   * `scripts/check-privacy.sh` is automatically invoked by `.git/hooks/pre-commit`.
   * It blocks commits matching private/CGNAT IPs, Discord webhook URLs, GitHub/OpenAI/Pterodactyl tokens, or hardcoded `/home/<user>/` paths.
   * You can also audit the entire tracked repository at any time:

```bash
pnpm check:privacy -- --all
```
