// The interface every game shares. Games never touch the DOM directly.
const $ = (id) => document.getElementById(id);
const replay = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };

export function createHud() {
  let pips = [];
  return {
    /** Call from a game's enter(): resets everything for that game. pips = streak needed for fever. */
    setup({ title, pips: count = 0 }) {
      $('title').replaceChildren(...title.split('\n').flatMap((t, i) => (i ? [' ', document.createElement('br'), t] : [t])));
      $('pips').replaceChildren();
      pips = Array.from({ length: count }, () => $('pips').appendChild(document.createElement('i')));
      $('styles').replaceChildren();
      this.clear();
      this.score(0);
    },
    /** Drops anything temporary: fever, pop-ups and toasts. The shell calls this on every screen change. */
    clear() {
      for (const id of ['pop', 'toast']) $(id).classList.remove('show');
      this.fever(null);
    },
    /** 'ready' | 'play' | 'over' */
    state(state) { document.body.dataset.state = state; },
    score(n, bump = false) { $('score').textContent = n; if (bump) replay($('score'), 'bump'); },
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
