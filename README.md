# Codex Usage

A GNOME Shell extension that shows the remaining Codex usage percentage in the top bar.

## Features

- Refresh interval from 1 to 60 minutes
- Optional icon
- Left, center, or right panel placement
- ChatGPT/GPT logo, Activity, Terminal, Science, and Star icons
- Refresh and open Codex actions in the indicator menu
- Preferences action directly in the indicator menu
- Wayland-friendly implementation hot reload for development

## Requirements

- GNOME Shell 50
- The ChatGPT desktop app with its Codex app-server resource installed

## Build and install

From this repository:

```sh
gnome-extensions pack --force \
  --extra-source=codex-usage-helper \
  --extra-source=codex-usage-impl.js \
  --schema=schemas/org.gnome.shell.extensions.codex-usage.gschema.xml \
  --out-dir=/tmp \
  .
gnome-extensions install --force /tmp/codex-usage@local.shell-extension.zip
gnome-extensions enable codex-usage@local
```

The first local install may require starting a new GNOME session so Shell discovers the extension. Once loaded, edits to `codex-usage-impl.js` are detected automatically without logging out.

Click the indicator and choose **Preferences** to configure it.
