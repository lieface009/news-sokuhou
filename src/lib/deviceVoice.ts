/** スマホに入っている読み上げ。1文ずつ読むので、途中から続けられる */
export class DeviceVoice {
  private run = 0;
  private lines: string[] = [];
  private at = 0;

  static get ok() {
    return typeof speechSynthesis !== 'undefined';
  }

  load(text: string) {
    this.stop();
    this.lines = (text.match(/[^。！？!?]+[。！？!?]?/g) ?? []).map((s) => s.trim()).filter(Boolean);
    this.at = 0;
  }

  play(onEnd: () => void, onError: () => void) {
    const id = ++this.run;
    const next = () => {
      if (id !== this.run) return;
      if (this.at >= this.lines.length) return onEnd();
      const u = new SpeechSynthesisUtterance(this.lines[this.at]);
      u.lang = 'ja-JP';
      u.rate = 1.05;
      u.voice = speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-') === 'ja-JP') ?? null;
      u.onend = () => {
        if (id !== this.run) return;
        this.at++;
        next();
      };
      u.onerror = () => { if (id === this.run) onError(); };
      speechSynthesis.speak(u);
    };
    next();
  }

  /** Androidでは一時停止が効かないことがあるので、止めて今の文を覚えておく */
  pause() {
    this.run++;
    speechSynthesis.cancel();
  }

  stop() {
    this.pause();
    this.lines = [];
  }
}
