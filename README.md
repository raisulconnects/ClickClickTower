# Click Click Tower

A colourful 3D stacking game for the browser. Drop each block carefully onto the one below: whatever hangs over the edge gets sliced off, and the next block is only as big as what's left. Miss completely and the run is over.

![Fever mode at golden hour, glass blocks among the stars, and the end screen](docs/screenshots.jpg)

## How to play

Click, tap, or press Space or Enter to drop the block.

- **Perfect drops** snap into place and play a rising melody. From the 5th in a row, your block grows back a little each time.
- **Fever** starts at 7 perfects in a row and doubles your points. Each further perfect refills its 8-second timer.
- **The sky changes as you climb:** Sunrise, Above the clouds (15 blocks), Golden hour (32), Dusk (50), Among the stars (70) and Aurora (100).
- **Block styles** unlock with your tallest tower: Satin (from the start), Candy (10), Terrazzo (25), Marble (40), Glass (60) and Metal (90).

Your best score, tallest tower and settings are saved in the browser.

## Run it

You need a recent version of [Node.js](https://nodejs.org) (developed on Node 24).

```
npm install
npm run dev
```

Then open the address it prints.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the development server |
| `npm test` | Tests the game rules |
| `npm run build` | Builds the game into `dist/` |
| `npm run preview` | Serves the built game locally |

## Code

| File | What's in it |
| --- | --- |
| `src/core.js` | Game rules: slicing, perfects, growth, speed. Start here to tune difficulty |
| `src/main.js` | Game loop, input, camera and interface |
| `src/blocks.js` | Block colours, textures and unlockable styles |
| `src/world.js` | Sky, island, clouds, balloons and planets |
| `src/effects.js` | Falling pieces, glow rings and sparks |
| `src/audio.js` | Sound effects and music playlist |

Built with [three.js](https://threejs.org) and [Vite](https://vite.dev).

## Credits

The music is public domain (CC0) from OpenGameArt. See [CREDITS.md](CREDITS.md) for the tracks and artists.
