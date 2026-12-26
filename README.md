# Click Click Arcade

Quick, colourful one-touch games on floating islands, made for the browser on desktop and phones. Swipe between islands and tap one to play.

**Play it: https://raisulconnects.github.io/ClickClickTower/**

![The island menu, Click Click Tower, Helix Drop and Merge Drop](docs/screenshots.jpg)

## The games

### Click Click Tower

Drop each block onto the one below. Whatever hangs over the edge gets sliced off, and the next block is only as big as what's left. Miss completely and the run is over.

- **Controls:** click, tap, Space or Enter.
- **Perfect drops** play a rising melody. From the 5th in a row, your block grows back a little each time.
- **Fever** starts at 7 perfects in a row and doubles your points for 8 seconds. Each further perfect refills the timer.
- **Block styles** unlock with your tallest tower: Candy (10 blocks), Terrazzo (25), Marble (40), Glass (60) and Metal (90).

### Helix Drop

Turn the tower so the bouncing ball falls through the gaps. Landing on a spiked piece ends the run.

- **Controls:** drag left or right anywhere, or hold the arrow keys (or A and D).
- **Combos:** each floor passed in a single fall is worth more than the last, up to 10 points. After 3 or more, the ball smashes the platform it lands on, spikes included.
- **Fever** starts after 7 floors without lingering and doubles your points for 8 seconds. Bouncing 3 times on one floor resets the count.

### Merge Drop

Drop planets into a glass jar. Two of the same planet merge into the next one up, from the Moon to the Sun in order of real size.

- **Controls:** move the mouse, drag, or use the arrow keys to aim. Click, let go, or press Space to drop.
- **Chains:** one merge can set off another. A chain of 5 starts fever, which doubles your points.
- **Next up:** the next 4 planets are always on show, so you can plan ahead.
- **Supernova:** two Suns merge into one.
- **Game over** comes when planets stay piled above the line for about 2 seconds.

In every game the scenery changes the further you get. Your best score stays on screen as the one to beat, and is saved in the browser the moment you beat it.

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
| `npm test` | Tests the game rules and saved scores |
| `npm run build` | Builds the arcade into `dist/` |
| `npm run preview` | Serves the built arcade locally |

## Code

| Path | What's in it |
| --- | --- |
| `src/main.js` | The arcade shell: rendering, input, sound buttons and switching screens |
| `src/menu/` | The floating islands menu |
| `src/games/tower/` | Click Click Tower |
| `src/games/helix/` | Helix Drop |
| `src/games/merge/` | Merge Drop |
| `src/shared/` | Score display, saved data, music and sound, sparks and glow rings |

Each game keeps its rules in its own `core.js`, separate from the graphics. Start there to tune difficulty.

### Adding a game

Create `src/games/<id>/<id>.js` with a default export `create(app)`. It returns a `scene`, a `camera` and `step(dt)`, plus any of `enter`, `exit`, `resize(aspect)`, `press`, `drag(dx, dy)`, `release`, `hover(e)` (mouse moved with no button held) and `key(code, down)`. Then add it to `SCREENS` in `src/main.js` and give it an island in `src/menu/islands.js`.

Built with [three.js](https://threejs.org) and [Vite](https://vite.dev).

## Credits

The music is public domain (CC0) from OpenGameArt. See [CREDITS.md](CREDITS.md) for the tracks and artists.
