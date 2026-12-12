# Logic Bench

Logic Bench is a browser-based digital logic simulator and wiring diagram generator for students building breadboard circuits. It displays circuits across two virtual breadboards so you can test inputs and follow signals before wiring the physical components.

Start with the 4-bit adder/subtractor, 2-bit ALU, or controller and datapath preset, or paste an assignment pinout to generate your own circuit. Toggle switches to see outputs update, click a wire or resistor to trace its connection, and look up IC pins in the searchable parts library. Export diagrams as PNG or SVG, or save an editable JSON file to reopen later.

## Screenshots

### Circuit workbench

The 4-bit adder/subtractor preset shows the two breadboards, live signals, and 7-segment display.

![Logic Bench workbench showing the adder circuit, switches, and live 7-segment output](docs/screenshots/workbench.png)

### Parts and pinouts

The searchable parts library includes pin tables for the ICs used in the presets.

![Logic Bench parts library with the CD4511B pinout expanded](docs/screenshots/parts-library.png)

## Multisim project files

Download these files and open them in NI Multisim 14.

- [Project 01 circuit](examples/multisim/Project_01-1.ms14?raw=true)
- [Project 01 — 512 combination tests](examples/multisim/Project_01_512%20combination%20Tests.ms14?raw=true)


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
