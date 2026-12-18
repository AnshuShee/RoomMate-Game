import type { FighterInput } from './Fighter3D';
import type { AudioSystem } from './AudioSystem';

function emptyInput(): FighterInput {
  return {
    left: false,
    right: false,
    jump: false,
    crouch: false,
    light: false,
    heavy: false,
    grab: false,
    super: false,
    justJump: false,
    justLight: false,
    justHeavy: false,
    justGrab: false,
    justSuper: false,
  };
}

export class InputManager {
  private keys = new Set<string>();
  private touchActions = new Set<string>();
  private dpadDirs = new Set<string>();
  private prevP1 = emptyInput();
  private prevP2 = emptyInput();
  public isTouchDevice: boolean;
  private touchEl: HTMLElement | null;

  constructor(private audio: AudioSystem) {
    this.isTouchDevice = this.detectTouch();
    this.touchEl = document.getElementById('touch-controls');

    window.addEventListener('keydown', (e) => {
      this.audio.unlock();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touchActions.clear();
      this.dpadDirs.clear();
    });

    this.bindTouch();
  }

  private detectTouch(): boolean {
    return (
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      window.innerWidth <= 920 ||
      Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
    );
  }

  setTouchVisible(visible: boolean): void {
    if (!this.touchEl) return;
    const show = visible && (this.isTouchDevice || window.innerWidth <= 920);
    this.touchEl.classList.toggle('hidden', !show);
  }

  private bindTouch(): void {
    if (!this.touchEl) return;

    // 1. Smooth circular D-pad supporting drag/slide & multi-touch
    const dpad = this.touchEl.querySelector<HTMLElement>('.touch-dpad-circle');
    if (dpad) {
      let dpadPointerId: number | null = null;
      const btns = {
        up: dpad.querySelector<HTMLElement>('.dpad-up'),
        down: dpad.querySelector<HTMLElement>('.dpad-down'),
        left: dpad.querySelector<HTMLElement>('.dpad-left'),
        right: dpad.querySelector<HTMLElement>('.dpad-right'),
      };

      const updateDpadFromPoint = (clientX: number, clientY: number) => {
        const rect = dpad.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = clientX - cx;
        const dy = clientY - cy;
        const dead = rect.width * 0.12;

        this.dpadDirs.clear();
        if (dx < -dead) this.dpadDirs.add('left');
        if (dx > dead) this.dpadDirs.add('right');
        if (dy < -dead) this.dpadDirs.add('jump');
        if (dy > dead) this.dpadDirs.add('crouch');

        btns.left?.classList.toggle('pressed', this.dpadDirs.has('left'));
        btns.right?.classList.toggle('pressed', this.dpadDirs.has('right'));
        btns.up?.classList.toggle('pressed', this.dpadDirs.has('jump'));
        btns.down?.classList.toggle('pressed', this.dpadDirs.has('crouch'));
      };

      const clearDpad = () => {
        dpadPointerId = null;
        this.dpadDirs.clear();
        Object.values(btns).forEach((b) => b?.classList.remove('pressed'));
      };

      dpad.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.isTouchDevice = true;
        this.audio.unlock();
        dpadPointerId = e.pointerId;
        try { dpad.setPointerCapture(e.pointerId); } catch {}
        updateDpadFromPoint(e.clientX, e.clientY);
      });

      dpad.addEventListener('pointermove', (e) => {
        if (e.pointerId !== dpadPointerId) return;
        updateDpadFromPoint(e.clientX, e.clientY);
      });

      dpad.addEventListener('pointerup', (e) => {
        if (e.pointerId === dpadPointerId) clearDpad();
      });
      dpad.addEventListener('pointercancel', (e) => {
        if (e.pointerId === dpadPointerId) clearDpad();
      });
    }

    // 2. Action buttons (PUNCH, HEAVY, GRAB, SUPER) with multi-touch pointer capture
    const activeActionPointers = new Map<number, { action: string; btn: HTMLElement }>();
    const syncActions = () => {
      this.touchActions.clear();
      for (const entry of activeActionPointers.values()) {
        this.touchActions.add(entry.action);
      }
    };

    this.touchEl.querySelectorAll<HTMLElement>('.touch-actions .touch-btn[data-action]').forEach((btn) => {
      const action = btn.dataset.action!;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.isTouchDevice = true;
        this.audio.unlock();
        activeActionPointers.set(e.pointerId, { action, btn });
        try { btn.setPointerCapture(e.pointerId); } catch {}
        btn.classList.add('pressed');
        syncActions();
      });
      const release = (e: PointerEvent) => {
        const entry = activeActionPointers.get(e.pointerId);
        if (entry) {
          entry.btn.classList.remove('pressed');
          activeActionPointers.delete(e.pointerId);
          syncActions();
        }
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
    });
  }

  pollP1(isPvp: boolean): FighterInput {
    const s = emptyInput();
    if (isPvp) {
      // Local 2P: P1 = WASD + F/G/R/H(or Space)
      s.left = this.keys.has('KeyA') || this.dpadDirs.has('left');
      s.right = this.keys.has('KeyD') || this.dpadDirs.has('right');
      s.jump = this.keys.has('KeyW') || this.dpadDirs.has('jump');
      s.crouch = this.keys.has('KeyS') || this.dpadDirs.has('crouch');
      s.light = this.keys.has('KeyF') || this.touchActions.has('light');
      s.heavy = this.keys.has('KeyG') || this.touchActions.has('heavy');
      s.grab = this.keys.has('KeyR') || this.touchActions.has('grab');
      s.super = this.keys.has('KeyH') || this.keys.has('Space') || this.touchActions.has('super');
    } else {
      // Single-player / Practice: A/D or Arrows move, W/Up jump, S/Down duck, J punch, K kick, F/I/R grab, L/Space super
      s.left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.dpadDirs.has('left');
      s.right = this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.dpadDirs.has('right');
      s.jump = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.dpadDirs.has('jump');
      s.crouch = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.dpadDirs.has('crouch');
      s.light = this.keys.has('KeyJ') || this.touchActions.has('light');
      s.heavy = this.keys.has('KeyK') || this.touchActions.has('heavy');
      s.grab = this.keys.has('KeyF') || this.keys.has('KeyI') || this.keys.has('KeyR') || this.touchActions.has('grab');
      s.super = this.keys.has('KeyL') || this.keys.has('Space') || this.touchActions.has('super');
    }

    const comboGrab = s.light && s.heavy && (!this.prevP1.light || !this.prevP1.heavy);
    s.justGrab = (s.grab && !this.prevP1.grab) || comboGrab;
    s.justJump = s.jump && !this.prevP1.jump;
    s.justLight = !comboGrab && s.light && !this.prevP1.light;
    s.justHeavy = !comboGrab && s.heavy && !this.prevP1.heavy;
    s.justSuper = s.super && !this.prevP1.super;
    this.prevP1 = s;
    return s;
  }

  pollP2(): FighterInput {
    const s = emptyInput();
    s.left = this.keys.has('ArrowLeft');
    s.right = this.keys.has('ArrowRight');
    s.jump = this.keys.has('ArrowUp');
    s.crouch = this.keys.has('ArrowDown');
    s.light = this.keys.has('KeyJ');
    s.heavy = this.keys.has('KeyK');
    s.grab = this.keys.has('KeyI');
    s.super = this.keys.has('KeyL');

    const comboGrab = s.light && s.heavy && (!this.prevP2.light || !this.prevP2.heavy);
    s.justGrab = (s.grab && !this.prevP2.grab) || comboGrab;
    s.justJump = s.jump && !this.prevP2.jump;
    s.justLight = !comboGrab && s.light && !this.prevP2.light;
    s.justHeavy = !comboGrab && s.heavy && !this.prevP2.heavy;
    s.justSuper = s.super && !this.prevP2.super;
    this.prevP2 = s;
    return s;
  }
}
