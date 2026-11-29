/*
 * Vectura Studio — Help > About copy (window.Vectura.ABOUT).
 * The version is not stored here: the panel reads Vectura.APP_VERSION (src/config/version.js),
 * which `npm run version:sync` keeps equal to package.json — the version GitHub main ships.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  Vectura.ABOUT = Object.freeze({
    name: 'Vectura Studio',
    tagline: 'Physics-inspired vector art for pen plotters.',
    developer: 'j-phi',
    credit: 'Developed by j-phi for personal use.',
    repoUrl: 'https://github.com/j-phi/vectura-studio',
    repoLabel: 'github.com/j-phi/vectura-studio',
    branch: 'main',
    // Credits roll of the retro About variant.
    highlights: ['Flowfield', 'Boids', 'Attractors', 'Hyphae', 'Lissajous', 'Harmonograph', 'Wavetable', 'Rings', 'Topo', 'Rainfall', 'Phylla', 'Petalis', 'Spiral', 'Shape Pack', '3D Scene'],
  });
})();
