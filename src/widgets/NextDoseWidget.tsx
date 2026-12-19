import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { computeNextDoseWidgetModel, type WidgetSnapshot } from '@/utils/widgetData';
import { WIDGET_PALETTES } from './widget-theme';

/**
 * Widget "Próxima dose": medicamento (ou "Próxima aplicação" quando o nome
 * está oculto), dia/hora e dose. Tocar abre o registro da dose (ou o
 * planejador quando não há agenda).
 */
export function NextDoseWidget({ snapshot }: { snapshot: WidgetSnapshot }) {
  const palette = WIDGET_PALETTES[snapshot.themeMode];
  const model = computeNextDoseWidgetModel(snapshot, snapshot.generatedAt);

  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: model.uri }}
      style={{
        width: 'match_parent',
        height: 'match_parent',
        backgroundColor: palette.background,
        borderColor: palette.border,
        borderWidth: 1,
        borderRadius: 20,
        padding: 14,
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <FlexWidget
        style={{
          width: 'match_parent',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <TextWidget
          text="Próxima dose"
          style={{ fontSize: 11, fontWeight: '700', color: palette.accent, letterSpacing: 0.4 }}
          allowFontScaling={false}
        />
        <TextWidget
          text="VITRACK"
          style={{ fontSize: 9, fontWeight: '700', color: palette.muted, letterSpacing: 0.8 }}
          allowFontScaling={false}
        />
      </FlexWidget>

      {model.empty ? (
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', flexGap: 3 }}>
          <TextWidget
            text={model.headline}
            style={{ fontSize: 17, fontWeight: '700', color: palette.title }}
            maxLines={1}
            allowFontScaling={false}
          />
          <TextWidget
            text={model.emptyHint}
            style={{ fontSize: 11.5, fontWeight: '500', color: palette.muted }}
            maxLines={1}
            allowFontScaling={false}
          />
        </FlexWidget>
      ) : (
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', flexGap: 3 }}>
          <TextWidget
            text={model.headline}
            style={{ fontSize: 17, fontWeight: '700', color: palette.title }}
            maxLines={1}
            truncate="END"
            allowFontScaling={false}
          />
          <FlexWidget
            style={{
              width: 'match_parent',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <TextWidget
              text={model.whenText}
              style={{ fontSize: 12, fontWeight: '600', color: palette.body }}
              maxLines={1}
              allowFontScaling={false}
            />
            <TextWidget
              text={model.doseText}
              style={{ fontSize: 12, fontWeight: '700', color: palette.accent }}
              maxLines={1}
              allowFontScaling={false}
            />
          </FlexWidget>
        </FlexWidget>
      )}
    </FlexWidget>
  );
}
