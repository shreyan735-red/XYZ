// True multi-touch controls (pointer events, one pointer per control) + keyboard.
export class Input {
  steer = 0; // -1..1
  throttle = 0;
  brake = 0;
  private keys = new Set<string>();
  private touchSteer = 0;
  private steerPointer = -1;
  private gasPointers = new Set<number>();
  private brakePointers = new Set<number>();
  private keySteer = 0;
  onKey: (k: string) => void = () => {};
  onFirstInteraction: () => void = () => {};
  private interacted = false;

  constructor(steerEl: HTMLElement, knob: HTMLElement, gasEl: HTMLElement, brakeEl: HTMLElement) {
    const first = () => {
      if (!this.interacted) {
        this.interacted = true;
        this.onFirstInteraction();
      }
    };
    window.addEventListener('pointerdown', first, { capture: true });
    window.addEventListener('keydown', first, { capture: true });

    const setSteer = (e: PointerEvent) => {
      const r = steerEl.getBoundingClientRect();
      const half = r.width / 2 - 32;
      const v = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / half));
      this.touchSteer = v;
      knob.style.transform = `translateX(${v * half}px)`;
    };
    steerEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.steerPointer = e.pointerId;
      steerEl.setPointerCapture(e.pointerId);
      steerEl.classList.add('active');
      setSteer(e);
    });
    steerEl.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.steerPointer) setSteer(e);
    });
    const endSteer = (e: PointerEvent) => {
      if (e.pointerId !== this.steerPointer) return;
      this.steerPointer = -1;
      this.touchSteer = 0;
      steerEl.classList.remove('active');
      knob.style.transform = 'translateX(0px)';
    };
    steerEl.addEventListener('pointerup', endSteer);
    steerEl.addEventListener('pointercancel', endSteer);
    steerEl.addEventListener('lostpointercapture', endSteer);

    const pedal = (el: HTMLElement, set: Set<number>) => {
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        set.add(e.pointerId);
        el.setPointerCapture(e.pointerId);
        el.classList.add('down');
      });
      const up = (e: PointerEvent) => {
        set.delete(e.pointerId);
        if (set.size === 0) el.classList.remove('down');
      };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('lostpointercapture', up);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    };
    pedal(gasEl, this.gasPointers);
    pedal(brakeEl, this.brakePointers);

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (!this.keys.has(k) && ['r', 't', 'c'].includes(k)) this.onKey(k);
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }

  update(dt: number): void {
    const k = this.keys;
    const left = k.has('a') || k.has('arrowleft');
    const right = k.has('d') || k.has('arrowright');
    const target = (right ? 1 : 0) - (left ? 1 : 0);
    const rate = target === 0 ? 6 : 3.5;
    this.keySteer += Math.max(-rate * dt, Math.min(rate * dt, target - this.keySteer));
    this.steer = this.steerPointer >= 0 ? this.touchSteer : this.keySteer;
    this.throttle = this.gasPointers.size > 0 || k.has('w') || k.has('arrowup') ? 1 : 0;
    this.brake = this.brakePointers.size > 0 || k.has('s') || k.has('arrowdown') ? 1 : 0;
  }
}
