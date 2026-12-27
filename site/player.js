// Reads a queue of stories aloud with the browser's own voices.
const speech = globalThis.speechSynthesis;
export const canSpeak = Boolean(speech && globalThis.SpeechSynthesisUtterance);
const sentences = s => s.split(/(?<=[.!?…])\s+/).filter(x => /[\p{L}\p{N}]/u.test(x));

export class Player {
  queue = []; index = 0; part = 0; playing = false; rate = 1; name = '';
  #run = 0;
  constructor({ text, onchange, onfinish, onerror }) { Object.assign(this, { text, onchange, onfinish, onerror }); }
  get current() { return this.queue[this.index]; }
  get parts() { return this.current ? this.text(this.current).flatMap(sentences) : []; }
  get progress() { const p = this.parts; return p.length ? this.part / p.length : 0; }
  load(queue, index = 0, name = '') { Object.assign(this, { queue, index, name, part: 0 }); this.play(); }
  // Pausing cancels and remembers the sentence: the native pause() is unreliable on phones.
  play() { if (!this.current) return; this.playing = true; this.#speak(); }
  pause() { this.playing = false; this.#run++; speech?.cancel(); this.onchange(); }
  toggle() { this.playing ? this.pause() : this.play(); }
  skip(d) {
    if (d < 0 && this.part > 1) this.part = 0; // like any player, "back" first restarts the current one
    else if (this.queue[this.index + d]) { this.index += d; this.part = 0; } else if (d > 0) return this.pause(); else this.part = 0;
    if (this.playing) this.#speak(); else this.onchange();
  }
  setRate(r) { this.rate = r; if (this.playing) this.#speak(); else this.onchange(); }
  stop() { this.queue = []; this.pause(); }
  #speak() {
    const run = ++this.#run; speech.cancel(); this.onchange();
    const line = this.parts[this.part];
    if (line == null) return this.#next();
    const u = new SpeechSynthesisUtterance(line); u.rate = this.rate; u.lang = 'en';
    u.onend = () => { if (run !== this.#run) return; this.part++; if (this.part < this.parts.length) this.#speak(); else this.#next(); };
    u.onerror = e => { if (run !== this.#run || /interrupted|canceled/.test(e.error)) return; this.pause(); this.onerror(e.error); };
    this.u = u; // keep a reference, or some browsers collect it and never fire onend
    speech.speak(u);
  }
  #next() {
    this.onfinish(this.current); this.part = 0;
    if (this.queue[this.index + 1]) { this.index++; this.#speak(); } else { this.index = 0; this.pause(); }
  }
}
