// Taps the final mix for the native output (Linux desktop, see native-out.ts).
// Collects BLOCK frames of interleaved stereo f32 and transfers them to the page.
// Its own output stays silent, so WebKit's GStreamer sink only ever plays zeros.
const BLOCK = 2048;

class PcmTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(BLOCK * 2);
    this.at = 0;
  }

  process(inputs) {
    const input = inputs[0] || [];
    const L = input[0];
    const R = input[1] || L;
    const frames = L ? L.length : 128; // no active input: send silence
    for (let i = 0; i < frames; i++) {
      this.buf[this.at++] = L ? L[i] : 0;
      this.buf[this.at++] = R ? R[i] : 0;
      if (this.at === this.buf.length) {
        this.port.postMessage(this.buf, [this.buf.buffer]);
        this.buf = new Float32Array(BLOCK * 2);
        this.at = 0;
      }
    }
    return true;
  }
}

registerProcessor('pcm-tap', PcmTap);
