# Atelier / アトリエ

Atelier is a local raster drawing studio. Sketch over a reference, paint with a pressure-sensitive pen, and keep the layers editable when you save. Run it in a browser or build the macOS desktop app for native ViewSonic pen input.

![Atelier showing an ink sketch of a leafy stem, with brush presets, color controls and layers alongside the canvas](docs/screenshot.png)

## Features

- Open a PNG or JPEG as a locked reference and draw on a separate Ink layer. Hide the reference to export just the line work.
- Combine raster layers, masks, blend modes and editable text. Use selections and filters on part of a drawing.
- Import brush tips and presets from Photoshop, GIMP, Krita, Procreate and MyPaint. The import dialog lists any settings Atelier had to approximate.
- Save layered work as an `.atelier` project, exchange layered PSDs, or export PNG, JPEG and WebP. Unsaved documents have local recovery snapshots.
- Switch between English, Japanese and bilingual controls. Canvas-only mode leaves the drawing area and pen-friendly view controls on screen.

## Requirements

For the browser studio, use npm and either Node.js 22.13+ on the 22.x line or Node.js 24 or newer. Git is needed to clone the repository. To build the macOS app, also install a current stable Rust toolchain and Xcode Command Line Tools.

## Quick start

Copy this repository’s clone URL from GitHub’s **Code** menu. Run the following in a shell, pasting the URL when prompted.

```sh
printf 'Repository clone URL: '
read -r atelier_url
git clone "$atelier_url" atelier
cd atelier
cp .env.example .env
npm ci
npm run dev
```

Open the local address printed by Vite, normally `http://127.0.0.1:5173`. A blank canvas is ready to draw on. All configuration values can stay empty for local drawing.

## Configuration

Set optional build and test settings in the root `.env` file. Exported shell or CI variables take precedence. Brush, language, pen and workspace preferences are available inside the running app under **Edit → Preferences**.

| Setting | Purpose | Example or value source |
| --- | --- | --- |
| `ATELIER_PUBLIC_REPOSITORY` | GitHub repository for Help, issues and release checks | `your-username/atelier` |
| `VITE_SENTRY_DSN` | Public reporting endpoint for builds that offer opt-in crash reporting | Public DSN from your Sentry project |
| `ATELIER_CHROMIUM` | Chromium executable used by browser tests and the profiler | `/opt/chromium/chrome` |
| `ATELIER_BRUSH_EXAMPLE` | Local brush pack for the import test | `./example.abr`, or leave blank for the generated fixture |
| `ATELIER_UPDATE_ENDPOINT` | HTTPS update manifest for signed desktop releases | `https://updates.example.com/latest.json` |
| `ATELIER_UPDATER_PUBLIC_KEY` | Public verification key included in the desktop build | Public half of the updater signing key pair |
| `TAURI_SIGNING_PRIVATE_KEY` | Signs updater artifacts | CI secret or path to the private key |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Unlocks an encrypted updater key | Signing secret from your credential store |
| `APPLE_SIGNING_IDENTITY` | Selects a macOS signing identity | Developer ID Application identity from your keychain |
| `APPLE_CERTIFICATE` | Supplies the signing certificate archive to CI | Base64-encoded certificate archive from your secret store |
| `APPLE_CERTIFICATE_PASSWORD` | Unlocks that archive | Archive password from your secret store |

## Your first sketch

1. Choose **File → Open** and select a PNG or JPEG. In Layers, lower the Reference opacity and leave Ink selected.
2. Press **B** to draw and **E** to erase. On a pressure-sensitive tablet, try the Ink preset with a light stroke and a firm stroke.
3. Choose **Save project** to keep the editable layers. Hide Reference, then choose **Export PNG** for a transparent copy of your line work.

The [drawing guide](#drawing-guide) covers custom brushes, shortcuts, pen buttons and recovery. You can also open it from **Help → User guide**.

## Build and deploy

For a production browser build and local preview, run these from the repository root.

```sh
npm run build
npx vite preview --host 127.0.0.1
```

Open the address printed by the preview server. To host the browser studio, copy `dist/` to a static web server. If that server listens on `127.0.0.1:8080`, point your domain at Caddy and replace the example hostname in this reverse-proxy configuration.

```caddyfile
studio.example.com {
	reverse_proxy 127.0.0.1:8080
}
```

On macOS, `npm run build:mac` builds the desktop bundle at `src-tauri/target/release/bundle/macos/Atelier.app`. The default local build uses ad-hoc signing. Distribution signing, notarization and a signed update feed require separate release credentials.

## Security

Keep `.env` local. Git ignores environment files, private key files and signing archives, and tracks the blank `.env.example`. Supply production signing credentials through a secret store. Vite exposes `VITE_` settings to browser code, so use that prefix only for public values such as the reporting DSN.

Crash reporting requires both a configured build and user opt-in. Recovery snapshots live in the current installation. Save a project file to keep a portable copy of your artwork.

## Project structure

| Path | Contents |
| --- | --- |
| `src/engine/` | Raster document, brushes, filters and rendering |
| `src/core/`, `src/input/` | Workspaces, undo history, preferences and pen input |
| `src/io/` | Project files, PSD, brush import, export and recovery |
| `src/ui/`, `src/i18n/` | Studio controls and language support |
| `src-tauri/` | Rust desktop shell, macOS pen adapter and packaging configuration |
| `scripts/`, `tests/` | Packaging, profiling and regression checks |

## Contributing

Issues and pull requests are welcome. For pen-input reports, include the operating system, tablet model, selected brush and steps to reproduce the behavior. Contributions are accepted under the project’s PolyForm Noncommercial License 1.0.0.

## License

Copyright (c) 2026 BotwinDOTTokyo LLC and Prof. M. Botwin. You may use, modify and share Atelier for purposes permitted by the **PolyForm Noncommercial License 1.0.0**, including personal study and hobby projects. Selling Atelier or using it commercially requires separate permission. Open an issue in this repository to ask about commercial use. [Full license and required notice](LICENSE)

## Drawing guide

### Layers, files and recovery

Choose **File → Open** for a reference image. The lock protects the reference pixels while you adjust visibility and opacity. Work on Ink above it. Undo reverses one stroke at a time. **Save project** writes a layered `.atelier` file with masks and editable text. **File → Export as** offers JPEG with a background color, WebP and layered PSD. PSD import reports approximations for features such as unsupported blend modes.

Recovery snapshots are local to this installation. The default interval is five minutes. Change it in Preferences. Export uses the document’s resolution and orientation even when the canvas view is zoomed or rotated.

### Importing brushes

Choose **Brush presets → Import brushes…**, then select one or more files. Atelier selects the first imported brush and keeps the library after restart. Matching names receive a numbered suffix. **Import details** explains skipped brushes and differences in rendering.

| Brush file | What carries over |
| --- | --- |
| Photoshop `.abr` | Sampled or computed tips, spacing and basic flow, opacity and size pressure |
| GIMP `.gbr`, `.gih`, `.vbr` | Bitmap tips, generated shapes and usable image-hose frames |
| Krita `.kpp`, `.bundle` | Generated paintbrush tips and basic settings. Use a bundle for presets that reference separate tips. |
| Procreate `.brush`, `.brushset` | Embedded shape, name, inversion and spacing when available |
| MyPaint `.myb` | Basic shape, size, opacity and pressure settings |
| PNG, JPEG, WebP or ZIP | A raster tip or a collection of supported files. Transparent tips use alpha. For an opaque image, use a dark tip on white. |

A file can contain up to 512 tips and be up to 64 MiB. Tips fit within a 192 × 192 mask, so fine detail can soften on a large stamp. For Clip Studio Paint or Affinity packs, export a compatible tip image first.

### Tools and view

| Shortcut | Action |
| --- | --- |
| **B**, **E** | Brush or Eraser. Shift-tap with Brush to connect straight segments. |
| **M**, **L**, **W** | Marquee, Lasso or Wand selection. Use the Select menu to expand, feather or invert it. |
| **G**, **Shift+G** | Bucket fill or Gradient |
| **U**, **Shift+U** | Rectangle or Ellipse |
| **I**, **X** | Sample color or swap foreground and background. Hold Option while drawing to sample temporarily. |
| **T**, **V** | Create editable text or move a layer. Click existing text to edit it. |
| **⌘/Ctrl+T**, **C** | Free Transform or Crop. Enter applies a transform and Escape cancels it. |
| **Space**, **R** | Hold to pan or rotate the view. Double-click a corner rotation handle to straighten it. |
| **F11**, **Esc** | Enter canvas-only mode or return to the panels. The bottom slider and −/+ controls adjust zoom. |

Use the layer context menu for grouping, clipping, masks and merging. Select a layer’s mask to paint coverage; dark colors hide and light colors reveal. Select the layer name to resume painting artwork.

### Pen controls

Open **Help → Pen pressure test**. Draw a light-to-firm stroke and tap near each corner to check pressure and alignment. Use **Calibrate pen** with your normal writing pressure. Turn off **Pen pressure** in the brush options for a fixed-width line.

On the ViewSonic, hold the button nearest the nib and drag to draw a straight segment. Press the higher button to switch to the eraser and press it again to return to the previous tool. Change either assignment under **Edit → Preferences → Input**.
