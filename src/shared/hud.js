// The interface every game shares. Games never touch the DOM directly.
const $ = (id) => document.getElementById(id);
const replay = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };

export function createHud() {
  let pips = [];
  let target = 0, beaten = false; // the best score to beat in this run
  return {
    /** Call from a game's enter(): resets everything for that game. pips = streak needed for fever. */
    setup({ title, pips: count = 0 }) {
      $('title').replaceChildren(...title.split('\n').flatMap((t, i) => (i ? [' ', document.createElement('br'), t] : [t])));
      $('pips').replaceChildren();
      pips = Array.from({ length: count }, () => $('pips').appendChild(document.createElement('i')));
      $('styles').replaceChildren();
      this.clear();
      this.goal(0);
      this.score(0);
    },
    /** Drops anything temporary: fever, pop-ups and toasts. The shell calls this on every screen change. */
    clear() {
      for (const id of ['pop', 'toast']) $(id).classList.remove('show');
      this.fever(null);
    },
    /** 'ready' | 'play' | 'over' */
    state(state) { document.body.dataset.state = state; },
    /** Call as a run starts: shows the best score as the one to beat. 0 means there is none yet. */
    goal(best) {
      target = best;
      beaten = false;
      $('goal').className = best ? 'trophy' : '';
      $('goal').textContent = best ? `Best ${best}` : '';
    },
    /** Returns true at the moment the best score is beaten, so the game can celebrate. */
    score(n, bump = false) {
      $('score').textContent = n;
      if (bump) replay($('score'), 'bump');
      if (!target || beaten) return false;
      const left = target - n + 1;
      if (left > 0) {
        if (left <= Math.max(5, target * 0.25)) $('goal').textContent = `${left} to beat ${target}`;
        return false;
      }
      beaten = true;
      $('goal').textContent = 'New best!';
      $('goal').classList.add('beaten');
      return true;
    },
    /** How far down the screen the score reaches (0..1), so a game can stay clear of it. Only during play. */
    scoreBottom: () => $('pips').getBoundingClientRect().bottom / innerHeight,
    streak(n) { pips.forEach((p, i) => p.classList.toggle('on', i < n)); },
    /** Fraction of fever time left (0..1), or null when it is off. Cheap to call every frame. */
    fever(left) {
      document.body.classList.toggle('fever', left !== null);
      if (left !== null) $('pips').style.setProperty('--left', left);
    },
    pop(text) { $('pop').textContent = text; replay($('pop'), 'show'); },
    toast(title, sub) {
      $('toast').firstElementChild.textContent = title;
      $('toast').lastElementChild.textContent = sub;
      replay($('toast'), 'show');
    },
    ready({ best, hint }) {
      $('best').textContent = best ? `Best ${best}` : '';
      $('hint').textContent = hint;
      this.state('ready');
    },
    over({ message, stats, note = '', won = false, hint }) {
      if (target) $('goal').textContent = `Best ${target}`; // hidden by CSS if it was beaten
      $('message').textContent = message;
      $('stats').textContent = stats;
      $('note').textContent = note;
      $('note').classList.toggle('won', won);
      $('hint').textContent = hint;
      this.state('over');
    },
    /** Optional style picker: items are {id, name, swatch, locked, label, selected}. */
    styles(items, onPick) {
      const had = document.activeElement?.dataset?.id;
      $('styles').replaceChildren(...items.map((s) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.dataset.id = s.id;
        el.classList.toggle('locked', s.locked);
        el.setAttribute('aria-pressed', s.selected);
        el.setAttribute('aria-disabled', s.locked);
        el.innerHTML = `<span class="swatch ${s.swatch}"></span><span></span>`;
        el.lastChild.textContent = s.label;
        el.addEventListener('click', () => onPick(s.id));
        return el;
      }));
      if (had) $('styles').querySelector(`[data-id="${had}"]`)?.focus();
    },
  };
}
