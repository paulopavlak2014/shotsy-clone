'use client';

import { useMemo, useState } from 'react';
import { View, Text, ScrollView, RefreshControl, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Card, Button, WeightChart, BodySiteMap, BODY_SITES, AppIcon, medIconName, type AppIconName } from '@/components/ui';
import { useActiveMedication, useNextInjection, useLatestWeight, useActiveSideEffects, useWeightEntries, useInjections, useSideEffects, useDailyLogs, useSettings, useInventory, useLatestVitalSigns } from '@/hooks';
import { formatCurrency, formatDate, formatDateOnly, formatDose, frequencyLabel } from '@/utils/format';
import { formatGlucose, formatPressure } from '@/utils/vitals';
import { totalSpent } from '@/utils/inventory';
import { buildInsights } from '@/utils/insights';
import { themed, useTheme } from '@/theme';

const DAY = 24 * 60 * 60 * 1000;
const PERIODS = [7, 30, 90] as const;
type Period = (typeof PERIODS)[number];

const SEVERITY_LABEL: Record<string, string> = {
  mild: 'Leve',
  moderate: 'Moderado',
  severe: 'Severo',
};

export default function Dashboard() {
  useTheme(); // assina mudanças de tema — as cores vêm de themed()

  const router = useRouter();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [period, setPeriod] = useState<Period>(30);

  const { data: activeMed, isLoading: medLoading } = useActiveMedication();
  const { data: nextInjection, isLoading: injLoading } = useNextInjection(activeMed?.id);
  const { data: latestWeight } = useLatestWeight();
  const { data: activeSideEffects } = useActiveSideEffects(activeMed?.id);
  const { data: entries = [] } = useWeightEntries();
  const { data: injections = [] } = useInjections(activeMed?.id);
  const { data: sideEffects = [] } = useSideEffects(activeMed?.id);
  const { data: dailyLogs = [] } = useDailyLogs(180);
  const { data: settings } = useSettings();
  const { data: inventory = [] } = useInventory(activeMed?.id);
  const { data: latestVitals } = useLatestVitalSigns();

  // Atualização real: invalida as consultas em vez de esperar 1 segundo fixo.
  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await queryClient.invalidateQueries();
    } finally {
      setRefreshing(false);
    }
  };

  const periodData = useMemo(() => {
    const since = Date.now() - period * DAY;

    const periodInjections = injections.filter(
      (i) => (i.administeredAt ?? i.scheduledAt) >= since
    );
    const done = periodInjections.filter((i) => i.status === 'administered').length;
    const missed = periodInjections.filter(
      (i) => i.status === 'missed' || i.status === 'skipped'
    ).length;
    const adherence = done + missed > 0 ? Math.round((done / (done + missed)) * 100) : null;

    const weights = entries
      .filter((e) => e.measuredAt >= since)
      .sort((a, b) => a.measuredAt - b.measuredAt);
    const change =
      weights.length > 1 ? Math.round((weights[weights.length - 1].weight - weights[0].weight) * 10) / 10 : null;
    const changePercent =
      change != null && weights[0].weight > 0
        ? Math.round((change / weights[0].weight) * 1000) / 10
        : null;

    const events = [
      ...periodInjections
        .filter((i) => i.status !== 'pending')
        .map((i) => ({
          key: `inj-${i.id}`,
          at: i.administeredAt ?? i.scheduledAt,
          icon: 'water',
          title: i.status === 'administered' ? 'Injeção registrada' : 'Injeção pulada',
          detail: `${formatDose(i.dose, i.doseUnit)}${i.site ? ` • ${i.site.replace('_', ' ')}` : ''}`,
        })),
      ...sideEffects
        .filter((se) => se.startedAt >= since)
        .map((se) => ({
          key: `se-${se.id}`,
          at: se.startedAt,
          icon: 'alert-circle',
          title: `Efeito: ${se.name}`,
          detail: SEVERITY_LABEL[se.severity] ?? se.severity,
        })),
      ...weights.map((w) => ({
        key: `weight-${w.id}`,
        at: w.measuredAt,
        icon: 'scale',
        title: 'Peso registrado',
        detail: formatDose(w.weight, 'kg'),
      })),
    ]
      .sort((a, b) => b.at - a.at)
      .slice(0, 8);

    return { periodInjections, done, missed, adherence, weights, change, changePercent, events };
  }, [period, injections, sideEffects, entries]);

  const siteStats = useMemo(
    () =>
      BODY_SITES.map((site) => {
        const applications = injections.filter(
          (injection) => injection.status === 'administered' && injection.site === site.id
        );
        const lastAt = applications.reduce(
          (max, injection) => Math.max(max, injection.administeredAt ?? 0),
          0
        );
        return { ...site, count: applications.length, lastAt };
      }),
    [injections]
  );

  const recommendedSite = useMemo(
    () => siteStats.reduce((least, site) => (site.count < least.count ? site : least), siteStats[0]),
    [siteStats]
  );

  const lastUsedSite = useMemo(
    () =>
      siteStats
        .filter((site) => site.lastAt > 0)
        .sort((a, b) => b.lastAt - a.lastAt)[0] ?? null,
    [siteStats]
  );

  const insights = useMemo(
    () =>
      buildInsights({
        injections: injections.map((injection) => ({
          at: injection.administeredAt ?? injection.scheduledAt,
          dose: injection.dose,
          status: injection.status ?? 'pending',
        })),
        sideEffects,
        weights: entries.map((entry) => ({ measuredAt: entry.measuredAt, weight: entry.weight })),
        dailyLogs,
      }),
    [injections, sideEffects, entries, dailyLogs]
  );

  if (medLoading || injLoading) {
    return (
      <View style={styles.loading}>
        <Text style={styles.loadingText}>Carregando dashboard...</Text>
      </View>
    );
  }

  const timeUntilNext = nextInjection ? nextInjection.scheduledAt - Date.now() : null;
  const isOverdue = timeUntilNext !== null && timeUntilNext < 0;
  const hoursUntil = timeUntilNext !== null ? Math.floor(timeUntilNext / 3600000) : null;
  const daysUntil = hoursUntil !== null ? Math.floor(hoursUntil / 24) : null;
  const countdown =
    hoursUntil === null
      ? null
      : hoursUntil < 1
      ? 'em menos de 1 hora'
      : hoursUntil < 24
      ? `em ${hoursUntil} h`
      : `em ${daysUntil} d ${hoursUntil % 24} h`;

  const sortedWeights = [...entries].sort((a, b) => a.measuredAt - b.measuredAt);
  const startWeight = sortedWeights[0]?.weight ?? null;
  const currentWeight = latestWeight?.weight ?? null;
  const totalLost =
    startWeight != null && currentWeight != null
      ? Math.round((startWeight - currentWeight) * 10) / 10
      : null;
  const goalRaw = Number(settings?.weightGoalKg);
  const goalKg = Number.isFinite(goalRaw) && goalRaw > 0 ? goalRaw : null;
  const toGoal =
    goalKg != null && currentWeight != null
      ? Math.round((currentWeight - goalKg) * 10) / 10
      : null;
  const weekAgoTs = Date.now() - 7 * DAY;
  const weekEntry = [...entries]
    .filter((entry) => entry.measuredAt <= weekAgoTs)
    .sort((a, b) => b.measuredAt - a.measuredAt)[0];
  const weekChange =
    weekEntry && currentWeight != null
      ? Math.round((currentWeight - weekEntry.weight) * 10) / 10
      : null;
  const weekLabel = weekEntry
    ? Date.now() - weekEntry.measuredAt > 10 * DAY
      ? `desde ${formatDateOnly(weekEntry.measuredAt)}`
      : 'na última semana'
    : '';
  const treatmentDays = activeMed
    ? Math.max(0, Math.floor((Date.now() - activeMed.startDate) / DAY))
    : null;
  const treatmentLabel =
    treatmentDays == null
      ? ''
      : treatmentDays < 1
      ? 'Iniciado hoje'
      : treatmentDays === 1
      ? '1 dia em tratamento'
      : `${Math.floor(treatmentDays / 30)} meses e ${treatmentDays % 30} dias em tratamento`;
  const nextLabel = !nextInjection
    ? 'Sem agenda'
    : isOverdue
    ? 'Atrasada'
    : daysUntil === 0
    ? 'Hoje'
    : daysUntil === 1
    ? 'Amanhã'
    : `em ${daysUntil} dias`;
  const spent = totalSpent(inventory);
  const dosesApplied = injections.filter((injection) => injection.status === 'administered').length;
  const moodPoints = [...dailyLogs]
    .filter((entry) => entry.mood != null)
    .slice(0, 14)
    .reverse();

  return (
    <ScrollView
      style={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#16a34a']} />}
      contentContainerStyle={styles.content}
    >
      {/* Cabeçalho + período */}
      <View style={styles.topRow}>
        <View style={styles.topInfo}>
          <Text style={styles.pageTitle}>Visão geral</Text>
          <Text style={styles.pageSubtitle}>
            {activeMed
              ? `${activeMed.name} • ${formatDose(activeMed.currentDose, activeMed.doseUnit)}`
              : 'Acompanhamento GLP-1'}
          </Text>
        </View>
        <View style={styles.periodRow}>
          {PERIODS.map((p) => (
            <TouchableOpacity
              key={p}
              onPress={() => setPeriod(p)}
              style={[styles.periodButton, period === p && styles.periodButtonActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: period === p }}
              accessibilityLabel={`Últimos ${p} dias`}
            >
              <Text style={[styles.periodLabel, period === p && styles.periodLabelActive]}>{p}d</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Próxima Injeção - Card Principal */}
      {activeMed && (
        <Card style={styles.mainCard}>
          <View style={styles.mainCardHeader}>
            <View style={styles.medInfo}>
              <View style={[styles.medIcon, { backgroundColor: activeMed.color + '20' }]}>
                <AppIcon name={medIconName(activeMed.icon)} size={22} />
              </View>
              <View>
                <Text style={styles.medName}>
                  {activeMed.name}
                  {activeMed.brandName && activeMed.brandName !== activeMed.name ? ` (${activeMed.brandName})` : ''}
                </Text>
                <Text style={styles.medDose}>
                  {formatDose(activeMed.currentDose, activeMed.doseUnit)} •{' '}
                  {activeMed.intervalDays
                    ? `a cada ${activeMed.intervalDays} dias`
                    : frequencyLabel(activeMed.frequency)}
                  {activeMed.holdDose ? ' • dose mantida' : ''}
                </Text>
              </View>
            </View>
            <Button variant="primary" size="small" onPress={() => router.push('/injections')}>
              Ver histórico
            </Button>
          </View>

          {nextInjection && (
            <View style={styles.nextInjectionCard}>
              <View style={styles.nextInjStatus}>
                <View style={[styles.statusDot, { backgroundColor: isOverdue ? '#ef4444' : '#16a34a' }]} />
                <Text style={[styles.nextInjLabel, { color: isOverdue ? '#ef4444' : '#16a34a' }]}>
                  {isOverdue ? 'Injeção atrasada' : 'Próxima injeção'}
                </Text>
              </View>
              <Text style={styles.nextInjDate}>{formatDate(nextInjection.scheduledAt)}</Text>
              {!isOverdue && countdown && (
                <Text style={styles.nextInjCountdown}>{countdown}</Text>
              )}
              <View style={styles.nextInjActions}>
                <Button
                  variant={isOverdue ? 'destructive' : 'primary'}
                  size="small"
                  onPress={() => router.push(`/injection/${nextInjection.id}`)}
                  style={styles.actionBtn}
                >
                  {isOverdue ? 'Registrar agora' : 'Registrar injeção'}
                </Button>
                <Button variant="outline" size="small" onPress={() => router.push('/injection-sites')}>
                  <AppIcon name="sync" size={16} color="#16a34a" />
                  <Text> Rotação</Text>
                </Button>
              </View>
            </View>
          )}

          {!nextInjection && (
            <View style={styles.noInjCard}>
              <Text style={styles.noInjText}>Nenhuma injeção agendada</Text>
              <Button variant="outline" onPress={() => router.push('/dose-planner')}>
                Planejar doses
              </Button>
            </View>
          )}
        </Card>
      )}

      {activeMed && (
        <Card style={styles.siteCard}>
          <View style={styles.siteInfo}>
            <Text style={styles.siteTitle}>Onde aplicar</Text>
            <Text style={styles.siteName}>{recommendedSite.label}</Text>
            <Text style={styles.siteHint}>
              {recommendedSite.count === 0
                ? 'Ainda não usado'
                : `Usado ${recommendedSite.count}x`}{' '}
              · alterne os lados a cada aplicação
            </Text>
            <Button variant="outline" size="small" onPress={() => router.push('/injection-sites')}>
              Ver rotação
            </Button>
          </View>
          <BodySiteMap
            height={200}
            recommendedId={recommendedSite.id}
            lastUsedId={lastUsedSite?.id}
            onSelect={() => router.push('/injection-sites')}
          />
        </Card>
      )}

      {!activeMed && (
        <Card style={styles.emptyCard}>
          <View style={styles.emptyContent}>
            <AppIcon name="medkit" size={44} />
            <Text style={styles.emptyTitle}>Nenhum medicamento configurado</Text>
            <Text style={styles.emptyDesc}>Adicione seu primeiro medicamento para começar</Text>
            <Button variant="primary" onPress={() => router.push('/settings')}>
              Configurar medicamento
            </Button>
          </View>
        </Card>
      )}

      {/* Resumo */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Resumo</Text>
        <View style={styles.metricGrid}>
          <Card style={styles.metricCard}>
            <View style={styles.metricHeader}>
              <Text style={styles.metricLabel}>Peso inicial</Text>
              <AppIcon name="scale" size={18} />
            </View>
            <Text style={styles.metricValue}>
              {startWeight != null ? formatDose(startWeight, 'kg') : '—'}
            </Text>
          </Card>

          <Card style={styles.metricCard}>
            <View style={styles.metricHeader}>
              <Text style={styles.metricLabel}>Peso atual</Text>
              <AppIcon name="scale" size={18} />
            </View>
            <Text style={styles.metricValue}>
              {currentWeight != null ? formatDose(currentWeight, 'kg') : '—'}
            </Text>
            <Text style={styles.metricSub}>
              {toGoal != null
                ? `${formatDose(Math.abs(toGoal), 'kg')} para a meta`
                : 'Defina uma meta em Progresso'}
            </Text>
          </Card>

          <Card style={styles.metricCard}>
            <View style={styles.metricHeader}>
              <Text style={styles.metricLabel}>Perda total</Text>
              <AppIcon name="trending-down" size={18} />
            </View>
            <Text
              style={[
                styles.metricValue,
                {
                  color:
                    totalLost == null
                      ? '#18181b'
                      : totalLost > 0
                      ? '#16a34a'
                      : totalLost < 0
                      ? '#ef4444'
                      : '#18181b',
                },
              ]}
            >
              {totalLost == null
                ? '—'
                : `${totalLost > 0 ? '-' : totalLost < 0 ? '+' : ''}${formatDose(Math.abs(totalLost), 'kg')}`}
            </Text>
            <Text style={styles.metricSub}>
              {weekChange != null
                ? `${weekChange > 0 ? '+' : ''}${formatDose(weekChange, 'kg')} ${weekLabel}`
                : 'sem registro na semana'}
            </Text>
          </Card>

          <Card style={styles.metricCard}>
            <View style={styles.metricHeader}>
              <Text style={styles.metricLabel}>Próxima dose</Text>
              <AppIcon name="calendar" size={18} />
            </View>
            <Text style={[styles.metricValue, { color: isOverdue ? '#ef4444' : '#3b82f6' }]}>
              {nextLabel}
            </Text>
            <Text style={styles.metricSub}>{treatmentLabel}</Text>
          </Card>
        </View>
      </View>

      {spent > 0 && (
        <Card style={styles.investCard}>
          <View style={styles.metricHeader}>
            <Text style={styles.metricLabel}>Investimento total</Text>
            <AppIcon name="card" size={18} />
          </View>
          <View style={styles.investRow}>
            <Text style={styles.investValue}>{formatCurrency(spent)}</Text>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.investDoses}>{dosesApplied}</Text>
              <Text style={styles.metricSub}>doses aplicadas</Text>
            </View>
          </View>
          <Text style={styles.metricSub}>Com base nos itens de estoque cadastrados.</Text>
        </Card>
      )}

      {/* Registro rápido */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Registro rápido</Text>
        <View style={styles.quickGrid}>
          {[
            { icon: 'water', title: 'Nova dose', to: '/injections' },
            { icon: 'scale', title: 'Novo peso', to: '/progress' },
            { icon: 'alert-circle', title: 'Sintomas', to: '/side-effects' },
            { icon: 'book', title: 'Diário', to: '/daily-log' },
            { icon: 'cube', title: 'Estoque', to: '/inventory' },
            { icon: 'sync', title: 'Rotação', to: '/injection-sites' },
          ].map((action) => (
            <Card key={action.to} onPress={() => router.push(action.to)} style={styles.quickCard}>
              <View style={styles.quickIconBox}>
                <AppIcon name={action.icon as AppIconName} size={18} color="#16a34a" />
              </View>
              <Text style={styles.quickTitle}>{action.title}</Text>
              <Text style={styles.quickPlus}>+</Text>
            </Card>
          ))}
        </View>
      </View>

      {/* Medidas */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Medidas</Text>
        <View style={styles.metricGrid}>
          <Card style={styles.measureCard}>
            <View style={styles.metricHeader}>
              <Text style={styles.metricLabel}>Humor</Text>
              <AppIcon name="happy" size={18} />
            </View>
            {moodPoints.length === 0 ? (
              <Text style={styles.metricSub}>Sem registros no diário.</Text>
            ) : (
              <>
                <View style={styles.moodBars}>
                  {moodPoints.map((entry) => (
                    <View
                      key={entry.logDate}
                      style={[styles.moodBar, { height: 6 + (entry.mood ?? 1) * 7 }]}
                    />
                  ))}
                </View>
                <Text style={styles.metricSub}>Últimos {moodPoints.length} registro(s)</Text>
              </>
            )}
          </Card>

          <Card style={styles.measureCard} onPress={() => router.push('/progress')}>
            <View style={styles.metricHeader}>
              <Text style={styles.metricLabel}>Peso</Text>
              <AppIcon name="scale" size={18} />
            </View>
            <Text style={styles.metricValue}>
              {currentWeight != null ? formatDose(currentWeight, 'kg') : '—'}
            </Text>
            <Text style={styles.metricSub}>
              {weekChange != null
                ? `${weekChange > 0 ? '+' : ''}${formatDose(weekChange, 'kg')} ${weekLabel || 'em 7 dias'}`
                : 'toque para registrar'}
            </Text>
          </Card>

          <Card style={styles.measureCard} onPress={() => router.push('/vitals')}>
            <View style={styles.metricHeader}>
              <Text style={styles.metricLabel}>Pressão</Text>
              <AppIcon name="pulse" size={18} color="#3b82f6" />
            </View>
            <Text style={styles.metricValue}>
              {formatPressure(latestVitals?.pressure?.systolic, latestVitals?.pressure?.diastolic) ??
                '—'}
            </Text>
            <Text style={styles.metricSub}>
              {latestVitals?.pressure
                ? formatDate(latestVitals.pressure.measuredAt, true)
                : 'toque para medir'}
            </Text>
          </Card>

          <Card style={styles.measureCard} onPress={() => router.push('/vitals')}>
            <View style={styles.metricHeader}>
              <Text style={styles.metricLabel}>Glicemia</Text>
              <AppIcon name="water" size={18} color="#f97316" />
            </View>
            <Text style={styles.metricValue}>
              {latestVitals?.glucose
                ? formatGlucose(
                    latestVitals.glucose.glucose,
                    (latestVitals.glucose.unit as 'mg/dL' | 'mmol/L') ?? 'mg/dL'
                  )
                : '—'}
            </Text>
            <Text style={styles.metricSub}>
              {latestVitals?.glucose
                ? formatDate(latestVitals.glucose.measuredAt, true)
                : 'toque para medir'}
            </Text>
          </Card>
        </View>
      </View>

      {/* Efeitos ativos */}
      {activeSideEffects && activeSideEffects.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Efeitos ativos</Text>
          <View style={styles.list}>
            {activeSideEffects.slice(0, 3).map((se) => (
              <Card key={se.id} style={styles.seCard}>
                <View style={styles.seHeader}>
                  <Text style={styles.seName}>{se.name}</Text>
                  <Text style={[styles.seSeverity, { backgroundColor: se.severity === 'severe' ? '#fef2f2' : se.severity === 'moderate' ? '#fff7ed' : '#dcfce7', color: se.severity === 'severe' ? '#ef4444' : se.severity === 'moderate' ? '#f97316' : '#16a34a' }]}>
                    {SEVERITY_LABEL[se.severity] ?? se.severity}
                  </Text>
                </View>
                <Text style={styles.seDate}>Iniciado em {formatDate(se.startedAt, true)}</Text>
              </Card>
            ))}
            {activeSideEffects.length > 3 && (
              <Button variant="ghost" size="small" onPress={() => router.push('/side-effects')}>
                Ver todos ({activeSideEffects.length})
              </Button>
            )}
          </View>
        </View>
      )}

      {/* Tendência de peso do período */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Tendência de peso</Text>
        <Card style={styles.chartCard}>
          {periodData.weights.length > 0 ? (
            <>
              <WeightChart
                points={periodData.weights.map((p) => ({ date: p.measuredAt, weight: p.weight }))}
                height={120}
              />
              <Text style={styles.chartDesc}>
                {periodData.weights.length === 1
                  ? 'Registre mais de uma medição para ver a variação.'
                  : periodData.change != null && periodData.change !== 0
                  ? `${periodData.change > 0 ? 'Ganho' : 'Perda'} de ${formatDose(Math.abs(periodData.change), 'kg')} em ${period} dias.`
                  : 'Peso estável no período.'}
              </Text>
            </>
          ) : (
            <View style={styles.emptyChart}>
              <AppIcon name="stats-chart" size={32} />
              <Text style={styles.emptyChartText}>Nenhuma medição nos últimos {period} dias</Text>
              <Button variant="outline" size="small" onPress={() => router.push('/progress')}>
                Registrar peso
              </Button>
            </View>
          )}
        </Card>
      </View>

      {/* Atividades recentes */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Atividades recentes</Text>
        <Card style={styles.activityCard}>
          {periodData.events.length === 0 ? (
            <Text style={styles.activityEmpty}>Nada registrado neste período.</Text>
          ) : (
            periodData.events.map((event) => (
              <View key={event.key} style={styles.activityRow}>
                <AppIcon name={event.icon as AppIconName} size={18} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.activityTitle}>{event.title}</Text>
                  <Text style={styles.activityDetail}>{event.detail}</Text>
                </View>
                <Text style={styles.activityWhen}>{formatDate(event.at, true)}</Text>
              </View>
            ))
          )}
        </Card>
      </View>

      {/* Insights */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Insights</Text>
        {insights.length === 0 ? (
          <Card style={styles.activityCard}>
            <Text style={styles.activityEmpty}>
              Ainda não há registros suficientes para gerar insights. Continue anotando doses,
              peso, efeitos e o diário.
            </Text>
          </Card>
        ) : (
          <View style={styles.insightList}>
            {insights.map((insight) => (
              <Card
                key={insight.id}
                style={[
                  styles.insightCard,
                  {
                    borderLeftColor:
                      insight.tone === 'positive'
                        ? '#16a34a'
                        : insight.tone === 'attention'
                        ? '#f97316'
                        : '#3b82f6',
                  },
                ]}
              >
                <Text style={styles.insightTitle}>{insight.title}</Text>
                <Text style={styles.insightDetail}>{insight.detail}</Text>
                <Text style={styles.insightBasis}>Base: {insight.basis}</Text>
              </Card>
            ))}
          </View>
        )}
        <Text style={styles.insightNote}>
          Correlações observadas nos seus próprios registros. Não indicam causa e não substituem
          orientação médica.
        </Text>
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>Shotsy • Acompanhamento GLP-1</Text>
        <Text style={styles.footerText}>Dados salvos localmente no seu dispositivo</Text>
      </View>
    </ScrollView>
  );
}

const styles = themed({
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f2f5f9' },
  loadingText: { color: '#71717a' },
  scroll: { flex: 1, backgroundColor: '#f2f5f9' },
  content: { padding: 20, paddingBottom: 96, gap: 20 },

  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  topInfo: { gap: 2 },
  pageTitle: { fontSize: 26, fontWeight: '800', color: '#18181b', letterSpacing: -0.4 },
  pageSubtitle: { fontSize: 13, color: '#71717a' },
  periodRow: { flexDirection: 'row', backgroundColor: '#eef2f7', borderRadius: 10, padding: 3, gap: 2 },
  periodButton: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  periodButtonActive: { backgroundColor: '#fff', shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 2 },
  periodLabel: { fontSize: 12.5, fontWeight: '600', color: '#71717a' },
  periodLabelActive: { color: '#16a34a', fontWeight: '700' },

  mainCard: { padding: 0, overflow: 'hidden' },
  mainCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: '#e4e9f0' },
  medInfo: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  medIcon: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  medIconText: { fontSize: 24 },
  medName: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  medDose: { fontSize: 14, color: '#71717a', marginTop: 2 },
  nextInjectionCard: { padding: 14, backgroundColor: '#f0fdf4' },
  nextInjStatus: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  nextInjLabel: { fontSize: 12.5, fontWeight: '600' },
  nextInjDate: { fontSize: 18, fontWeight: '700', color: '#18181b', marginBottom: 2 },
  nextInjCountdown: { fontSize: 12.5, color: '#16a34a', fontWeight: '600', marginBottom: 10 },
  nextInjActions: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  actionBtn: { flex: 1 },
  siteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    padding: 16,
  },
  siteInfo: { flex: 1, gap: 4 },
  siteTitle: { fontSize: 12, fontWeight: '700', color: '#71717a', textTransform: 'uppercase', letterSpacing: 0.5 },
  siteName: { fontSize: 18, fontWeight: '800', color: '#18181b' },
  siteHint: { fontSize: 12, color: '#71717a', lineHeight: 16, marginBottom: 6 },
  noInjCard: { padding: 20, alignItems: 'center', backgroundColor: '#f2f5f9' },
  noInjText: { fontSize: 16, color: '#71717a', marginBottom: 16 },
  emptyCard: { padding: 40, alignItems: 'center' },
  emptyContent: { alignItems: 'center', gap: 12 },
  emptyIcon: { fontSize: 48 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#18181b' },
  emptyDesc: { fontSize: 14, color: '#71717a', textAlign: 'center' },
  section: { gap: 12 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#18181b' },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metricCard: { flexBasis: '47%', flexGrow: 1, minWidth: 150, padding: 16, gap: 6 },
  metricHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  metricLabel: { fontSize: 13, fontWeight: '600', color: '#52525b' },
  metricValue: { fontSize: 26, fontWeight: '800', color: '#18181b', letterSpacing: -0.3 },
  metricSub: { fontSize: 11.5, color: '#71717a', lineHeight: 15 },
  investCard: { padding: 16, gap: 8 },
  investRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  investValue: { fontSize: 22, fontWeight: '800', color: '#16a34a' },
  investDoses: { fontSize: 20, fontWeight: '800', color: '#18181b' },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  quickCard: {
    flexBasis: '47%',
    flexGrow: 1,
    minWidth: 140,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
  },
  quickIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#16a34a14',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickIcon: { fontSize: 18 },
  quickTitle: { flex: 1, fontSize: 14, fontWeight: '600', color: '#18181b' },
  quickPlus: { fontSize: 20, fontWeight: '600', color: '#16a34a' },
  measureCard: { flexBasis: '47%', flexGrow: 1, minWidth: 150, padding: 16, gap: 8 },
  moodBars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 62 },
  moodBar: { flex: 1, maxWidth: 12, borderRadius: 3, backgroundColor: '#16a34a' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  actionCard: { flex: 1, minWidth: 150, alignItems: 'center', padding: 20, gap: 8 },
  actionIcon: { fontSize: 28 },
  actionTitle: { fontSize: 14, fontWeight: '600', color: '#18181b', textAlign: 'center' },
  actionDesc: { fontSize: 12, color: '#71717a', textAlign: 'center' },
  list: { gap: 8 },
  seCard: { padding: 16 },
  seHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  seName: { fontSize: 16, fontWeight: '600', color: '#18181b' },
  seSeverity: { fontSize: 11, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  seDate: { fontSize: 12, color: '#71717a' },
  chartCard: { padding: 20, alignItems: 'center' },
  chartDesc: { fontSize: 13, color: '#71717a', textAlign: 'center', marginTop: 4 },
  emptyChart: { padding: 24, alignItems: 'center', gap: 10 },
  emptyChartIcon: { fontSize: 36 },
  emptyChartText: { fontSize: 13, color: '#71717a', textAlign: 'center' },
  activityCard: { padding: 0 },
  activityRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#eef2f7' },
  activityIcon: { fontSize: 18 },
  activityTitle: { fontSize: 14, fontWeight: '600', color: '#18181b' },
  activityDetail: { fontSize: 12, color: '#71717a', marginTop: 1 },
  activityWhen: { fontSize: 11, color: '#a1a1aa' },
  activityEmpty: { padding: 20, fontSize: 13, color: '#71717a', textAlign: 'center' },
  insightList: { gap: 10 },
  insightCard: { padding: 14, borderLeftWidth: 3, gap: 6 },
  insightTitle: { fontSize: 14.5, fontWeight: '700', color: '#18181b' },
  insightDetail: { fontSize: 13, lineHeight: 19, color: '#52525b' },
  insightBasis: { fontSize: 11, color: '#71717a' },
  insightNote: { fontSize: 11, color: '#71717a', lineHeight: 15 },
  footer: { paddingTop: 20, borderTopWidth: 1, borderTopColor: '#e4e9f0', alignItems: 'center', gap: 4 },
  footerText: { fontSize: 12, color: '#a1a1aa' },
});
