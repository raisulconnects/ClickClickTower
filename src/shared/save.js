// One saved record for the whole arcade; each game keeps its own section.
const KEY = 'click-click-arcade';
const OLD_KEY = 'click-click-tower'; // single-game version
const read = (key) => { try { const v = JSON.parse(localStorage.getItem(key)); return v && typeof v === 'object' ? v : null; } catch { return null; } };

export function loadSave() {
  const data = { music: true, sound: true, games: {} };
  const stored = read(KEY);
  const old = !stored && read(OLD_KEY);
  if (stored) Object.assign(data, stored);
  else if (old) {
    const { music = true, sound = true, ...tower } = old;
    Object.assign(data, { music, sound, games: { tower } });
  }
  if (!data.games || typeof data.games !== 'object') data.games = {};
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* private mode */ } };
  return {
    data,
    persist,
    /** The live section for one game, with defaults filled in. */
    game: (id, defaults) => (data.games[id] = { ...defaults, ...data.games[id] }),
    /** Call whenever the score rises, so leaving mid-run never loses a record. */
    record(id, score) {
      const game = data.games[id];
      if (score <= game.best) return;
      game.best = score;
      persist();
    },
    best: (id) => data.games[id]?.best ?? 0,
  };
}

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The end-screen line: celebrate a record, or show how close it was. */
export function resultMessage(score, best) {
  const gap = best - score;
  if (gap < 0) return best ? 'New best score!' : 'Great first run!';
  if (gap === 0) return 'You matched your best!';
  return gap <= Math.max(5, best * 0.25) ? `Just ${plural(gap, 'point')} from your best!` : `${plural(gap, 'point')} from your best`;
}
