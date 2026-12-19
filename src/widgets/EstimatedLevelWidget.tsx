import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { computeLevelWidgetModel, type WidgetSnapshot } from '@/utils/widgetData';
import { WIDGET_PALETTES } from './widget-theme';

/**
 * Widget "Nível estimado": valor atual da curva pela meia-vida, com a legenda
 * obrigatória "estimado, não é medição". Sem aplicação registrada mostra
 * estado vazio. Tocar abre a tela Progresso.
 */
export function EstimatedLevelWidget({ snapshot }: { snapshot: WidgetSnapshot }) {
  const palette = WIDGET_PALETTES[snapshot.themeMode];
  const model = computeLevelWidgetModel(snapshot);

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
          text="Nível estimado"
          style={{ fontSize: 11, fontWeight: '700', color: palette.accent, letterSpacing: 0.4 }}
          allowFontScaling={false}
        />
        <TextWidget
          text="VITRACK"
          style={{ fontSize: 9, fontWeight: '700', color: palette.muted, letterSpacing: 0.8 }}
          allowFontScaling={false}
        />
      </FlexWidget>

      {model.status === 'value' ? (
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', flexGap: 1 }}>
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'flex-end', flexGap: 5 }}>
            <TextWidget
              text={model.valueText}
              style={{ fontSize: 26, fontWeight: '700', color: palette.title }}
              allowFontScaling={false}
            />
            <TextWidget
              text={model.unitText}
              style={{ fontSize: 12, fontWeight: '700', color: palette.body, marginBottom: 3 }}
              allowFontScaling={false}
            />
          </FlexWidget>
          <TextWidget
            text={model.legend}
            style={{ fontSize: 10.5, fontWeight: '500', color: palette.muted }}
            maxLines={1}
            allowFontScaling={false}
          />
        </FlexWidget>
      ) : (
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', flexGap: 3 }}>
          <TextWidget
            text={model.headline}
            style={{ fontSize: 15.5, fontWeight: '700', color: palette.title }}
            maxLines={1}
            allowFontScaling={false}
          />
          <TextWidget
            text={model.legend}
            style={{ fontSize: 10.5, fontWeight: '500', color: palette.muted }}
            maxLines={1}
            allowFontScaling={false}
          />
        </FlexWidget>
      )}
    </FlexWidget>
  );
}
