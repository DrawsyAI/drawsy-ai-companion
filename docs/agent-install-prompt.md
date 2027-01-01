# Install Drawsy Companion with your coding agent

Copy this prompt into a coding agent on the same computer as your browser:

```text
Install Drawsy Companion on this computer so Drawsy can connect to the coding harnesses I already use. Complete setup and verify the result.

- Use this computer's terminal. If this is a remote machine, container, or CI environment, stop and explain that Companion must run on my own computer.
- Check for Node.js 22 or later and npm or Bun. If a prerequisite is missing, report it before installing anything else.
- Do not install, update, sign in to, or change any coding harness. Do not change existing logins or read secrets.
- Check for an existing Companion. Do not stop an unknown process or another Companion to make installation work. For an existing CLI installation, check its status and disable startup before stopping it to update.
- With npm, run npm install --global --ignore-scripts @drawsy/companion@latest. With Bun, run bun add --global --ignore-scripts @drawsy/companion@latest. Use the package manager already present. Check that installation succeeds, then run drawsy-companion setup. With npm on Windows PowerShell, use npm.cmd and drawsy-companion.cmd.
- If I ask to run it only in the current terminal, use npx --yes --package @drawsy/companion@latest drawsy-companion serve instead. On Windows PowerShell, use npx.cmd. Keep the terminal open. Use a global installation for startup at sign-in, since npx cache files can be cleared.
- Verify drawsy-companion status reports running and startup enabled after setup. Verify http://127.0.0.1:3031/health reports ok=true. Report harness availability exactly as Companion reports it. Detection does not prove runtime compatibility or provider authentication.

Keep the final report short. State whether installation completed, the installed version if verified, the connection check, and harness availability. If it completed, tell me to visit https://drawsyai.com, sign in, open a canvas, and start AI chat. Otherwise name the blocker and next step.
```
