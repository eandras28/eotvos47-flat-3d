# Eötvös 47 flat planner

Serve this directory over HTTP. The app uses a local GLB and locally bundled Three.js.
Product reference links and product photos can still reach their original sites.

```sh
python3 -m http.server 8745 --bind 127.0.0.1
```

Open [the viewer](http://127.0.0.1:8745/). Drag to orbit, scroll to zoom, and use
the room menu to change the camera. In Walk inside, use WASD, arrows, or the
touch controls to move. Drag to look and press O near a door to operate it.

Daylight uses June 21 in Budapest (CEST). The terrace and bedroom facade
uses a nominal northwest bearing of 315°. The default view starts at 17:30,
and Play day starts the first playback before sunrise unless you scrub first.

The Existing flat layout uses the supplied plan and recent photos. Renovation plan
shows the catalog furniture. The version selector follows the focused room in
3D plan and your location in Walk inside. The Kitchen selector switches between
the galley and full-wall options, both with the island. Rooms with one version show Current plan.
Product cards, prices, and
candidate listings share the same catalog as the spreadsheet. Browser edits are
local to the serving origin. Export the current room filter or choose All rooms to
export the entire spreadsheet.

## Measurement sources

- The original drawing is included in `assets/floor-plan.jpg`. It supplies the room
  and opening dimensions where legible. The main bedroom and living room use
  4.05 × 3.04 m and 5.04 × 4.10 m clear dimensions. The 2.68 m ceiling comes
  from the previous project's measurement data.
- The previous app's embedded catalog supplies the item dimensions and budget.
  Its furniture envelopes are checked against the exported meshes. Finish
  quantities such as hallway flooring are catalog estimates rather than mesh
  dimensions. The row contains the original planned quantity.
- Recent interior photos informed materials, cabinetry, the windows and gas
  fixtures. Exact offsets that the plan does not resolve, existing fixture
  dimensions, and park and neighbor massing are approximate. The model is for
  planning and walkthroughs. Verify site dimensions before ordering fitted work.

## Rebuild the model

```sh
python3 build_model.py
```

Requires Python 3 and Node.js 18 or later. The generator uses Forma 0.4.6 via
npm. Set `FORMA_CLI` to an installed executable for an offline build. It writes
the named, millimetre-based Forma script, the browser GLB in metres, a top
preview, and the marker and hinge metadata. Strict export checks for watertight
manifold parts. A second check verifies the exported furniture envelopes,
including the instance transforms used by the GLB exporter.

The apartment and item cards render the same Forma furniture through Three.js.
The sectional uses lofted profiles for the seat modules, back cushions, rolled arms
and throw pillows, plus swept upholstery seams. The card adds its own studio
environment and filtered floor shadow. Both viewers use prefiltered environment
lighting, and upholstered materials use a physical fabric sheen.

Artwork texture: Joost Schmidt, *Bauhaus Exhibition 1923*, public-domain image from
[Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Joost_Schmidt_Bauhausausstellung_1923.jpg).
