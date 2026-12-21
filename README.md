# A Hole in the Sun

[Play in your browser](https://a-hole-in-the-sun.vercel.app/) · [Study the starling](https://a-hole-in-the-sun.vercel.app/#starling)

![Sunlight breaks through a flock of 6,144 starlings over a reflecting pool](docs/Opening.jpg)

Drag through the eclipse to let the sunlight in. Wait for the birds to close the gap, then click or tap the center. Look for the shape of the opening in the eye.

Built by Will Decker with GPT-6.3 Astra and later refined for Astra Worlds. Three.js renders the scene in WebGL 2. Python scripts in Blender generate the meshes, including the individual feathers. The browser animates the wings and draws the reflection in the iris.

| The reflection | The wingbeat |
| --- | --- |
| ![The eclipse in the starling’s iris](docs/Iris.jpg) | ![Overlapping tail coverts and flight feathers](docs/Overhead.jpg) |

## Explore the scene

- Move the pointer over the flock or drag through it. Click or tap the eclipse to dive. Press Escape to return.
- Scroll to zoom. Shift-drag or right-drag to orbit the basin, or hold **C** for the side view. On a touchscreen, drag with two fingers to orbit and pinch to zoom. **Home** restores the opening view.
- Press **S** to study the starling. **Space** pauses the wingbeat. Drag to orbit, then scroll or pinch to inspect the feathers.
- **B** cycles through beauty, clay and wireframe. **R** plays the 15-second reel. **M** toggles sound.

| The retaining walls and the causeway | The geometry of the wing feathers |
| --- | --- |
| ![A low view across the steps to the ring and red coat](docs/Basin.jpg) | ![The geometry of the wing feathers](docs/Wing-study.jpg) |

## Run locally

Use Node.js 22 and a modern WebGL 2 browser. The four GLB models are included, so Blender is optional.

```sh
npm ci
npm run dev
```

Run `npm run build` to create the static site in `dist/` and a standalone **A Hole in the Sun - Eye Cut.html** that works offline. Serve the contents of `dist/` at the root of your domain. The hosted build preloads the basin and flock, then streams the detailed bird as losslessly compressed geometry. An early tap waits for the model. The offline version embeds all four models.

## Inside the project

![The pullback from the eye](docs/Starling.jpg)

- [Flock simulation](src/murmuration.js) and [rendering](src/flock.js) handle 6,144 birds. The [gesture track](src/gesture.js) feeds the same simulation during the reel.
- The [terrace plan](src/terraces.js) sets the heights and turns of the retaining walls and stairs. [Rocky banks](src/shore.js) follow their bends. A [height map](src/waterline.js) built once from the stonework anchors contact shadows and ripples to the waterline.
- [Starling](src/starling.js) contains the shoulder bend, feather shading and procedural iris. [Camera](src/camera.js) controls the cut from the sun to the eye.
- [Body](tools/starling.py) and [wings](tools/wings.py) generate the close-up geometry. To rebuild a model, create an `art/` directory and run its script in a fresh Blender 5.2 process, for example `blender -b --factory-startup -P tools/wings.py`. This overwrites the corresponding GLB.
- [Audio](src/sound.js) uses Web Audio. With Chrome and FFmpeg installed, `npm run reel -- --quick` renders a smaller movie after the build.

## Checks

After building, run `npm test` for camera clearance and Chrome interaction checks. Run `node tools/check-dive.mjs` for drag versus tap behavior, or `node tools/benchmark.mjs` for three fresh Chrome sessions at a simulated 10 Mbps with 60 ms latency. The benchmark clicks immediately and reports both time to interactive flock and time to dive from navigation.

[Three.js license notice](NOTICE.txt)
