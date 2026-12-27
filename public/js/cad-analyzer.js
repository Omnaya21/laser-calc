/**
 * Lightweight client & Node CAD Analyzer for SVG and DXF files.
 * Extracts bounding box dimensions (mm), total cut path length (mm),
 * entity count, and estimated cut time based on machine speed (mm/min).
 * Zero external dependencies and safe against SVG script execution (text parsing only).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CadAnalyzer = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const UNIT_TO_MM = {
    mm: 1,
    cm: 10,
    in: 25.4,
    pt: 25.4 / 72,
    pc: 25.4 / 6,
    px: 25.4 / 96, // CSS 96 DPI standard
  };

  function parseLength(val, fallback = 0) {
    if (val === null || val === undefined) return fallback;
    const match = String(val).trim().match(/^(-?\d*\.?\d+(?:e[-+]?\d+)?)\s*(mm|cm|in|pt|pc|px)?$/i);
    if (!match) return fallback;
    const num = Number(match[1]);
    if (!Number.isFinite(num)) return fallback;
    const unit = (match[2] || 'px').toLowerCase();
    return num * (UNIT_TO_MM[unit] || 1);
  }

  function parseAttr(tagStr, attrName) {
    const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
    const m = tagStr.match(re);
    return m ? (m[1] !== undefined ? m[1] : m[2]) : null;
  }

  function getSvgScale(svgText) {
    const openMatch = svgText.match(/<svg\b[^>]*>/i);
    if (!openMatch) return { scaleX: UNIT_TO_MM.px, scaleY: UNIT_TO_MM.px };
    const tag = openMatch[0];
    const wAttr = parseAttr(tag, 'width');
    const hAttr = parseAttr(tag, 'height');
    const vbAttr = parseAttr(tag, 'viewBox');

    const wMm = wAttr ? parseLength(wAttr, 0) : 0;
    const hMm = hAttr ? parseLength(hAttr, 0) : 0;

    if (vbAttr) {
      const parts = vbAttr.trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        const sx = wMm > 0 ? wMm / parts[2] : UNIT_TO_MM.px;
        const sy = hMm > 0 ? hMm / parts[3] : UNIT_TO_MM.px;
        return { scaleX: sx, scaleY: sy, vbW: parts[2], vbH: parts[3], wMm, hMm };
      }
    }
    return { scaleX: UNIT_TO_MM.px, scaleY: UNIT_TO_MM.px, vbW: 0, vbH: 0, wMm, hMm };
  }

  function dist(x1, y1, x2, y2) {
    return Math.hypot(x2 - x1, y2 - y1);
  }

  function cubicLen(x0, y0, x1, y1, x2, y2, x3, y3, steps = 12) {
    let len = 0;
    let px = x0;
    let py = y0;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const x = mt * mt * mt * x0 + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3;
      const y = mt * mt * mt * y0 + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3;
      len += dist(px, py, x, y);
      px = x;
      py = y;
    }
    return len;
  }

  function quadLen(x0, y0, x1, y1, x2, y2, steps = 10) {
    let len = 0;
    let px = x0;
    let py = y0;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const x = mt * mt * x0 + 2 * mt * t * x1 + t * t * x2;
      const y = mt * mt * y0 + 2 * mt * t * y1 + t * t * y2;
      len += dist(px, py, x, y);
      px = x;
      py = y;
    }
    return len;
  }

  function analyzeSvgPathData(d, scaleX, scaleY, expandBox) {
    const tokens = String(d || '').match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
    if (!tokens) return 0;

    let i = 0;
    let cmd = '';
    let cx = 0;
    let cy = 0;
    let startX = 0;
    let startY = 0;
    let totalLen = 0;

    const nextNum = () => Number(tokens[i++]);
    const isNum = () => i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i]);

    while (i < tokens.length) {
      if (/^[a-zA-Z]$/.test(tokens[i])) {
        cmd = tokens[i++];
      }
      const isRel = cmd === cmd.toLowerCase();
      const upper = cmd.toUpperCase();

      if (upper === 'M') {
        let first = true;
        while (isNum()) {
          const x = (isRel ? cx : 0) + nextNum();
          const y = (isRel ? cy : 0) + nextNum();
          if (first) {
            cx = x;
            cy = y;
            startX = x;
            startY = y;
            expandBox(cx * scaleX, cy * scaleY);
            first = false;
            cmd = isRel ? 'l' : 'L';
          } else {
            totalLen += dist(cx * scaleX, cy * scaleY, x * scaleX, y * scaleY);
            cx = x;
            cy = y;
            expandBox(cx * scaleX, cy * scaleY);
          }
        }
      } else if (upper === 'L') {
        while (isNum()) {
          const x = (isRel ? cx : 0) + nextNum();
          const y = (isRel ? cy : 0) + nextNum();
          totalLen += dist(cx * scaleX, cy * scaleY, x * scaleX, y * scaleY);
          cx = x;
          cy = y;
          expandBox(cx * scaleX, cy * scaleY);
        }
      } else if (upper === 'H') {
        while (isNum()) {
          const x = (isRel ? cx : 0) + nextNum();
          totalLen += Math.abs((x - cx) * scaleX);
          cx = x;
          expandBox(cx * scaleX, cy * scaleY);
        }
      } else if (upper === 'V') {
        while (isNum()) {
          const y = (isRel ? cy : 0) + nextNum();
          totalLen += Math.abs((y - cy) * scaleY);
          cy = y;
          expandBox(cx * scaleX, cy * scaleY);
        }
      } else if (upper === 'C') {
        while (isNum()) {
          const x1 = (isRel ? cx : 0) + nextNum();
          const y1 = (isRel ? cy : 0) + nextNum();
          const x2 = (isRel ? cx : 0) + nextNum();
          const y2 = (isRel ? cy : 0) + nextNum();
          const x = (isRel ? cx : 0) + nextNum();
          const y = (isRel ? cy : 0) + nextNum();
          totalLen += cubicLen(
            cx * scaleX, cy * scaleY,
            x1 * scaleX, y1 * scaleY,
            x2 * scaleX, y2 * scaleY,
            x * scaleX, y * scaleY
          );
          cx = x;
          cy = y;
          expandBox(x1 * scaleX, y1 * scaleY);
          expandBox(x2 * scaleX, y2 * scaleY);
          expandBox(cx * scaleX, cy * scaleY);
        }
      } else if (upper === 'Q') {
        while (isNum()) {
          const x1 = (isRel ? cx : 0) + nextNum();
          const y1 = (isRel ? cy : 0) + nextNum();
          const x = (isRel ? cx : 0) + nextNum();
          const y = (isRel ? cy : 0) + nextNum();
          totalLen += quadLen(
            cx * scaleX, cy * scaleY,
            x1 * scaleX, y1 * scaleY,
            x * scaleX, y * scaleY
          );
          cx = x;
          cy = y;
          expandBox(x1 * scaleX, y1 * scaleY);
          expandBox(cx * scaleX, cy * scaleY);
        }
      } else if (upper === 'S') {
        while (isNum()) {
          const x2 = (isRel ? cx : 0) + nextNum();
          const y2 = (isRel ? cy : 0) + nextNum();
          const x = (isRel ? cx : 0) + nextNum();
          const y = (isRel ? cy : 0) + nextNum();
          totalLen += quadLen(
            cx * scaleX, cy * scaleY,
            x2 * scaleX, y2 * scaleY,
            x * scaleX, y * scaleY
          );
          cx = x;
          cy = y;
          expandBox(cx * scaleX, cy * scaleY);
        }
      } else if (upper === 'T') {
        while (isNum()) {
          const x = (isRel ? cx : 0) + nextNum();
          const y = (isRel ? cy : 0) + nextNum();
          totalLen += dist(cx * scaleX, cy * scaleY, x * scaleX, y * scaleY);
          cx = x;
          cy = y;
          expandBox(cx * scaleX, cy * scaleY);
        }
      } else if (upper === 'A') {
        while (isNum()) {
          const rx = nextNum();
          const ry = nextNum();
          nextNum(); // rotation
          nextNum(); // large-arc-flag
          nextNum(); // sweep-flag
          const x = (isRel ? cx : 0) + nextNum();
          const y = (isRel ? cy : 0) + nextNum();
          const chord = dist(cx * scaleX, cy * scaleY, x * scaleX, y * scaleY);
          const avgR = ((Math.abs(rx) * scaleX) + (Math.abs(ry) * scaleY)) / 2;
          totalLen += avgR > 0 ? Math.max(chord, chord * 1.15) : chord;
          cx = x;
          cy = y;
          expandBox(cx * scaleX, cy * scaleY);
        }
      } else if (upper === 'Z') {
        totalLen += dist(cx * scaleX, cy * scaleY, startX * scaleX, startY * scaleY);
        cx = startX;
        cy = startY;
      } else {
        i++;
      }
    }

    return totalLen;
  }

  function parseSvg(svgText, cutSpeedMmMin = 600) {
    const scale = getSvgScale(svgText);
    const sx = scale.scaleX;
    const sy = scale.scaleY;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let pathLengthMm = 0;
    let entities = 0;

    const expandBox = (x, y) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    };

    const tags = svgText.match(/<(rect|circle|ellipse|line|polyline|polygon|path)\b[^>]*>/gi) || [];
    for (const tag of tags) {
      const nameMatch = tag.match(/^<([a-z]+)/i);
      const name = nameMatch ? nameMatch[1].toLowerCase() : '';
      entities++;

      if (name === 'rect') {
        const x = Number(parseAttr(tag, 'x') || 0) * sx;
        const y = Number(parseAttr(tag, 'y') || 0) * sy;
        const w = Number(parseAttr(tag, 'width') || 0) * sx;
        const h = Number(parseAttr(tag, 'height') || 0) * sy;
        expandBox(x, y);
        expandBox(x + w, y + h);
        pathLengthMm += 2 * (Math.abs(w) + Math.abs(h));
      } else if (name === 'circle') {
        const cx = Number(parseAttr(tag, 'cx') || 0) * sx;
        const cy = Number(parseAttr(tag, 'cy') || 0) * sy;
        const r = Number(parseAttr(tag, 'r') || 0) * ((sx + sy) / 2);
        expandBox(cx - r, cy - r);
        expandBox(cx + r, cy + r);
        pathLengthMm += 2 * Math.PI * Math.abs(r);
      } else if (name === 'ellipse') {
        const cx = Number(parseAttr(tag, 'cx') || 0) * sx;
        const cy = Number(parseAttr(tag, 'cy') || 0) * sy;
        const rx = Math.abs(Number(parseAttr(tag, 'rx') || 0) * sx);
        const ry = Math.abs(Number(parseAttr(tag, 'ry') || 0) * sy);
        expandBox(cx - rx, cy - ry);
        expandBox(cx + rx, cy + ry);
        // Ramanujan approximation
        const h = Math.pow(rx - ry, 2) / Math.pow(rx + ry || 1, 2);
        pathLengthMm += Math.PI * (rx + ry) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
      } else if (name === 'line') {
        const x1 = Number(parseAttr(tag, 'x1') || 0) * sx;
        const y1 = Number(parseAttr(tag, 'y1') || 0) * sy;
        const x2 = Number(parseAttr(tag, 'x2') || 0) * sx;
        const y2 = Number(parseAttr(tag, 'y2') || 0) * sy;
        expandBox(x1, y1);
        expandBox(x2, y2);
        pathLengthMm += dist(x1, y1, x2, y2);
      } else if (name === 'polyline' || name === 'polygon') {
        const ptsAttr = parseAttr(tag, 'points') || '';
        const nums = ptsAttr.trim().split(/[\s,]+/).map(Number).filter(Number.isFinite);
        for (let k = 0; k + 1 < nums.length; k += 2) {
          const x = nums[k] * sx;
          const y = nums[k + 1] * sy;
          expandBox(x, y);
          if (k >= 2) {
            pathLengthMm += dist(nums[k - 2] * sx, nums[k - 1] * sy, x, y);
          }
        }
        if (name === 'polygon' && nums.length >= 4) {
          pathLengthMm += dist(
            nums[nums.length - 2] * sx,
            nums[nums.length - 1] * sy,
            nums[0] * sx,
            nums[1] * sy
          );
        }
      } else if (name === 'path') {
        const d = parseAttr(tag, 'd') || '';
        pathLengthMm += analyzeSvgPathData(d, sx, sy, expandBox);
      }
    }

    const widthMm = Number.isFinite(maxX - minX) && maxX >= minX ? maxX - minX : scale.wMm || 0;
    const heightMm = Number.isFinite(maxY - minY) && maxY >= minY ? maxY - minY : scale.hMm || 0;
    const speed = Math.max(1, Number(cutSpeedMmMin) || 600);
    const estimatedCutMinutes = pathLengthMm / speed;

    return {
      format: 'SVG',
      entities,
      widthMm: Number(widthMm.toFixed(1)),
      heightMm: Number(heightMm.toFixed(1)),
      pathLengthMm: Number(pathLengthMm.toFixed(1)),
      estimatedCutMinutes: Number(estimatedCutMinutes.toFixed(2)),
    };
  }

  function parseDxf(dxfText, cutSpeedMmMin = 600) {
    const lines = String(dxfText || '').split(/\r?\n/);
    const pairs = [];
    for (let i = 0; i + 1 < lines.length; i += 2) {
      pairs.push([lines[i].trim(), lines[i + 1].trim()]);
    }

    let inEntities = false;
    let entityType = '';
    let cur = {};
    let vertices = [];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let pathLengthMm = 0;
    let entities = 0;

    const expandBox = (x, y) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    };

    function flushEntity() {
      if (!entityType) return;
      if (entityType === 'LINE') {
        const x1 = Number(cur['10'] || 0);
        const y1 = Number(cur['20'] || 0);
        const x2 = Number(cur['11'] || 0);
        const y2 = Number(cur['21'] || 0);
        expandBox(x1, y1);
        expandBox(x2, y2);
        pathLengthMm += dist(x1, y1, x2, y2);
        entities++;
      } else if (entityType === 'CIRCLE') {
        const cx = Number(cur['10'] || 0);
        const cy = Number(cur['20'] || 0);
        const r = Math.abs(Number(cur['40'] || 0));
        expandBox(cx - r, cy - r);
        expandBox(cx + r, cy + r);
        pathLengthMm += 2 * Math.PI * r;
        entities++;
      } else if (entityType === 'ARC') {
        const cx = Number(cur['10'] || 0);
        const cy = Number(cur['20'] || 0);
        const r = Math.abs(Number(cur['40'] || 0));
        const a1 = Number(cur['50'] || 0);
        const a2 = Number(cur['51'] || 360);
        let sweep = a2 - a1;
        if (sweep <= 0) sweep += 360;
        expandBox(cx - r, cy - r);
        expandBox(cx + r, cy + r);
        pathLengthMm += (2 * Math.PI * r * sweep) / 360;
        entities++;
      } else if (entityType === 'LWPOLYLINE' && vertices.length >= 2) {
        for (let k = 0; k < vertices.length; k++) {
          expandBox(vertices[k].x, vertices[k].y);
          if (k > 0) {
            pathLengthMm += dist(vertices[k - 1].x, vertices[k - 1].y, vertices[k].x, vertices[k].y);
          }
        }
        const closed = (Number(cur['70'] || 0) & 1) === 1;
        if (closed && vertices.length > 2) {
          pathLengthMm += dist(
            vertices[vertices.length - 1].x,
            vertices[vertices.length - 1].y,
            vertices[0].x,
            vertices[0].y
          );
        }
        entities++;
      }
      entityType = '';
      cur = {};
      vertices = [];
    }

    for (let i = 0; i < pairs.length; i++) {
      const [code, val] = pairs[i];
      if (code === '2' && val === 'ENTITIES') {
        inEntities = true;
        continue;
      }
      if (inEntities && code === '0' && val === 'ENDSEC') {
        flushEntity();
        inEntities = false;
        break;
      }
      if (!inEntities) continue;

      if (code === '0') {
        flushEntity();
        entityType = val.toUpperCase();
        continue;
      }

      if (entityType === 'LWPOLYLINE') {
        if (code === '10') {
          vertices.push({ x: Number(val), y: 0 });
        } else if (code === '20' && vertices.length > 0) {
          vertices[vertices.length - 1].y = Number(val);
        } else {
          cur[code] = val;
        }
      } else {
        cur[code] = val;
      }
    }
    flushEntity();

    const widthMm = Number.isFinite(maxX - minX) && maxX >= minX ? maxX - minX : 0;
    const heightMm = Number.isFinite(maxY - minY) && maxY >= minY ? maxY - minY : 0;
    const speed = Math.max(1, Number(cutSpeedMmMin) || 600);
    const estimatedCutMinutes = pathLengthMm / speed;

    return {
      format: 'DXF',
      entities,
      widthMm: Number(widthMm.toFixed(1)),
      heightMm: Number(heightMm.toFixed(1)),
      pathLengthMm: Number(pathLengthMm.toFixed(1)),
      estimatedCutMinutes: Number(estimatedCutMinutes.toFixed(2)),
    };
  }

  function analyzeCadFile(filename, content, cutSpeedMmMin = 600) {
    const lower = String(filename || '').toLowerCase();
    if (lower.endsWith('.dxf') || /\bSECTION\b[\s\S]*\bENTITIES\b/.test(content)) {
      return parseDxf(content, cutSpeedMmMin);
    }
    if (lower.endsWith('.svg') || /<svg\b/i.test(content)) {
      return parseSvg(content, cutSpeedMmMin);
    }
    throw new Error('Unsupported CAD format. Please upload an .svg or .dxf file.');
  }

  return {
    parseSvg,
    parseDxf,
    analyzeCadFile,
  };
});
