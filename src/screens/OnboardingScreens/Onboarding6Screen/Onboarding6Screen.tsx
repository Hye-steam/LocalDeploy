import React, {useEffect, useRef, useState} from 'react';
import {Platform, Text, View} from 'react-native';
import DeviceInfo from 'react-native-device-info';
import {observer} from 'mobx-react';

import {modelStore, uiStore} from '../../../store';
import {useTheme} from '../../../hooks';
import {
  entryId,
  recommendedTierForDeviceTier,
  resolvePalForTopic,
  resolveRecommendedEntry,
} from '../../../store/onboarding/onboardingPals';
import {
  classify,
  type ClassifyPlatform,
} from '../../../services/deviceRules/classify';
import {parseDeviceRules} from '../../../services/deviceRules/parse';
import {readDeviceSignals} from '../../../services/deviceRules/signals';
import type {Tier} from '../../../services/deviceRules/types';
import androidRulesRaw from '../../../store/bundledDeviceRules/rules.android.json';
import iosRulesRaw from '../../../store/bundledDeviceRules/rules.ios.json';
import {OnboardingScaffold} from '../components/OnboardingScaffold';
import {OnboardingBottomBar} from '../components/OnboardingBottomBar';
import {ItalicAccentTitle} from '../components/ItalicAccentTitle';
import {DeviceInfoChip} from '../components/DeviceInfoChip';
import {ModelRadioGroup, type ModelOption} from '../components/ModelRadioGroup';
import {PipMascot} from '../illustrations/PipMascot';
import {useOnboardingHandlers} from '../useOnboardingHandlers';
import {createStyles} from './styles';

const formatSize = (bytes: number | undefined): string => {
  if (!bytes || bytes <= 0) {
    return '';
  }
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) {
    return `${gb.toFixed(1)} GB`;
  }
  return `${Math.round(bytes / (1024 * 1024))} MB`;
};

export const Onboarding6Screen: React.FC = observer(() => {
  const {l10n, goBack, finish, isFinishing} = useOnboardingHandlers(6);
  const theme = useTheme();
  const styles = createStyles(theme);
  const t = l10n.onboarding;
  const topic = uiStore.onboardingState.selectedTopic;
  const pal = resolvePalForTopic(topic);
  const selectedId = uiStore.onboardingState.selectedModelId;

  // Device-aware recommendation: classify (RAM band x SoC) picks the tier —
  // low RAM -> quick, mid -> balanced, high/flagship -> best. Prefer the
  // tier ModelStore already resolved; on first launch it may not be set
  // yet, so classify here from the bundled rules floor. Any failure keeps
  // the static Balanced fallback (recommendedTierForDeviceTier(null)).
  const [classifiedTier, setClassifiedTier] = useState<Tier | null>(null);
  const deviceTier = modelStore.deviceTier ?? classifiedTier;
  const recommendedTier = recommendedTierForDeviceTier(deviceTier);
  useEffect(() => {
    if (modelStore.deviceTier) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const signals = await readDeviceSignals();
        const bundledRaw =
          Platform.OS === 'ios' ? iosRulesRaw : androidRulesRaw;
        const rules = parseDeviceRules(bundledRaw, DeviceInfo.getVersion());
        const tier = classify(
          signals,
          rules.classifier,
          Platform.OS as ClassifyPlatform,
        );
        if (!cancelled) {
          setClassifiedTier(tier);
        }
      } catch {
        // Keep the Balanced fallback.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Pre-select the recommended tier on first arrival so the Download CTA
  // is enabled immediately. Re-seed when the topic (and thus the pal)
  // changes, or when the async classify result lands — unless the user
  // already tapped a tier themselves.
  const userPickedRef = useRef(false);
  useEffect(() => {
    userPickedRef.current = false;
  }, [pal.key]);
  useEffect(() => {
    const inPalList = pal.models.some(m => entryId(m) === selectedId);
    if (!inPalList || !userPickedRef.current) {
      uiStore.setOnboardingModelId(
        entryId(resolveRecommendedEntry(pal, deviceTier)),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pal.key, recommendedTier]);

  const canFinish = selectedId !== null && !isFinishing;
  const isDownloaded = (id: string): boolean =>
    !!modelStore.models.find(m => m.id === id)?.isDownloaded;
  const options: ModelOption[] = pal.models.map(entry => {
    const id = entryId(entry);
    const sizeSegment = formatSize(entry.sizeBytes);
    const downloaded = isDownloaded(id);
    const segments = [entry.displayName];
    if (sizeSegment) {
      segments.push(sizeSegment);
    }
    if (downloaded) {
      segments.push(t.screen6.downloaded);
    }
    return {
      id,
      title: t.screen6.modelTier[entry.tier],
      subtitle: segments.join(' · '),
      recommended: entry.tier === recommendedTier,
    };
  });
  const pickedEntry = selectedId
    ? pal.models.find(m => entryId(m) === selectedId)
    : undefined;
  const pickedDownloaded = selectedId ? isDownloaded(selectedId) : false;
  const sizeLabel = formatSize(pickedEntry?.sizeBytes);
  const palBody = t.screen6.pal[pal.key].body;
  const primaryLabel = pickedDownloaded
    ? t.screen6.useTemplate.replace('{{name}}', pal.name)
    : sizeLabel
      ? t.screen6.ctaTemplate
          .replace('{{name}}', pal.name)
          .replace('{{size}}', sizeLabel)
      : t.screen6.cta.replace('{{name}}', pal.name);
  const subtitle = t.screen6.subtitleTemplate.replace('{{name}}', pal.name);
  return (
    <OnboardingScaffold
      step={6}
      layout="top"
      content={
        <>
          <View style={styles.header}>
            <PipMascot width={66} />
            <ItalicAccentTitle title={pal.name} align="center" />
            <Text style={styles.palBody}>{palBody}</Text>
          </View>
          <DeviceInfoChip
            ramSuffix={t.screen6.deviceRamSuffix}
            freeSuffix={t.screen6.deviceFreeSuffix}
          />
          <View style={styles.options}>
            <Text style={styles.subtitle}>{subtitle}</Text>
            <ModelRadioGroup
              options={options}
              selectedId={selectedId}
              recommendedBadgeLabel={t.screen6.recommended}
              onSelect={id => {
                userPickedRef.current = true;
                uiStore.setOnboardingModelId(id);
              }}
            />
          </View>
        </>
      }
      bottomBar={
        <OnboardingBottomBar
          primaryLabel={primaryLabel}
          primaryGlyph={pickedDownloaded ? 'arrow-right' : 'download'}
          primaryGlyphPosition={pickedDownloaded ? 'trailing' : 'leading'}
          primaryDisabled={!canFinish}
          onPrimary={finish}
          onBack={goBack}
          backAccessibilityLabel={t.back}
        />
      }
    />
  );
});
