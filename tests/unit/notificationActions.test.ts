import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APPLY_ACTION_ID,
  DEFAULT_NOTIFICATION_ACTION,
  DEFAULT_SNOOZE_MINUTES,
  MAX_SNOOZES,
  NOTIFICATION_CATEGORY,
  SNOOZE_ACTION_ID,
  categoryIdentifierFor,
  formatSnoozeDuration,
  isStaleSnoozeNotification,
  mapNotificationResponse,
  normalizeSnoozeMinutes,
  notificationRouteFor,
  planSnooze,
  reminderKindFromContent,
  snoozeActionTitle,
} from '../../src/utils/notificationActions';

function response(actionIdentifier: string, content: any, date = 1_000) {
  return {
    actionIdentifier,
    notification: {
      date,
      request: { identifier: 'req-1', content },
    },
  };
}

test('ids de categoria nao usam hifen nem dois-pontos e ficam alinhados ao patch nativo', () => {
  for (const id of Object.values(NOTIFICATION_CATEGORY)) {
    assert.match(id, /^[A-Za-z0-9_]+$/);
  }
  assert.deepEqual(NOTIFICATION_CATEGORY, {
    injection: 'vitrack_injection',
    injectionFinal: 'vitrack_injection_final',
    medication: 'vitrack_medication',
    medicationFinal: 'vitrack_medication_final',
    snoozeOnly: 'vitrack_snooze_only',
  });
});

test('tempo de adiamento aceita 30/60/120 e cai em 60 no restante', () => {
  assert.equal(DEFAULT_SNOOZE_MINUTES, 60);
  assert.equal(normalizeSnoozeMinutes(30), 30);
  assert.equal(normalizeSnoozeMinutes('120'), 120);
  assert.equal(normalizeSnoozeMinutes('60'), 60);
  assert.equal(normalizeSnoozeMinutes(15), 60);
  assert.equal(normalizeSnoozeMinutes(undefined), 60);
  assert.equal(formatSnoozeDuration(30), '30 min');
  assert.equal(formatSnoozeDuration(60), '1 h');
  assert.equal(formatSnoozeDuration(120), '2 h');
  assert.equal(snoozeActionTitle(60), 'Adiar 1 h');
  assert.equal(snoozeActionTitle(30), 'Adiar 30 min');
});

test('categoria: injeção/remédio têm adiar e aplicar; rotina só adiar; final sem adiar', () => {
  assert.equal(categoryIdentifierFor('injection', 0), NOTIFICATION_CATEGORY.injection);
  assert.equal(categoryIdentifierFor('injection', 1), NOTIFICATION_CATEGORY.injection);
  assert.equal(categoryIdentifierFor('injection', 2), NOTIFICATION_CATEGORY.injectionFinal);
  assert.equal(categoryIdentifierFor('medication', 0), NOTIFICATION_CATEGORY.medication);
  assert.equal(categoryIdentifierFor('medication', 2), NOTIFICATION_CATEGORY.medicationFinal);
  assert.equal(categoryIdentifierFor('routine', 0, { routineAllowed: true }), NOTIFICATION_CATEGORY.snoozeOnly);
  assert.equal(categoryIdentifierFor('routine', 1, { routineAllowed: true }), NOTIFICATION_CATEGORY.snoozeOnly);
  assert.equal(categoryIdentifierFor('routine', 2, { routineAllowed: true }), undefined);
});

test('limita a 2 adiamentos por lembrete', () => {
  const first = planSnooze('injection', { snoozeCount: 0 });
  assert.deepEqual(first, {
    allowed: true,
    nextCount: 1,
    categoryIdentifier: NOTIFICATION_CATEGORY.injection,
  });
  const second = planSnooze('injection', { snoozeCount: 1 });
  assert.equal(second.allowed, true);
  assert.equal(second.nextCount, 2);
  assert.equal(second.categoryIdentifier, NOTIFICATION_CATEGORY.injectionFinal);
  const third = planSnooze('injection', { snoozeCount: MAX_SNOOZES });
  assert.equal(third.allowed, false);
  assert.equal(third.categoryIdentifier, NOTIFICATION_CATEGORY.injectionFinal);

  const routineFinal = planSnooze('routine', { snoozeCount: 2 }, { routineAllowed: true });
  assert.equal(routineFinal.allowed, false);
  assert.equal(routineFinal.categoryIdentifier, undefined);
});

test('identifica o tipo pelo data.kind e pelos títulos antigos', () => {
  assert.equal(reminderKindFromContent({ data: { kind: 'injection-reminder' }, title: 'x' }), 'injection');
  assert.equal(reminderKindFromContent({ data: { kind: 'vital-medication' } }), 'medication');
  assert.equal(reminderKindFromContent({ data: { kind: 'routine-reminder' } }), 'routine');
  assert.equal(reminderKindFromContent({ title: 'Hora da injeção — Ozempic' }), 'injection');
  assert.equal(reminderKindFromContent({ title: 'Hora do remédio — Losartana' }), 'medication');
  assert.equal(reminderKindFromContent({ title: 'Hora de beber água' }), 'routine');
  assert.equal(reminderKindFromContent({ title: 'Hora de medir a pressão' }), 'routine');
  assert.equal(reminderKindFromContent({ title: 'Estoque acabando' }), null);
});

test('toque em lembrete de injeção leva para o registro da dose', () => {
  const content = {
    title: 'Hora da injeção — Ozempic',
    data: { kind: 'injection-reminder', injectionId: 'inj_123', snoozeCount: 0 },
  };
  assert.deepEqual(mapNotificationResponse(response(DEFAULT_NOTIFICATION_ACTION, content)), {
    action: 'open',
    kind: 'injection',
    route: '/injection/inj_123',
  });
  assert.deepEqual(mapNotificationResponse(response(APPLY_ACTION_ID, content)), {
    action: 'open',
    kind: 'injection',
    route: '/injection/inj_123',
  });
  const withoutId = mapNotificationResponse(
    response(DEFAULT_NOTIFICATION_ACTION, { data: { kind: 'injection-reminder' } })
  );
  assert.equal(withoutId.route, '/injections');
  const unsafeId = notificationRouteFor('injection', {
    data: { kind: 'injection-reminder', injectionId: '../admin' },
  });
  assert.equal(unsafeId, '/injections');
});

test('adiar não abre tela e mantém o tipo', () => {
  const injection = mapNotificationResponse(
    response(SNOOZE_ACTION_ID, {
      title: 'Hora da injeção — Ozempic',
      data: { kind: 'injection-reminder', snoozeCount: 1 },
    })
  );
  assert.deepEqual(injection, { action: 'snooze', kind: 'injection' });

  const water = mapNotificationResponse(
    response(SNOOZE_ACTION_ID, {
      title: 'Hora de beber água',
      data: { kind: 'routine-reminder', routine: 'water', snoozeCount: 0 },
    })
  );
  assert.deepEqual(water, { action: 'snooze', kind: 'routine' });

  const weekly = mapNotificationResponse(
    response(SNOOZE_ACTION_ID, {
      title: 'Hora de se pesar',
      data: { kind: 'routine-reminder', routine: 'weekly-weight' },
    })
  );
  assert.equal(weekly.action, 'none');
});

test('remédio diário e rotina abrem a tela correspondente', () => {
  assert.equal(
    mapNotificationResponse(
      response(DEFAULT_NOTIFICATION_ACTION, {
        data: { kind: 'vital-medication', medicationId: 'm1' },
      })
    ).route,
    '/vitals'
  );
  assert.equal(
    mapNotificationResponse(
      response(DEFAULT_NOTIFICATION_ACTION, {
        data: { kind: 'routine-reminder', routine: 'water' },
      })
    ).route,
    '/daily-log'
  );
  assert.equal(
    mapNotificationResponse(
      response(DEFAULT_NOTIFICATION_ACTION, {
        data: { kind: 'routine-reminder', routine: 'pressure' },
      })
    ).route,
    '/vitals'
  );
  assert.equal(
    mapNotificationResponse(
      response(DEFAULT_NOTIFICATION_ACTION, {
        data: { kind: 'routine-reminder', routine: 'weekly-measures' },
      })
    ).route,
    '/measurements'
  );
  assert.equal(
    mapNotificationResponse(
      response(DEFAULT_NOTIFICATION_ACTION, {
        data: { kind: 'routine-reminder', routine: 'stock' },
      })
    ).route,
    '/inventory'
  );
});

test('resposta de snooze antiga demais é considerada vencida', () => {
  const now = 10_000_000;
  assert.equal(isStaleSnoozeNotification(now - 10 * 60 * 1000, now, 60), false);
  assert.equal(isStaleSnoozeNotification(now - 70 * 60 * 1000, now, 60), true);
  assert.equal(isStaleSnoozeNotification(now - 70 * 60 * 1000, now, 120), false);
  assert.equal(isStaleSnoozeNotification(null, now, 60), false);
});
