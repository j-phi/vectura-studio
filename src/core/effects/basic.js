/*
 * Vectura Studio - Layer Effects W0 scaffold stub.
 * Basic effect types: Ripple, Jitter, Twist, Taper, Clip (registers into Vectura.Effects).
 * Intentionally empty: registers the namespace only, so optional-chained
 * callers are safe. Replaced by the owning unit (see layer-effects plan).
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  // Registers into Vectura.Effects once the registry lands (W1/1A); nothing to do in the W0 stub.
  void Vectura.Effects;
})();
