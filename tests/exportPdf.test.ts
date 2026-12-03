import assert from 'node:assert/strict';
import test from 'node:test';
import { generateAlarmHistoryPdfBlob, generateHistoryPdfBlob } from '../lib/exportPdf';

async function pageCount(blob: Blob): Promise<number> {
  const content = Buffer.from(await blob.arrayBuffer()).toString('latin1');
  const match = content.match(/\/Count\s+(\d+)/);
  assert.ok(match, 'PDF should contain a page tree count');
  return Number(match[1]);
}

async function assertPortrait(blob: Blob): Promise<void> {
  const content = Buffer.from(await blob.arrayBuffer()).toString('latin1');
  const mediaBoxes = Array.from(content.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g));
  assert.ok(mediaBoxes.length > 0, 'PDF should declare its page dimensions');
  for (const mediaBox of mediaBoxes) {
    assert.ok(
      Number(mediaBox[1]) < Number(mediaBox[2]),
      'Every PDF page should be portrait',
    );
  }
  assert.match(content, /\/PageLayout\s+\/OneColumn/, 'PDF should prefer continuous vertical scrolling');
}

test('history PDF keeps empty reports within one portrait page', async () => {
  const report = generateHistoryPdfBlob({
    unitDisplayName: 'Filling Room',
    lineLabel: 'LINE 4',
    paramLabel: 'Long temperature parameter label',
    paramTag: 'TT1001',
    unit: '°C',
    setpointText: '65.5 °C',
    presetLabel: 'Today',
    rows: [],
    boundMin: 0,
    boundMax: 100,
  });

  assert.ok(report.blob.size > 1000);
  await assertPortrait(report.blob);
  assert.equal(await pageCount(report.blob), 1);
});

test('history PDF paginates large data and wraps long metadata', async () => {
  const report = generateHistoryPdfBlob({
    unitDisplayName: 'Filling Room',
    lineLabel: 'LINE 4',
    paramLabel: 'Parameter label '.repeat(12),
    paramTag: 'TT1001',
    unit: '°C',
    setpointText: '65.5 °C',
    presetLabel: 'Custom range '.repeat(12),
    rows: Array.from({ length: 180 }, (_, index) => ({
      ts: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
      value: index / 3,
    })),
    boundMin: 0,
    boundMax: 100,
  });

  assert.ok(report.blob.size > 1000);
  await assertPortrait(report.blob);
  assert.ok(await pageCount(report.blob) > 1);
});

test('alarm PDF paginates rows with long descriptions', async () => {
  const report = generateAlarmHistoryPdfBlob({
    lineLabel: 'LINE 4',
    machine: 'mixingL4',
    statusLabel: 'Semua',
    rangeLabel: 'Semua',
    severityLabel: 'Semua',
    rows: Array.from({ length: 100 }, (_, index) => ({
      tag: `P${index}FLT`,
      description: 'Keterangan gangguan yang panjang dan harus membungkus secara rapi '.repeat(3),
      severity: index % 2 === 0 ? 'alarm' as const : 'critical' as const,
      triggeredAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
      clearedAt: new Date(Date.UTC(2026, 0, 1, 0, index + 1)).toISOString(),
    })),
  });

  assert.ok(report.blob.size > 1000);
  await assertPortrait(report.blob);
  assert.ok(await pageCount(report.blob) > 1);
});
