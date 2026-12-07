/**
 * Parameter info copy for "spirograph". See common.js for the entry schema.
 * Keys are '<type>.<paramId>' (noise rack params: 'noise.<key>').
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'spirograph.preset': {
      title: 'Preset',
      description: 'Loads a saved set of Spirograph settings. Pick one close to what you want, then adjust it.',
      illustrate: false
    },
    'spirograph.mainShape': {
      title: 'Main Shape',
      description: 'Sets the shape of the fixed track the gear rolls along. Choose from rectangles, ovals, polygons and stars.',
      illustrate: true,
      preview: {
        base: {
          mainShape: 'oval',
          mainWidth: 56,
          mainHeight: 56,
          mainTeeth: 24,
          gearTeeth: 9,
          gearShape: 'circle',
          gearAspectX: 160,
          gearAspectY: 70,
          penOffset: 83,
          penAngle: 0,
          rollMode: 'inside',
          curveResolution: 1200
        },
        variants: [
          { label: 'Rectangle', overrides: { mainShape: 'rectangle' } },
          { label: 'Oval', overrides: { mainShape: 'oval' } },
          { label: 'Star', overrides: { mainShape: 'star' } }
        ]
      }
    },
    'spirograph.mainWidth': {
      title: 'Main Width',
      description: 'Sets the width of the main shape in millimeters. The pattern grows or stretches sideways with it.',
      illustrate: false
    },
    'spirograph.mainHeight': {
      title: 'Main Height',
      description: 'Sets the height of the main shape in millimeters. The pattern grows or stretches up and down with it.',
      illustrate: false
    },
    'spirograph.mainCornerRadius': {
      title: 'Main Corner Radius',
      description: 'Sets how round the corners of the Rounded Rectangle are, in millimeters. Larger values move the shape toward an oval. Only for Rounded Rectangle.',
      illustrate: false
    },
    'spirograph.mainPoints': {
      title: 'Main Points',
      description: 'Sets the number of corners on the Polygon or Star main shape. Only for Polygon and Star.',
      illustrate: false
    },
    'spirograph.mainTeeth': {
      title: 'Main Teeth',
      description: 'Sets the tooth count of the main shape. Compared with Gear Teeth, it sets the gear size and the number of loops.',
      illustrate: false
    },
    'spirograph.gearShape': {
      title: 'Gear Shape',
      description: 'Sets the shape of the rolling gear. Circle gives classic spirograph curves. Oval and Polygon give more angular loops.',
      illustrate: true,
      preview: {
        base: {
          mainShape: 'oval',
          mainWidth: 56,
          mainHeight: 56,
          mainTeeth: 24,
          gearTeeth: 9,
          gearShape: 'circle',
          gearAspectX: 160,
          gearAspectY: 70,
          penOffset: 83,
          penAngle: 0,
          rollMode: 'inside',
          curveResolution: 1200
        },
        variants: [
          { label: 'Circle', overrides: { gearShape: 'circle' } },
          { label: 'Oval', overrides: { gearShape: 'oval' } },
          { label: 'Polygon', overrides: { gearShape: 'polygon', gearPoints: 5 } }
        ]
      }
    },
    'spirograph.gearTeeth': {
      title: 'Gear Teeth',
      description: 'Sets the tooth count of the gear. More teeth make a larger gear and change how many loops the curve has.',
      illustrate: true,
      preview: {
        base: {
          mainShape: 'oval',
          mainWidth: 56,
          mainHeight: 56,
          mainTeeth: 24,
          gearTeeth: 9,
          gearShape: 'circle',
          gearAspectX: 160,
          gearAspectY: 70,
          penOffset: 83,
          penAngle: 0,
          rollMode: 'inside',
          curveResolution: 1200
        },
        variants: [
          { label: 'Gear Teeth 5', overrides: { gearTeeth: 5 } },
          { label: 'Gear Teeth 11', overrides: { gearTeeth: 11 } }
        ]
      }
    },
    'spirograph.gearAspectX': {
      title: 'Gear Aspect X',
      description: 'Stretches or squeezes the gear sideways, as a percent. 100% keeps it round. Only for Oval and Polygon gears.',
      illustrate: false
    },
    'spirograph.gearAspectY': {
      title: 'Gear Aspect Y',
      description: 'Stretches or squeezes the gear up and down, as a percent. 100% keeps it round. Only for Oval and Polygon gears.',
      illustrate: false
    },
    'spirograph.gearCornerRadius': {
      title: 'Gear Corner',
      description: 'Rounds the corners of the Polygon gear, from 0 to 45. At 0 the corners are sharp, and at 45 the gear reads as a circle. Only for the Polygon gear.',
      illustrate: false
    },
    'spirograph.gearPoints': {
      title: 'Gear Points',
      description: 'Sets the number of corners on the Polygon gear. Only for the Polygon gear.',
      illustrate: false
    },
    'spirograph.penAngle': {
      title: 'Pen Angle',
      description: 'Sets the angle of the pen on the gear at the start, in degrees. It turns the pen position and shifts the pattern.',
      illustrate: false
    },
    'spirograph.penOffset': {
      title: 'Pen Offset',
      description: 'Sets how far the pen sits from the gear center, as a percent of the gear radius. 100% is the rim. Above 100% the pen sits outside the gear.',
      illustrate: true,
      preview: {
        base: {
          mainShape: 'oval',
          mainWidth: 56,
          mainHeight: 56,
          mainTeeth: 24,
          gearTeeth: 9,
          gearShape: 'circle',
          gearAspectX: 160,
          gearAspectY: 70,
          penOffset: 83,
          penAngle: 0,
          rollMode: 'inside',
          curveResolution: 1200
        },
        variants: [
          { label: 'Offset 30%', overrides: { penOffset: 30 } },
          { label: 'Offset 120%', overrides: { penOffset: 120 } }
        ]
      }
    },
    'spirograph.rollMode': {
      title: 'Roll Mode',
      description: 'Sets where the gear rolls. Inside rolls it along the inside of the main shape. Outside rolls it around the outside. Both draws both curves.',
      illustrate: true,
      preview: {
        base: {
          mainShape: 'oval',
          mainWidth: 56,
          mainHeight: 56,
          mainTeeth: 24,
          gearTeeth: 9,
          gearShape: 'circle',
          gearAspectX: 160,
          gearAspectY: 70,
          penOffset: 83,
          penAngle: 0,
          rollMode: 'inside',
          curveResolution: 1200
        },
        variants: [
          { label: 'Inside', overrides: { rollMode: 'inside' } },
          { label: 'Outside', overrides: { rollMode: 'outside' } },
          { label: 'Both', overrides: { rollMode: 'both' } }
        ]
      }
    },
    'spirograph.curveResolution': {
      title: 'Resolution',
      description: 'Sets how many points draw each loop of the curve. Higher values give smoother curves and more points.',
      illustrate: false
    },
  });
})();
