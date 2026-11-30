const { loadFoundationModules } = require('../helpers/load-foundation-modules');

const load = () => {
  const V = loadFoundationModules(['src/core/preview-scheduler.js', 'src/ui/preview-status.js']);
  return V;
};

describe('PreviewStatus chip state', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test('draft, then refining with a percentage, then Ready, then idle', () => {
    const S = load().UI.PreviewStatus;
    S.draft('a');
    expect(S.state()).toMatchObject({ phase: 'draft', text: 'Draft preview' });
    S.progress('a', 0.42);
    expect(S.state()).toMatchObject({ phase: 'refining', text: 'Refining 42%', pct: 42 });
    S.draft('a'); // a late draft never downgrades a refine in flight
    expect(S.state().phase).toBe('refining');
    S.ready('a');
    expect(S.state()).toMatchObject({ phase: 'ready', text: 'Ready' });
    vi.advanceTimersByTime(S.READY_HOLD_MS + S.FADE_MS + 10);
    expect(S.state().phase).toBe('idle');
  });

  test('refine without a fraction says Refining…; overlapping keys show the slowest', () => {
    const S = load().UI.PreviewStatus;
    S.refine('a');
    expect(S.state().text).toBe('Refining…');
    S.progress('a', 0.9);
    S.progress('b', 0.3);
    expect(S.state().text).toBe('Refining 30%');
    S.ready('b');
    expect(S.state().text).toBe('Refining 90%');
  });

  test('clear abandons a key without a Ready flash', () => {
    const S = load().UI.PreviewStatus;
    S.refine('a');
    S.clear('a');
    expect(S.state().phase).toBe('idle');
  });

});

describe('PreviewStatus.track', () => {
  test('drives the chip from PreviewScheduler job events', async () => {
    const V = load();
    const S = V.UI.PreviewStatus;
    const seen = [];
    S.subscribe((st) => seen.push(st.phase));
    const sched = V.PreviewScheduler.create({ adapter: 'microtask' });
    const h = S.track(sched, 'job', { draft: () => 'd', run: (ctx, report) => { report(0.5); return 'full'; } });
    const { status } = await h.promise;
    expect(status).toBe('applied');
    expect(seen).toContain('draft');
    expect(seen).toContain('refining');
    expect(S.state().phase).toBe('ready');
    S.reset();
  });
});
