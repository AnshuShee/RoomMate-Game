(function (ns) {
  'use strict';

  const P1_MAP = {
    KeyA: 'left',
    KeyD: 'right',
    KeyW: 'jump',
    KeyS: 'block',
    KeyF: 'light',
    KeyG: 'heavy',
    KeyH: 'super',
  };

  const P2_MAP = {
    ArrowLeft: 'left',
    ArrowRight: 'right',
    ArrowUp: 'jump',
    ArrowDown: 'block',
    KeyJ: 'light',
    KeyK: 'heavy',
    KeyL: 'super',
  };

  function emptyState() {
    return {
      left: false,
      right: false,
      jump: false,
      block: false,
      light: false,
      heavy: false,
      super: false,
      justJump: false,
      justLight: false,
      justHeavy: false,
      justSuper: false,
    };
  }

  class InputManager {
    constructor(audio) {
      this.audio = audio;
      this.keysDown = new Set();
      this.touchHeld = new Set();
      this.prevP1 = emptyState();
      this.prevP2 = emptyState();
      this.isTouchDevice = this._detectTouch();
      this.touchEl = document.getElementById('touch-controls');

      this._bindKeyboard();
      this._bindTouchButtons();
    }

    _detectTouch() {
      return (
        'ontouchstart' in window ||
        navigator.maxTouchPoints > 0 ||
        (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
      );
    }

    setTouchVisible(visible) {
      if (!this.touchEl) return;
      if (visible && this.isTouchDevice) {
        this.touchEl.classList.remove('hidden');
      } else {
        this.touchEl.classList.add('hidden');
      }
    }

    _bindKeyboard() {
      window.addEventListener('keydown', (e) => {
        if (this.audio) this.audio.unlock();
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
          e.preventDefault();
        }
        this.keysDown.add(e.code);
      });

      window.addEventListener('keyup', (e) => {
        this.keysDown.delete(e.code);
      });

      window.addEventListener('blur', () => {
        this.keysDown.clear();
        this.touchHeld.clear();
      });
    }

    _bindTouchButtons() {
      if (!this.touchEl) return;
      const buttons = this.touchEl.querySelectorAll('.touch-btn[data-action]');
      const activePointers = new Map();

      const updateTouchSet = () => {
        this.touchHeld.clear();
        for (const action of activePointers.values()) {
          this.touchHeld.add(action);
        }
      };

      buttons.forEach((btn) => {
        const action = btn.getAttribute('data-action');
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          this.isTouchDevice = true;
          if (this.audio) this.audio.unlock();
          activePointers.set(e.pointerId, action);
          if (btn.setPointerCapture) {
            try { btn.setPointerCapture(e.pointerId); } catch (_) {}
          }
          btn.classList.add('pressed');
          updateTouchSet();
        });

        const release = (e) => {
          activePointers.delete(e.pointerId);
          btn.classList.remove('pressed');
          updateTouchSet();
        };

        btn.addEventListener('pointerup', release);
        btn.addEventListener('pointercancel', release);
      });
    }

    _buildState(map, prev, includeTouch) {
      const state = emptyState();
      for (const [code, action] of Object.entries(map)) {
        if (this.keysDown.has(code)) {
          state[action] = true;
        }
      }
      if (includeTouch) {
        for (const action of this.touchHeld) {
          state[action] = true;
        }
      }
      state.justJump = state.jump && !prev.jump;
      state.justLight = state.light && !prev.light;
      state.justHeavy = state.heavy && !prev.heavy;
      state.justSuper = state.super && !prev.super;
      return state;
    }

    pollP1() {
      const next = this._buildState(P1_MAP, this.prevP1, true);
      this.prevP1 = next;
      return next;
    }

    pollP2() {
      const next = this._buildState(P2_MAP, this.prevP2, false);
      this.prevP2 = next;
      return next;
    }
  }

  ns.InputManager = InputManager;
})(window.Room6Brawl = window.Room6Brawl || {});
