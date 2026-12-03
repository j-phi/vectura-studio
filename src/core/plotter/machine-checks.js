/* w2-output */
/**
 * MachineChecks: plain-language safety checks run before a file is exported. Pure; no device access.
 *
 *   check(model, options, extents) -> [{ id, level: 'error' | 'warn' | 'ok', title, message, fix }]
 *
 * model:    an entry of Vectura.OUTPUT_MACHINES (workArea, pen facts)
 * options:  the wizard settings (units, origin, pen up / down, ...)
 * extents:  { bbox: { minX, minY, maxX, maxY } in machine mm relative to the chosen origin, page: { width, height } }
 *
 * These checks only add warnings or block an export. They never relax anything in PlotSafety.
 */
(() => {
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const r1 = (v) => (Math.round(v * 10) / 10);
  const item = (id, level, title, message, fix) => ({ id, level, title, message, fix: fix || '' });

  const checkTravel = (model, o, ex) => {
    const out = [];
    const wa = model.workArea;
    const page = ex.page || { width: 0, height: 0 };
    if (page.width > wa.width + 0.01 || page.height > wa.height + 0.01) {
      out.push(item('travel-page', 'warn', 'Page is bigger than the machine travel',
        `The page is ${r1(page.width)} x ${r1(page.height)} mm but this machine moves ${wa.width} x ${wa.height} mm.`,
        'Make the page smaller in Document Setup, or turn on "Crop to page" and shrink the artwork so it sits inside the travel area.'));
    }
    const b = ex.bbox;
    if (!b) return out;
    const w = b.maxX - b.minX; const h = b.maxY - b.minY;
    if (w > wa.width + 0.01 || h > wa.height + 0.01) {
      out.push(item('travel-size', 'error', 'The artwork is larger than the machine can reach',
        `The drawn area is ${r1(w)} x ${r1(h)} mm and the machine only travels ${wa.width} x ${wa.height} mm. The carriage would hit its end stop.`,
        'Scale the artwork down, or pick a larger model.'));
      return out;
    }
    const centered = o.origin === 'center';
    // Send to Plotter keeps jobs inside the profile's edge margin; a file that skirts the frame is flagged the same way.
    // (The margin does not apply on a side where the work origin itself sits in the corner.)
    const em = isNum(ex.edgeMargin) ? ex.edgeMargin : 0;
    const lim = centered
      ? { minX: -wa.width / 2, maxX: wa.width / 2, minY: -wa.height / 2, maxY: wa.height / 2 }
      : { minX: 0, maxX: wa.width, minY: 0, maxY: wa.height };
    const over = [];
    if (b.minX < lim.minX - 0.01) over.push(`${r1(lim.minX - b.minX)} mm past the left limit`);
    if (b.maxX > lim.maxX + 0.01) over.push(`${r1(b.maxX - lim.maxX)} mm past the right limit`);
    if (b.minY < lim.minY - 0.01) over.push(`${r1(lim.minY - b.minY)} mm past the ${o.origin === 'top-left' ? 'top' : 'bottom'} limit`);
    if (b.maxY > lim.maxY + 0.01) over.push(`${r1(b.maxY - lim.maxY)} mm past the ${o.origin === 'top-left' ? 'bottom' : 'top'} limit`);
    if (over.length) {
      out.push(item('travel-limits', 'error', 'The drawing goes outside the travel limits',
        `With origin ${o.origin}, the artwork reaches ${over.join(', ')}.`,
        'Turn on "Crop to page", move the artwork onto the page, or choose an origin that matches where you will park the pen.'));
    } else if (em > 0 && (
      (centered && (b.minX < lim.minX + em - 0.01 || b.minY < lim.minY + em - 0.01)) ||
      b.maxX > lim.maxX - em + 0.01 || b.maxY > lim.maxY - em + 0.01)) {
      out.push(item('travel-margin', 'warn', 'The drawing is close to the machine frame',
        `The artwork comes within ${em} mm of the end of travel. Send to Plotter keeps ${em} mm clear of the frame, and a move into the end stop can lose steps.`,
        `Shrink the artwork a little or move it so it stays ${em} mm inside the travel area.`));
    } else {
      out.push(item('travel-limits', 'ok', 'Inside the travel limits', `The drawing fits in ${wa.width} x ${wa.height} mm.`, ''));
    }
    return out;
  };

  const checkZ = (model, o) => {
    const out = [];
    const pen = Object.assign({}, model.pen || {}, o.pen || {});
    const up = isNum(o.penUp) ? o.penUp : pen.up;
    const down = isNum(o.penDown) ? o.penDown : pen.down;
    if (!isNum(up) || !isNum(down)) {
      out.push(item('z-values', 'error', 'Pen heights are missing', 'Pen up and pen down need a number each.', 'Enter both values in Advanced.'));
      return out;
    }
    const lo = isNum(pen.zMin) ? pen.zMin : -Infinity; const hi = isNum(pen.zMax) ? pen.zMax : Infinity;
    if (up < lo || up > hi || down < lo || down > hi) {
      out.push(item('z-range', 'error', 'Pen height is outside the allowed range',
        `Pen up ${up} and pen down ${down} must both be between ${lo} and ${hi}.`,
        'Bring both values back inside the range for this model.'));
    }
    // wrong-direction Z: which numeric direction means "pen on paper" differs by machine
    const downIs = pen.downIs || 'positive';
    const wrongWay = (downIs === 'positive' || downIs === 'higher') ? down < up
      : (downIs === 'negative' || downIs === 'lower') ? down > up : false;
    if (wrongWay) {
      out.push(item('z-direction', 'error', 'Pen down is on the wrong side of pen up',
        `On this machine the pen goes down when the number gets ${downIs === 'positive' || downIs === 'higher' ? 'larger' : 'smaller'}, but pen down (${down}) is on the lifted side of pen up (${up}). The pen would lift to draw and press into the paper to travel.`,
        'Swap the two values, or reverse the sign of pen down.'));
    } else if (up === down) {
      out.push(item('z-travel', 'error', 'The pen never lifts', 'Pen up and pen down are the same, so every travel move would drag ink across the page.', 'Set pen up clear of the paper and pen down on it.'));
    } else {
      const lift = Math.abs(down - up);
      const minLift = isNum(pen.minLift) ? pen.minLift : 0.5;
      if (lift < minLift) {
        out.push(item('z-travel', 'warn', 'Travel height is very low',
          `The pen lifts only ${r1(lift)} unit${lift === 1 ? '' : 's'} between strokes. Uneven paper can drag the tip.`,
          `Lift at least ${minLift} units, then test on scrap.`));
      } else {
        out.push(item('z-travel', 'ok', 'Pen lifts clear between strokes', `Lift of ${r1(lift)} units.`, ''));
      }
      // page contact: pen down at the very end of the allowed travel leaves no room for a spring pen to settle
      const edge = (downIs === 'positive' || downIs === 'higher') ? hi : lo;
      if (pen.mechanism === 'z' && Number.isFinite(edge) && down === edge) {
        out.push(item('z-contact', 'warn', 'Pen down sits at the end of Z travel',
          'Pen down is at the very limit of the pen lift, so the holder can bottom out and crush the tip.',
          'Back off one step from the limit and tune the contact height on scrap paper.'));
      } else if (pen.mechanism === 'z' && Math.abs(down - up) > 8) {
        out.push(item('z-contact', 'warn', 'Long pen plunge',
          `The pen moves ${r1(Math.abs(down - up))} mm to touch the paper. A hard stop at the page can bend the pen or the holder.`,
          'Lower pen up so it hovers about 2 mm above the paper, or confirm the paper height by hand.'));
      } else {
        out.push(item('z-contact', 'ok', 'Page contact looks reasonable', 'Pen down is within the travel with room left over.', ''));
      }
    }
    return out;
  };

  const checkFeeds = (o) => {
    const out = [];
    (o.feedIssues || []).forEach((f) => {
      const name = f.key === 'drawFeed' ? 'Draw' : 'Travel';
      if (f.kind === 'range') {
        out.push(item('feed-range', 'error', `${name} speed is not usable`, `${name} speed must be a number above 0 mm/min.`, 'Enter a positive speed in Advanced.'));
      } else {
        out.push(item('feed-clamped', 'warn', `${name} speed was lowered`, `${f.from} mm/min is above this machine's limit, so the file uses ${f.to} mm/min.`, 'Pick a speed at or under the limit to remove this note.'));
      }
    });
    return out;
  };

  const check = (model, options, extents) => {
    if (!model) return [item('model', 'error', 'No machine selected', 'Pick a machine first.', 'Go back to step 1.')];
    const o = options || {};
    return checkTravel(model, o, extents || {}).concat(model.noPenHeights ? [] /* w3-output-b: HP-GL has no pen heights */ : checkZ(model, o), model.noPenHeights ? [] : checkFeeds(o));
  };

  const summarize = (list) => ({
    errors: list.filter((c) => c.level === 'error').length,
    warnings: list.filter((c) => c.level === 'warn').length,
    ok: list.every((c) => c.level !== 'error'),
  });

  const api = { check, summarize };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.MachineChecks = api;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
/* end w2-output */
