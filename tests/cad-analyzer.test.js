const assert = require('node:assert/strict');
const { analyzeCadFile } = require('../public/js/cad-analyzer');

// 1. SVG rect + circle in mm
const svgSample = `
<svg xmlns="http://www.w3.org/2000/svg" width="120mm" height="80mm" viewBox="0 0 120 80">
  <rect x="0" y="0" width="100" height="50" />
  <circle cx="50" cy="25" r="10" />
</svg>`;
const svgRes = analyzeCadFile('bracket.svg', svgSample, 500);
assert.equal(svgRes.format, 'SVG');
assert.equal(svgRes.entities, 2);
assert.equal(svgRes.widthMm, 100);
assert.equal(svgRes.heightMm, 50);
// Perimeter = 2*(100+50) + 2*pi*10 = 300 + 62.83 = 362.8mm
assert.ok(svgRes.pathLengthMm > 362 && svgRes.pathLengthMm < 364);
assert.ok(svgRes.estimatedCutMinutes > 0.7 && svgRes.estimatedCutMinutes < 0.75);

// 2. SVG path with M/L/Z
const pathSvg = `
<svg width="50mm" height="50mm" viewBox="0 0 50 50">
  <path d="M 0 0 L 40 0 L 40 30 L 0 30 Z" />
</svg>`;
const pathRes = analyzeCadFile('plate.svg', pathSvg, 700);
assert.equal(pathRes.widthMm, 40);
assert.equal(pathRes.heightMm, 30);
assert.equal(pathRes.pathLengthMm, 140);

// 3. DXF LWPOLYLINE + CIRCLE
const dxfSample = [
  '0', 'SECTION',
  '2', 'ENTITIES',
  '0', 'LWPOLYLINE',
  '70', '1',
  '10', '0', '20', '0',
  '10', '80', '20', '0',
  '10', '80', '20', '40',
  '10', '0', '20', '40',
  '0', 'CIRCLE',
  '10', '40', '20', '20', '40', '5',
  '0', 'ENDSEC',
  '0', 'EOF',
].join('\n');
const dxfRes = analyzeCadFile('panel.dxf', dxfSample, 600);
assert.equal(dxfRes.format, 'DXF');
assert.equal(dxfRes.entities, 2);
assert.equal(dxfRes.widthMm, 80);
assert.equal(dxfRes.heightMm, 40);
// 2*(80+40) + 2*pi*5 = 240 + 31.42 = 271.4mm
assert.ok(dxfRes.pathLengthMm > 270 && dxfRes.pathLengthMm < 273);

console.log('All CAD analyzer tests passed (SVG shapes, SVG paths, DXF entities).');
