import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_FRONT_SITE_IDS,
  isInjectionSiteReaction,
  moveInCycle,
  reactionsBySite,
  recommendedSiteId,
  resolveRotationCycle,
  rotationQueue,
  toggleInCycle,
} from '../../src/utils/rotation';

test('ciclo ativo respeita catálogo, ordem salva e padrão', () => {
  const all = [...ALL_FRONT_SITE_IDS];
  assert.deepEqual(resolveRotationCycle(all, null), all);
  assert.deepEqual(resolveRotationCycle(all, ['arm_right', 'arm_left']), ['arm_right', 'arm_left']);
  assert.deepEqual(resolveRotationCycle(all, ['inexistente']), all);
});

test('recomendado é o menos usado e a fila começa nele', () => {
  const cycle = ['a', 'b', 'c'];
  const usages = [
    { id: 'a', count: 2, lastUsed: 10 },
    { id: 'b', count: 1, lastUsed: 20 },
    { id: 'c', count: 1, lastUsed: 30 },
  ];
  assert.equal(recommendedSiteId(cycle, usages), 'b');
  assert.deepEqual(rotationQueue(cycle, 'b'), ['b', 'c', 'a']);
  assert.equal(recommendedSiteId([], usages), null);
});

test('ordenar, mover e ativar/desativar locais no ciclo', () => {
  const cycle = ['a', 'b', 'c'];
  assert.deepEqual(moveInCycle(cycle, 'c', -1), ['a', 'c', 'b']);
  assert.deepEqual(moveInCycle(cycle, 'a', -1), cycle);
  assert.deepEqual(toggleInCycle(cycle, 'b', cycle), ['a', 'c']);
  assert.deepEqual(toggleInCycle(cycle, 'd', cycle), ['a', 'b', 'c', 'd']);
});

test('reação no local e contagem por local', () => {
  assert.equal(isInjectionSiteReaction('Reação no local da injeção'), true);
  assert.equal(isInjectionSiteReaction('Náusea'), false);
  const map = new Map<string, string | null | undefined>([
    ['i1', 'abdomen_left'],
    ['i2', 'abdomen_left'],
    ['i3', 'thigh_right'],
  ]);
  const counts = reactionsBySite(
    [
      { name: 'Reação no local da injeção', injectionId: 'i1' },
      { name: 'Reação no local da injeção', injectionId: 'i2' },
      { name: 'Reação local', injectionId: 'i3' },
      { name: 'Náusea', injectionId: 'i3' },
    ],
    map
  );
  assert.equal(counts.abdomen_left, 2);
  assert.equal(counts.thigh_right, 1);
});
