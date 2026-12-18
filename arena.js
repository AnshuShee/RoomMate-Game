(function (ns) {
  'use strict';

  const WIDTH = 1280;
  const HEIGHT = 720;
  const FLOOR_Y = 595;

  class DormArena {
    constructor() {
      this.width = WIDTH;
      this.height = HEIGHT;
      this.floorY = FLOOR_Y;
      this.fanAngle = 0;
      this.pulseTime = 0;
      this.rakshitInMatch = false;

      // Pre-allocated dust motes near window light shaft
      this.motes = [];
      for (let i = 0; i < 14; i++) {
        this.motes.push({
          x: 270 + Math.random() * 210,
          y: 120 + Math.random() * 270,
          vy: 6 + Math.random() * 10,
          vx: (Math.random() - 0.5) * 6,
          r: 1.2 + Math.random() * 1.8,
          phase: Math.random() * Math.PI * 2,
        });
      }

      this.offscreen = document.createElement('canvas');
      this.offscreen.width = WIDTH;
      this.offscreen.height = HEIGHT;
      this._renderStaticRoom();
    }

    setRakshitActive(active) {
      this.rakshitInMatch = Boolean(active);
    }

    _renderStaticRoom() {
      const ctx = this.offscreen.getContext('2d');

      // 1. Back Wall + 2.5D Perspective Side Walls
      const wallGrad = ctx.createLinearGradient(0, 0, 0, 488);
      wallGrad.addColorStop(0, '#1e2236');
      wallGrad.addColorStop(0.55, '#2b314b');
      wallGrad.addColorStop(1, '#252a40');
      ctx.fillStyle = wallGrad;
      ctx.fillRect(56, 26, WIDTH - 112, 462);

      // Left angled side wall (2.5D perspective)
      ctx.fillStyle = '#181c2c';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(56, 26);
      ctx.lineTo(56, 488);
      ctx.lineTo(0, 535);
      ctx.closePath();
      ctx.fill();

      // Right angled side wall
      ctx.beginPath();
      ctx.moveTo(WIDTH, 0);
      ctx.lineTo(WIDTH - 56, 26);
      ctx.lineTo(WIDTH - 56, 488);
      ctx.lineTo(WIDTH, 535);
      ctx.closePath();
      ctx.fill();

      // Ceiling strip
      ctx.fillStyle = '#141724';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(WIDTH, 0);
      ctx.lineTo(WIDTH - 56, 26);
      ctx.lineTo(56, 26);
      ctx.closePath();
      ctx.fill();

      // Soft corner ambient shadows
      const leftCorner = ctx.createLinearGradient(56, 0, 140, 0);
      leftCorner.addColorStop(0, 'rgba(0,0,0,0.42)');
      leftCorner.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = leftCorner;
      ctx.fillRect(56, 26, 84, 462);

      const rightCorner = ctx.createLinearGradient(WIDTH - 56, 0, WIDTH - 140, 0);
      rightCorner.addColorStop(0, 'rgba(0,0,0,0.42)');
      rightCorner.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rightCorner;
      ctx.fillRect(WIDTH - 140, 26, 84, 462);

      // Baseboard
      ctx.fillStyle = '#171a28';
      ctx.fillRect(56, 476, WIDTH - 112, 12);

      // 2. Tiled/Cement Hostel Floor with perspective grout lines & center light reflection
      const floorGrad = ctx.createLinearGradient(0, 488, 0, HEIGHT);
      floorGrad.addColorStop(0, '#443b35');
      floorGrad.addColorStop(0.5, '#52473f');
      floorGrad.addColorStop(1, '#332b26');
      ctx.fillStyle = floorGrad;
      ctx.beginPath();
      ctx.moveTo(56, 488);
      ctx.lineTo(WIDTH - 56, 488);
      ctx.lineTo(WIDTH, 535);
      ctx.lineTo(WIDTH, HEIGHT);
      ctx.lineTo(0, HEIGHT);
      ctx.lineTo(0, 535);
      ctx.closePath();
      ctx.fill();

      // Subtle grout lines
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.lineWidth = 2;
      for (let y = 522; y <= HEIGHT; y += 44) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(WIDTH, y);
        ctx.stroke();
      }
      for (let x = 100; x < WIDTH; x += 115) {
        ctx.beginPath();
        ctx.moveTo(x, 488);
        ctx.lineTo(x + (x - WIDTH / 2) * 0.28, HEIGHT);
        ctx.stroke();
      }

      // Subtle floor reflection streaks near center light
      const floorGlow = ctx.createRadialGradient(WIDTH / 2, 585, 20, WIDTH / 2, 585, 360);
      floorGlow.addColorStop(0, 'rgba(226, 232, 240, 0.14)');
      floorGlow.addColorStop(1, 'rgba(226, 232, 240, 0)');
      ctx.fillStyle = floorGlow;
      ctx.fillRect(220, 500, 840, 200);

      // Center hostel rug
      ctx.fillStyle = 'rgba(153, 56, 42, 0.26)';
      ctx.fillRect(310, 575, 660, 108);
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.22)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(318, 581, 644, 96);

      // 3. Overhead Tube Light + Soft Falloff
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(490, 28, 300, 7);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(498, 30, 284, 4);
      const tubeFalloff = ctx.createRadialGradient(WIDTH / 2, 34, 20, WIDTH / 2, 160, 420);
      tubeFalloff.addColorStop(0, 'rgba(224, 242, 254, 0.16)');
      tubeFalloff.addColorStop(1, 'rgba(224, 242, 254, 0)');
      ctx.fillStyle = tubeFalloff;
      ctx.fillRect(160, 26, 960, 320);

      // 4. Window (atmospheric evening/night sky + crescent moon + street glow + light shaft)
      this._drawWindow(ctx, 275, 70, 168, 118);

      // 5. Wall Clothesline with Hanging Towels/Clothes
      this._drawClothesline(ctx, 84, 116, 224, 116);

      // 6. Wall Posters (football, cricket, minimal doodles)
      this._drawPoster(ctx, 492, 86, 78, 100, '#1d4ed8', 'GOAL', '⚽');
      this._drawPoster(ctx, 712, 84, 80, 100, '#15803d', 'SIXER', '🏏');
      this._drawPoster(ctx, 818, 94, 72, 88, '#7c3aed', 'ROOM 6', '★');

      // 7. Shared Study Table (open laptop, notebooks, warm desk lamp glow)
      this._drawStudyDesk(ctx, 565, 376);

      // 8. Power Strip with Phone Chargers on wall
      this._drawPowerStrip(ctx, 526, 444);

      // 9. 6 Detailed Hostel Beds & Personal Props
      // 1. Souvik (far left)
      this._drawBed(ctx, 68, 405, 138, 78, '#3b0764', '#9333ea', 'SOUVIK');
      this._drawMiniSkullLamp(ctx, 90, 388);

      // 2. Atul (left)
      this._drawBed(ctx, 224, 405, 138, 78, '#b45309', '#f59e0b', 'ATUL');
      this._drawPropBhala(ctx, 370, 324);

      // 3. Arjun (left-center)
      this._drawBed(ctx, 384, 405, 138, 78, '#991b1b', '#dc2626', 'ARJUN');
      this._drawArjunProps(ctx, 404, 398);

      // 4. Saptak (right-center)
      this._drawBed(ctx, 740, 405, 138, 78, '#14532d', '#22c55e', 'SAPTAK');
      this._drawSaptakProps(ctx, 884, 358);

      // 5. Anshu (right)
      this._drawBed(ctx, 900, 405, 138, 78, '#1e3a8a', '#3b82f6', 'ANSHU');
      this._drawAnshuProps(ctx, 966, 478, 904, 424);

      // 6. Rakshit (far right, next to corner washroom)
      this._drawBed(ctx, 1054, 405, 118, 78, '#115e59', '#2dd4bf', 'RAKSHIT');
      this._drawDustySlippers(ctx, 1084, 496);

      // 10. Corner Washroom Door (frosted glass panel + coiled chrome jet spray)
      this._drawWashroomDoor(ctx, 1182, 278, 76, 206);
    }

    _drawWindow(ctx, x, y, w, h) {
      // Faint angled light shaft onto wall/floor
      ctx.fillStyle = 'rgba(186, 230, 253, 0.05)';
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x + w + 85, 488);
      ctx.lineTo(x + 30, 488);
      ctx.closePath();
      ctx.fill();

      // Night sky gradient
      const sky = ctx.createLinearGradient(x, y, x, y + h);
      sky.addColorStop(0, '#090d1f');
      sky.addColorStop(0.7, '#172554');
      sky.addColorStop(1, '#312e81');
      ctx.fillStyle = sky;
      ctx.fillRect(x, y, w, h);

      // Street glow at bottom
      const glow = ctx.createLinearGradient(x, y + h - 25, x, y + h);
      glow.addColorStop(0, 'rgba(251, 146, 60, 0)');
      glow.addColorStop(1, 'rgba(251, 146, 60, 0.28)');
      ctx.fillStyle = glow;
      ctx.fillRect(x, y + h - 25, w, 25);

      // Crescent moon
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(x + w - 36, y + 32, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111a3b';
      ctx.beginPath();
      ctx.arc(x + w - 31, y + 29, 11, 0, Math.PI * 2);
      ctx.fill();

      // Window frame & bars
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 5;
      ctx.strokeRect(x, y, w, h);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + w / 2, y);
      ctx.lineTo(x + w / 2, y + h);
      ctx.moveTo(x, y + h / 2);
      ctx.lineTo(x + w, y + h / 2);
      ctx.stroke();
    }

    _drawClothesline(ctx, x1, y1, x2, y2) {
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo((x1 + x2) / 2, y1 + 14, x2, y2);
      ctx.stroke();
      // Towel 1
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x1 + 24, y1 + 6, 28, 42);
      // Towel 2
      ctx.fillStyle = '#fb7185';
      ctx.fillRect(x1 + 74, y1 + 9, 24, 36);
    }

    _drawPoster(ctx, x, y, w, h, color, label, icon) {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(x + 6, y + 8, w - 12, h - 32);
      ctx.fillStyle = '#fff';
      ctx.font = '22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(icon, x + w / 2, y + h / 2 + 2);
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText(label, x + w / 2, y + h - 8);
    }

    _drawStudyDesk(ctx, x, y) {
      // Desk legs & top
      ctx.fillStyle = '#451a03';
      ctx.fillRect(x + 8, y + 18, 10, 88);
      ctx.fillRect(x + 132, y + 18, 10, 88);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(x, y + 8, 150, 14);

      // Notebooks stack
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(x + 14, y - 4, 28, 12);
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(x + 17, y - 13, 24, 9);

      // Open laptop
      ctx.fillStyle = '#334155';
      ctx.fillRect(x + 56, y + 4, 42, 4);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x + 58, y - 22, 38, 26);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x + 61, y - 19, 32, 20);

      // Warm desk lamp + glow
      const lampGlow = ctx.createRadialGradient(x + 112, y - 28, 4, x + 112, y - 10, 56);
      lampGlow.addColorStop(0, 'rgba(253, 224, 71, 0.35)');
      lampGlow.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = lampGlow;
      ctx.fillRect(x + 56, y - 64, 112, 95);

      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + 122, y + 8);
      ctx.lineTo(x + 128, y - 24);
      ctx.lineTo(x + 112, y - 32);
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(x + 110, y - 32, 8, 0, Math.PI);
      ctx.fill();
    }

    _drawPowerStrip(ctx, x, y) {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(x, y, 28, 10);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(x + 3, y + 3, 4, 4);
      // Dangling charger cable
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 14, y + 10);
      ctx.quadraticCurveTo(x + 6, y + 28, x + 18, y + 40);
      ctx.stroke();
    }

    _drawBed(ctx, x, y, w, h, blanketDark, blanketLight, label) {
      // Metal/wood hostel bed frame
      ctx.fillStyle = '#334155';
      ctx.fillRect(x, y - 20, 8, h + 20);
      ctx.fillRect(x + w - 8, y + 18, 8, h - 18);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(x + 8, y + 48, w - 16, 12);

      // Mattress
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(x + 8, y + 24, w - 16, 24);

      // Pillow with subtle shadow
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x + 12, y + 12, 28, 14);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(x + 12, y + 22, 28, 4);

      // Folded blanket with creases & highlight
      ctx.fillStyle = blanketDark;
      ctx.fillRect(x + 36, y + 22, w - 44, 30);
      ctx.fillStyle = blanketLight;
      ctx.fillRect(x + 36, y + 22, w - 44, 9);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 54, y + 26);
      ctx.lineTo(x + 50, y + 48);
      ctx.moveTo(x + 82, y + 28);
      ctx.lineTo(x + 86, y + 49);
      ctx.stroke();

      // Nameplate
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(x + w / 2 - 30, y - 34, 60, 15);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, x + w / 2, y - 23);
    }

    _drawMiniSkullLamp(ctx, x, y) {
      ctx.fillStyle = 'rgba(168, 85, 247, 0.38)';
      ctx.beginPath();
      ctx.arc(x, y, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f3e8ff';
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#581c87';
      ctx.fillRect(x - 4, y - 1, 2, 2);
      ctx.fillRect(x + 2, y - 1, 2, 2);
    }

    _drawPropBhala(ctx, x, y) {
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x - 10, y + 152);
      ctx.lineTo(x + 6, y + 16);
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(x + 6, y + 4);
      ctx.lineTo(x + 1, y + 22);
      ctx.lineTo(x + 11, y + 22);
      ctx.closePath();
      ctx.fill();
    }

    _drawArjunProps(ctx, x, y) {
      // Hand wraps + water bottle
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x, y + 14, 15, 9);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(x + 2, y + 17, 11, 3);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x + 20, y + 8, 8, 16);
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(x + 22, y + 5, 4, 3);
    }

    _drawSaptakProps(ctx, x, y) {
      // Cricket bat + red leather ball under bed frame
      ctx.save();
      ctx.translate(x, y + 70);
      ctx.rotate(-0.18);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(-5, -24, 10, 48);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-2, -46, 4, 24);
      ctx.restore();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(x - 36, y + 122, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    _drawAnshuProps(ctx, bx, by, jx, jy) {
      // Stitched football under bed + small jersey draped over bedpost
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(bx, by, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(bx, by, 4, 0, Math.PI * 2);
      ctx.fill();
      // Draped jersey
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(jx, jy, 14, 24);
    }

    _drawDustySlippers(ctx, x, y) {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(x, y, 12, 6);
      ctx.fillRect(x + 15, y + 2, 12, 6);
    }

    _drawWashroomDoor(ctx, x, y, w, h) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(x - 4, y - 4, w + 8, h + 4);
      ctx.fillStyle = '#475569';
      ctx.fillRect(x, y, w, h);
      // Frosted glass panel
      ctx.fillStyle = 'rgba(186, 230, 253, 0.32)';
      ctx.fillRect(x + 12, y + 18, w - 24, 64);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 12, y + 18, w - 24, 64);
      ctx.strokeRect(x + 10, y + 102, w - 20, 86);
      // Handle
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(x + 12, y + 105, 4, 0, Math.PI * 2);
      ctx.fill();
      // Chrome coiled jet spray hanging right beside door frame
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x - 10, y + 115, 6, 0, Math.PI * 1.6);
      ctx.stroke();
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(x - 13, y + 103, 5, 10);
    }

    update(dt) {
      this.fanAngle = (this.fanAngle + dt * 2.2) % (Math.PI * 2);
      this.pulseTime += dt;
      for (const m of this.motes) {
        m.y += m.vy * dt;
        m.x += Math.sin(this.pulseTime * 1.5 + m.phase) * m.vx * dt;
        if (m.y > 410) {
          m.y = 115;
          m.x = 270 + Math.random() * 210;
        }
      }
    }

    draw(ctx, lowGraphics = false) {
      // Static cached 2.5D room
      ctx.drawImage(this.offscreen, 0, 0);

      // Gentle pulsing glow on overhead tube light
      if (!lowGraphics) {
        const pulse = 0.08 + Math.sin(this.pulseTime * 2.4) * 0.04;
        ctx.fillStyle = `rgba(224, 242, 254, ${pulse})`;
        ctx.fillRect(486, 26, 308, 12);

        // Soft floating dust motes near window light shaft
        ctx.fillStyle = 'rgba(226, 232, 240, 0.36)';
        for (const m of this.motes) {
          ctx.beginPath();
          ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Dynamic: "OCCUPIED" LED sign above corner washroom door
      this._drawOccupiedSign(ctx, 1185, 246, lowGraphics);

      // Dynamic: Slowly spinning ceiling fan + faint floor shadow
      this._drawCeilingFan(ctx, WIDTH / 2, 42, lowGraphics);
    }

    _drawOccupiedSign(ctx, x, y, lowGraphics) {
      const lit = this.rakshitInMatch;
      const glowAlpha = lit ? (lowGraphics ? 0.25 : 0.22 + Math.sin(this.pulseTime * 5) * 0.1) : 0;

      ctx.fillStyle = lit ? '#7f1d1d' : '#1e293b';
      ctx.fillRect(x, y, 70, 22);
      ctx.strokeStyle = lit ? '#ef4444' : '#475569';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, 70, 22);

      if (lit) {
        ctx.fillStyle = `rgba(239, 68, 68, ${glowAlpha})`;
        ctx.fillRect(x - 5, y - 5, 80, 32);
      }

      ctx.fillStyle = lit ? '#fecaca' : '#64748b';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('OCCUPIED', x + 35, y + 14);
    }

    _drawCeilingFan(ctx, cx, cy, lowGraphics) {
      // Faint sweeping fan shadow on floor
      if (!lowGraphics) {
        ctx.save();
        ctx.translate(cx, 565);
        ctx.scale(1.4, 0.22);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.1)';
        for (let i = 0; i < 3; i++) {
          const a = this.fanAngle + (i * Math.PI * 2) / 3;
          ctx.save();
          ctx.rotate(a);
          ctx.fillRect(8, -10, 95, 20);
          ctx.restore();
        }
        ctx.restore();
      }

      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, cy);
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, 0.28);
      for (let i = 0; i < 3; i++) {
        const a = this.fanAngle + (i * Math.PI * 2) / 3;
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(8, -10, 95, 20);
        ctx.restore();
      }
      ctx.restore();

      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ns.DormArena = DormArena;
})(window.Room6Brawl = window.Room6Brawl || {});
