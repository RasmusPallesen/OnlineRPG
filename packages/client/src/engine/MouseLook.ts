/** Kamerastyring med venstre museknap (radianer pr. pixel), hvor musepilen er synlig. */
export const DRAG_SPEED = 0.005;
/** Så meget mere følsom er styringen, mens højre museknap holdes nede. Skru op eller ned her. */
export const RIGHT_BUTTON_BOOST = 2;

/** Bits i `PointerEvent.buttons`. */
const LEFT = 1;
const RIGHT = 2;

/**
 * Oversætter træk med musen til drejninger. Højre knap låser og skjuler musepilen, så man kan dreje
 * videre uden at ramme skærmens kant; når knappen slippes, står pilen, hvor den stod.
 * Afviser browseren låsen, skjules pilen stadig, men drejningen stopper ved skærmens kant.
 */
export class MouseLook {
  /** Knapper, der er nede i et træk begyndt på lærredet (0 = intet træk). */
  private held = 0;
  /** Højre knap styrer lige nu kameraet, og pilen er skjult. */
  private looking = false;

  constructor(
    private readonly dom: HTMLElement,
    private readonly turn: (yaw: number, pitch: number) => void,
  ) {
    dom.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      dom.setPointerCapture(e.pointerId);
      this.setHeld(e.buttons);
    });
    dom.addEventListener("pointermove", (e) => {
      if (!this.held) return;
      // En ekstra knap under et træk giver ikke pointerdown/pointerup, kun en ændring af `buttons` her.
      this.setHeld(e.buttons);
      if (!this.held) return;
      const speed = this.held & RIGHT ? DRAG_SPEED * RIGHT_BUTTON_BOOST : DRAG_SPEED;
      this.turn(e.movementX * speed, e.movementY * speed);
    });
    // Browseren slipper selv `setPointerCapture` ved pointerup og ved låsning.
    dom.addEventListener("pointerup", () => this.setHeld(0));
    dom.addEventListener("pointercancel", () => this.setHeld(0));
    dom.addEventListener("contextmenu", (e) => e.preventDefault());
    // Skifter man vindue med knappen nede, kommer der ingen pointerup.
    window.addEventListener("blur", () => this.setHeld(0));
    document.addEventListener("pointerlockchange", () => {
      const locked = document.pointerLockElement === dom;
      // Knappen blev sluppet, før låsen nåede at komme.
      if (locked && !this.looking) document.exitPointerLock();
      // Låsen blev taget fra os (Esc): vis pilen, og vent på et nyt tryk.
      if (!locked && this.looking) this.setHeld(0);
    });
  }

  private setHeld(buttons: number) {
    this.held = buttons & (LEFT | RIGHT);
    const looking = (this.held & RIGHT) !== 0;
    if (looking === this.looking) return;
    this.looking = looking;
    this.dom.style.cursor = looking ? "none" : "";
    if (looking) this.lock();
    else if (document.pointerLockElement === this.dom) document.exitPointerLock();
  }

  private lock() {
    // Ældre browsere returnerer intet; nyere et løfte, der afvises, hvis låsen ikke gives.
    const request = this.dom.requestPointerLock?.() as Promise<void> | undefined;
    request?.catch(() => {});
  }
}
