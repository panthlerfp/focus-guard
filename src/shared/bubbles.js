/*
 * bubbles.js – sanft schwebende Farbblasen im Hintergrund.
 *
 * Jede Blase hat Position, Geschwindigkeit und Radius. In jedem Bild:
 *   1. Blasen bewegen sich ein Stück weiter.
 *   2. Am Rand prallen sie ab.
 *   3. Berühren sich zwei Blasen, prallen sie elastisch voneinander ab
 *      (wie Billardkugeln mit gleicher Masse).
 * Bei "Bewegung reduzieren" im System bleiben die Blasen stehen.
 */
(function () {
  const container = document.getElementById("bubbles");
  if (!container) return;

  const COLORS = ["--bubble-1", "--bubble-2", "--bubble-3", "--bubble-4", "--bubble-5"];
  const SPEED = 0.25; // Pixel pro Bild (bei 60 Bildern/s), bewusst langsam
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let width = window.innerWidth;
  let height = window.innerHeight;

  const bubbles = COLORS.map((color, i) => {
    const r = Math.min(width, height) * (0.22 + 0.06 * (i % 3)); // Radius
    const angle = Math.random() * Math.PI * 2;
    const el = document.createElement("div");
    el.className = "bubble";
    el.style.width = el.style.height = r * 2 + "px";
    el.style.background = `radial-gradient(circle at 35% 35%, var(${color}), transparent 70%)`;
    container.append(el);
    return {
      el,
      r,
      x: r + Math.random() * Math.max(1, width - 2 * r),
      y: r + Math.random() * Math.max(1, height - 2 * r),
      vx: Math.cos(angle) * SPEED,
      vy: Math.sin(angle) * SPEED,
    };
  });

  // Am Anfang überlappende Blasen auseinanderschieben
  for (let k = 0; k < 50; k++) collide(true);

  function draw() {
    for (const b of bubbles) b.el.style.transform = `translate(${b.x - b.r}px, ${b.y - b.r}px)`;
  }

  function collide(separateOnly) {
    for (let i = 0; i < bubbles.length; i++) {
      for (let j = i + 1; j < bubbles.length; j++) {
        const a = bubbles[i];
        const b = bubbles[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        // Die Blasen sind weichgezeichnet, sichtbar ist etwa 70 % des Radius
        const minDist = (a.r + b.r) * 0.7;
        if (dist >= minDist) continue;

        // Richtung von a nach b (Einheitsvektor)
        const nx = dx / dist;
        const ny = dy / dist;

        // Überlappung auflösen: beide gleich weit auseinanderschieben
        const push = (minDist - dist) / 2;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        if (separateOnly) continue;

        // Geschwindigkeiten entlang der Verbindungslinie tauschen (elastischer Stoß)
        const va = a.vx * nx + a.vy * ny;
        const vb = b.vx * nx + b.vy * ny;
        if (va - vb <= 0) continue; // bewegen sich schon auseinander
        a.vx += (vb - va) * nx;
        a.vy += (vb - va) * ny;
        b.vx += (va - vb) * nx;
        b.vy += (va - vb) * ny;
      }
    }
  }

  function step() {
    for (const b of bubbles) {
      b.x += b.vx;
      b.y += b.vy;
      // Am Rand abprallen (die Mitte darf bis zu 30 % des Radius über den Rand)
      const margin = b.r * 0.3;
      if (b.x < margin && b.vx < 0) b.vx = -b.vx;
      if (b.x > width - margin && b.vx > 0) b.vx = -b.vx;
      if (b.y < margin && b.vy < 0) b.vy = -b.vy;
      if (b.y > height - margin && b.vy > 0) b.vy = -b.vy;
    }
    collide(false);
    draw();
    requestAnimationFrame(step);
  }

  window.addEventListener("resize", () => {
    width = window.innerWidth;
    height = window.innerHeight;
  });

  draw();
  if (!reduceMotion) requestAnimationFrame(step);
})();
