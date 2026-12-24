import React from 'react';
import {runInAction} from 'mobx';

import {render, waitFor} from '../../../../../jest/test-utils';

import {L10nContext} from '../../../../utils';
import {l10n} from '../../../../locales';
import {modelStore, uiStore} from '../../../../store';
import {TOPIC_TO_PAL} from '../../../../store/onboarding/onboardingPals';

import {Onboarding6Screen} from '../Onboarding6Screen';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: jest.fn(),
    goBack: jest.fn(),
    canGoBack: () => true,
  }),
}));

const renderScreen = () =>
  render(
    <L10nContext.Provider value={l10n.en}>
      <Onboarding6Screen />
    </L10nContext.Provider>,
  );

describe('Onboarding6Screen picker', () => {
  beforeEach(() => {
    (modelStore as any).deviceTier = 'mid';
    runInAction(() => {
      uiStore.onboardingState = {
        currentStep: 6,
        selectedTopic: 'education',
        selectedModelId: null,
      };
    });
  });

  it('renders the three Sage tier rows from entry fields (no defaultModels lookup)', async () => {
    const sage = TOPIC_TO_PAL.education;
    const {getByText} = renderScreen();

    await waitFor(() => {
      for (const entry of sage.models) {
        // Subtitle composes displayName with a size segment; match a
        // substring so the size suffix can flex later.
        const escaped = entry.displayName.replace(
          /[.*+?^${}()|[\]\\]/g,
          '\\$&',
        );
        expect(getByText(new RegExp(escaped))).toBeTruthy();
      }
    });
  });

  it('pre-selects the balanced tier on a mid device via setOnboardingModelId(entryId(recommended))', async () => {
    const sage = TOPIC_TO_PAL.education;
    const recommended = sage.models.find(m => m.recommended)!;
    const expectedId = `${recommended.repo}/${recommended.filename}`;

    renderScreen();

    await waitFor(() => {
      expect(uiStore.setOnboardingModelId).toHaveBeenCalledWith(expectedId);
    });
  });
  it('pre-selects the quick tier on a low device (classify-driven)', async () => {
    (modelStore as any).deviceTier = 'low';
    const sage = TOPIC_TO_PAL.education;
    const quick = sage.models.find(m => m.tier === 'quick')!;
    const expectedId = `${quick.repo}/${quick.filename}`;

    renderScreen();

    await waitFor(() => {
      expect(uiStore.setOnboardingModelId).toHaveBeenCalledWith(expectedId);
    });
  });

  it('pre-selects the best tier on a flagship device (classify-driven)', async () => {
    (modelStore as any).deviceTier = 'flagship';
    const sage = TOPIC_TO_PAL.education;
    const best = sage.models.find(m => m.tier === 'best')!;
    const expectedId = `${best.repo}/${best.filename}`;

    renderScreen();

    await waitFor(() => {
      expect(uiStore.setOnboardingModelId).toHaveBeenCalledWith(expectedId);
    });
  });
});
