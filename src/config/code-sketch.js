/* w3-gen-c: Code layer configuration (limits, example sketches). Defaults for params live in defaults.js. */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});

  const SPIRAL = `// Turtle spiral. The turtle starts in the middle, heading up.
const turns = param('turns', 60, { min: 8, max: 200, step: 1, label: 'Turns' });
const angle = param('angle', 91, { min: 60, max: 150, step: 0.1, label: 'Turn Angle' });
const grow = param('grow', 0.9, { min: 0.1, max: 3, step: 0.05, label: 'Growth' });

for (let i = 1; i <= turns; i++) {
  forward(i * grow);
  right(angle);
}
`;
  const FLOWER = `// p5-style flower: ellipses rotated around the centre.
const petals = param('petals', 14, { min: 3, max: 40, step: 1, label: 'Petals' });
const size = param('size', 70, { min: 20, max: 120, step: 1, label: 'Size (mm)' });

translate(width / 2, height / 2);
for (let i = 0; i < petals; i++) {
  push();
  rotate((TWO_PI / petals) * i);
  ellipse(size / 2, 0, size, size * 0.28);
  pop();
}
circle(0, 0, 8);
`;
  const SCRIBBLE = `// Seeded noise lines. Change the layer Seed to roll a new one.
const lines = param('lines', 60, { min: 5, max: 300, step: 1, label: 'Lines' });
const wobble = param('wobble', 6, { min: 0, max: 30, step: 0.5, label: 'Wobble (mm)' });

for (let i = 0; i < lines; i++) {
  beginShape();
  const y = map(i, 0, lines - 1, 10, height - 10);
  for (let x = 10; x <= width - 10; x += 4) {
    vertex(x, y + (noise(x * 0.02, i * 0.15) - 0.5) * wobble * 4 + random(-1, 1) * wobble * 0.1);
  }
  endShape();
}
`;

  Vectura.CODE_SKETCH_CONFIG = {
    // Milliseconds the worker may run before it is terminated (slider).
    timeoutMs: { default: 3000, min: 200, max: 30000, step: 100 },
    // Path and point caps (sliders). The hard ceilings apply whatever the sliders say.
    maxPaths: { default: 5000, min: 10, max: 50000, step: 10 },
    maxPointsK: { default: 200, min: 5, max: 1000, step: 5 },
    hard: { maxPaths: 50000, maxPointsK: 1000, maxLogLines: 200, maxDeclared: 24, maxSourceChars: 60000 },
    debounceMs: 220,
    workerWatchdogMs: 10000,
    defaultSource: SPIRAL,
    examples: [
      { id: 'turtle-spiral', label: 'Turtle spiral', source: SPIRAL },
      { id: 'p5-flower', label: 'p5 flower', source: FLOWER },
      { id: 'noise-scribble', label: 'Noise scribble', source: SCRIBBLE },
    ],
  };
})();
