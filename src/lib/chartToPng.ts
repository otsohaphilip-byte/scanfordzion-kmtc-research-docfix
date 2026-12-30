import { Chapter4Table } from '../types/kmtc';

const CHART_PALETTE = [
  '#6D1B2A',
  '#C5A059',
  '#3D5A6C',
  '#8C4A56',
  '#6B7B5C',
  '#9A7B3C',
  '#4A4042',
  '#B07A68',
];

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function renderChapter4ChartToPng(
  table: Chapter4Table
): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
  if (table.chartType === 'none' || table.rows.length === 0) return null;

  const width = 920;
  const height = 460;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // White background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Outer frame
  ctx.strokeStyle = '#E5DFD9';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(12, 12, width - 24, height - 24);

  const total = table.rows.reduce((sum, r) => sum + (Number(r.frequency) || 0), 0) || 1;
  const items = table.rows.map((r, i) => ({
    label: r.category.length > 22 ? r.category.slice(0, 20) + '…' : r.category,
    fullLabel: r.category,
    value: Number(r.frequency) || 0,
    pct: ((Number(r.frequency) || 0) / total) * 100,
    color: CHART_PALETTE[i % CHART_PALETTE.length],
  }));

  ctx.font = 'bold 18px "Times New Roman", serif';
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.fillText(table.title || table.variableLabel || 'Distribution', width / 2, 46);

  if (table.chartType === 'bar') {
    const padL = 80;
    const padR = 40;
    const padT = 80;
    const padB = 96;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const maxVal = Math.max(...items.map((x) => x.value), 1);
    const yMax = Math.ceil(maxVal * 1.15);

    // Horizontal gridlines
    ctx.strokeStyle = '#EAE4DF';
    ctx.lineWidth = 1;
    ctx.font = '13px "Times New Roman", serif';
    ctx.fillStyle = '#333333';
    ctx.textAlign = 'right';
    for (let i = 0; i <= 5; i++) {
      const yVal = (yMax / 5) * i;
      const y = padT + plotH - (yVal / yMax) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(width - padR, y);
      ctx.stroke();
      ctx.fillText(Math.round(yVal).toString(), padL - 10, y + 4);
    }

    // Axes
    ctx.strokeStyle = '#333333';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, padT + plotH);
    ctx.lineTo(width - padR, padT + plotH);
    ctx.stroke();

    const slot = plotW / items.length;
    const barW = Math.min(82, slot * 0.62);

    items.forEach((it, idx) => {
      const barH = (it.value / yMax) * plotH;
      const x = padL + idx * slot + (slot - barW) / 2;
      const y = padT + plotH - barH;
      ctx.fillStyle = it.color;
      ctx.fillRect(x, y, barW, barH);

      ctx.fillStyle = '#000000';
      ctx.font = 'bold 13px "Times New Roman", serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${it.value} (${it.pct.toFixed(1)}%)`, x + barW / 2, Math.max(padT + 14, y - 8));

      ctx.font = '13px "Times New Roman", serif';
      ctx.fillText(it.label, x + barW / 2, padT + plotH + 24);
    });
  } else if (table.chartType === 'pie') {
    const cx = 310;
    const cy = 248;
    const radius = 148;
    let start = -Math.PI / 2;

    items.forEach((it) => {
      const slice = (it.value / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, start, start + slice);
      ctx.closePath();
      ctx.fillStyle = it.color;
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();
      start += slice;
    });

    // Legend on right
    const lx = 520;
    let ly = 118;
    ctx.textAlign = 'left';
    items.forEach((it) => {
      ctx.fillStyle = it.color;
      ctx.fillRect(lx, ly - 12, 16, 16);
      ctx.fillStyle = '#000000';
      ctx.font = '15px "Times New Roman", serif';
      ctx.fillText(`${it.label}: ${it.value} (${it.pct.toFixed(1)}%)`, lx + 26, ly + 1);
      ly += 34;
    });
  } else if (table.chartType === 'line') {
    const padL = 80;
    const padR = 50;
    const padT = 80;
    const padB = 96;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const maxVal = Math.max(...items.map((x) => x.value), 1);
    const yMax = Math.ceil(maxVal * 1.15);

    ctx.strokeStyle = '#EAE4DF';
    ctx.lineWidth = 1;
    ctx.font = '13px "Times New Roman", serif';
    ctx.fillStyle = '#333333';
    ctx.textAlign = 'right';
    for (let i = 0; i <= 5; i++) {
      const yVal = (yMax / 5) * i;
      const y = padT + plotH - (yVal / yMax) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(width - padR, y);
      ctx.stroke();
      ctx.fillText(Math.round(yVal).toString(), padL - 10, y + 4);
    }

    ctx.strokeStyle = '#333333';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, padT + plotH);
    ctx.lineTo(width - padR, padT + plotH);
    ctx.stroke();

    const stepX = items.length > 1 ? plotW / (items.length - 1) : plotW / 2;
    ctx.beginPath();
    ctx.strokeStyle = '#6D1B2A';
    ctx.lineWidth = 3;
    items.forEach((it, idx) => {
      const x = items.length > 1 ? padL + idx * stepX : padL + plotW / 2;
      const y = padT + plotH - (it.value / yMax) * plotH;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    items.forEach((it, idx) => {
      const x = items.length > 1 ? padL + idx * stepX : padL + plotW / 2;
      const y = padT + plotH - (it.value / yMax) * plotH;
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#C5A059';
      ctx.fill();
      ctx.strokeStyle = '#6D1B2A';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#000000';
      ctx.font = 'bold 13px "Times New Roman", serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${it.value} (${it.pct.toFixed(1)}%)`, x, Math.max(padT + 14, y - 14));
      ctx.font = '13px "Times New Roman", serif';
      ctx.fillText(it.label, x, padT + plotH + 24);
    });
  }

  const dataUrl = canvas.toDataURL('image/png');
  return { bytes: dataUrlToUint8Array(dataUrl), width: 520, height: 260 };
}
