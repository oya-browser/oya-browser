# Oya Browser for Orca

Agents you run in [Orca](https://orca.dev) open, read and act on pages in the Oya Browser on this
computer. Each agent works in its own tab, and you can take control at any time.

## Requirement

The [Oya Browser](https://oyabrowser.com) desktop app (macOS or Windows), installed and running on
this computer. The plugin connects to it at `http://127.0.0.1:47321/mcp`; nothing leaves your machine.

## Sign in

1. Install the plugin in Orca. Under Settings → MCP servers → From plugins, `oya-browser` reads
   **Needs sign-in**.
2. Choose sign in. Orca opens a browser tab.
3. Switch to the Oya Browser window and click **Connect**.

The app name in that dialog is what the app calls itself; Oya cannot check it. Connect only when you
started the sign-in yourself.

## If Oya is not running

Orca shows a connection error. Open Oya Browser, then refresh the server in Orca.

## Disconnect

Remove or disable the plugin in Orca. Revoking one app alone is not available yet.

## Publishing (maintainers)

Orca's community catalog lists a plugin whose `orca-plugin.json` is at the root of a public GitHub
repository. Copy this folder to that repository, run `orca plugin validate .`, tag the commit
`v<version>` to match the manifest, and add the repository topic `orca-plugin`. The version here is
the plugin's own: bump it only when this folder changes.
