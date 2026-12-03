// Smooth pan/zoom camera in map-km world coordinates (origin top-left, y down).
export class Camera {
  constructor(worldW, worldH) {
    this.worldW = worldW;
    this.worldH = worldH;
    this.x = worldW / 2;
    this.y = worldH / 2;
    this.scale = 0.2;
    this.vw = 1280;
    this.vh = 800;
    this._anim = null;
  }

  resize(vw, vh) {
    this.vw = Math.max(1, vw);
    this.vh = Math.max(1, vh);
  }

  fit(padTop = 58, padBottom = 74, padSide = 24) {
    const availW = Math.max(200, this.vw - padSide * 2);
    const availH = Math.max(200, this.vh - padTop - padBottom);
    this.scale = Math.min(availW / this.worldW, availH / this.worldH) * 1.04;
    this.x = this.worldW * 0.505;
    this.y = this.worldH * 0.505 + (padBottom - padTop) / (2 * this.scale) * 0.15;
    this._anim = null;
  }

  toScreen(wx, wy) {
    return [(wx - this.x) * this.scale + this.vw / 2, (wy - this.y) * this.scale + this.vh / 2];
  }

  toWorld(sx, sy) {
    return [(sx - this.vw / 2) / this.scale + this.x, (sy - this.vh / 2) / this.scale + this.y];
  }

  panBy(dsx, dsy) {
    this._anim = null;
    this.x -= dsx / this.scale;
    this.y -= dsy / this.scale;
    this._clamp();
  }

  zoomAt(sx, sy, factor) {
    this._anim = null;
    const [wx, wy] = this.toWorld(sx, sy);
    const minS = Math.min(this.vw / this.worldW, this.vh / this.worldH) * 0.72;
    const maxS = 4.2;
    this.scale = Math.max(minS, Math.min(maxS, this.scale * factor));
    this.x = wx - (sx - this.vw / 2) / this.scale;
    this.y = wy - (sy - this.vh / 2) / this.scale;
    this._clamp();
  }

  flyTo(wx, wy, targetScale = null, ms = 520) {
    const s1 = targetScale ?? Math.max(this.scale, 0.65);
    this._anim = {
      t0: performance.now(),
      ms,
      x0: this.x, y0: this.y, s0: this.scale,
      x1: wx, y1: wy, s1: Math.min(3.5, Math.max(0.18, s1)),
    };
  }

  step(now) {
    if (!this._anim) return false;
    const a = this._anim;
    const u = Math.min(1, (now - a.t0) / a.ms);
    const e = 1 - Math.pow(1 - u, 3);
    this.x = a.x0 + (a.x1 - a.x0) * e;
    this.y = a.y0 + (a.y1 - a.y0) * e;
    this.scale = a.s0 * Math.pow(a.s1 / a.s0, e);
    if (u >= 1) this._anim = null;
    return true;
  }

  _clamp() {
    this.x = Math.max(-200, Math.min(this.worldW + 200, this.x));
    this.y = Math.max(-200, Math.min(this.worldH + 200, this.y));
  }

  bounds() {
    const [x0, y0] = this.toWorld(0, 0);
    const [x1, y1] = this.toWorld(this.vw, this.vh);
    return { x0, y0, x1, y1 };
  }
}
