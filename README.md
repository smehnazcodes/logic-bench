# Logic Bench

Logic Bench is a browser-based circuit simulator and wiring diagram generator. Explore the adder/subtractor, ALU, or controller presets, trace connections, and export diagrams as PNG, SVG, or JSON.

## Screenshots

### Circuit workbench

The 4-bit adder/subtractor preset shows the two breadboards, live signals, and 7-segment display.

![Logic Bench workbench showing the adder circuit, switches, and live 7-segment output](docs/screenshots/workbench.png)

### Parts and pinouts

The searchable parts library includes pin tables for the ICs used in the presets.

![Logic Bench parts library with the CD4511B pinout expanded](docs/screenshots/parts-library.png)

## Project layout

| Path | Purpose |
| --- | --- |
| `index.html` | Page structure and simulator controls |
| `assets/styles.css` | Responsive layout and visual styles |
| `assets/chip-traces.svg` | Circuit artwork |
| `js/circuit.js` | Part models, presets, and logic simulation |
| `js/assignments.js` | Assignment and JSON import, plus the built-in example |
| `js/app.js` | Schematic renderer, wire tracing, and interface controls |

## Run locally

Open a terminal in this folder and start a static server with Python.

```powershell
python -m http.server 8000
```

Open `http://localhost:8000/` in your browser. A local server lets the browser load the JavaScript modules.

## Publish on GitHub Pages

1. Create a public repository named `logic-bench`.
2. Upload the contents of this folder. Keep `index.html`, `assets/`, and `js/` at the repository root.
3. Open **Settings → Pages** and set **Source** to **Deploy from a branch**. Choose **main** and **/(root)**, then save.
4. After the deployment finishes, share the URL shown in **Settings → Pages**. [GitHub Pages setup guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
