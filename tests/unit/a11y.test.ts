import test from 'node:test';
import assert from 'node:assert/strict';
import { palette } from '../../src/theme/tokens';

function luminance(hex: string): number {
  const value = hex.replace('#', '');
  const channels = [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16) / 255);
  const linear = channels.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4)
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(foreground: string, background: string): number {
  const a = luminance(foreground);
  const b = luminance(background);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

test('contraste AA nos pares principais do tema claro', () => {
  assert.ok(contrast(palette.text, palette.bg) >= 7, 'texto principal sobre fundo');
  assert.ok(contrast(palette.textBody, palette.card) >= 4.5, 'texto de corpo sobre card');
  assert.ok(contrast(palette.textMuted, palette.card) >= 4.5, 'texto secundário sobre card');
  assert.ok(contrast(palette.textMuted, palette.bg) >= 4.5, 'texto secundário sobre fundo');
  assert.ok(contrast(palette.brand, palette.bg) >= 4.5, 'marca como texto sobre fundo');
  assert.ok(contrast('#ffffff', palette.brand) >= 4.5, 'texto branco no botão primário');
  assert.ok(contrast(palette.danger, palette.bg) >= 4.5, 'erro como texto');
});
