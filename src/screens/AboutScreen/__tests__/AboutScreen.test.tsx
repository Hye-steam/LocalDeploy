import React from 'react';
import {Alert, Linking} from 'react-native';
import {render as baseRender, fireEvent} from '../../../../jest/test-utils';
import {AboutScreen} from '../AboutScreen';
import {l10n} from '../../../locales';
import Clipboard from '@react-native-clipboard/clipboard';

const render = (ui: React.ReactElement, options: any = {}) =>
  baseRender(ui, {withBottomSheetProvider: true, ...options});

jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn().mockReturnValue('0.4.0'),
  getBuildNumber: jest.fn().mockReturnValue('4'),
}));

jest.mock('@react-native-clipboard/clipboard', () => ({
  setString: jest.fn(),
}));

const mockOpenURL = jest.fn().mockImplementation(() => Promise.resolve());
jest.spyOn(Linking, 'openURL').mockImplementation(mockOpenURL);
jest.spyOn(Alert, 'alert');

describe('AboutScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders LocalDeploy branding, author and QQ group', () => {
    const {getByText, queryByText} = render(<AboutScreen />);
    expect(getByText('LocalDeploy')).toBeTruthy();
    expect(getByText('v0.4.0 (4)')).toBeTruthy();
    expect(getByText('辉夜（Hye-steam）')).toBeTruthy();
    expect(getByText(/1094669183/)).toBeTruthy();
    expect(queryByText('PocketPal AI')).toBeNull();
  });

  it('opens the LocalDeploy GitHub repo', () => {
    const {getByText} = render(<AboutScreen />);
    fireEvent.press(getByText('github.com/Hye-steam/LocalDeploy'));
    expect(Linking.openURL).toHaveBeenCalledWith(
      'https://github.com/Hye-steam/LocalDeploy',
    );
  });

  it('copies the QQ group number', () => {
    const {getByText} = render(<AboutScreen />);
    fireEvent.press(getByText(/QQ群 1094669183/));
    expect(Clipboard.setString).toHaveBeenCalledWith('1094669183');
  });

  it('opens the bundled open-source notices in a sheet', () => {
    const {getByTestId, getByText} = render(<AboutScreen />);
    fireEvent.press(getByTestId('about-open-source-notices'));
    expect(getByTestId('about-open-source-notices-sheet')).toBeTruthy();
    expect(getByText(l10n.en.about.phononNoticesCredit)).toBeTruthy();
    expect(Linking.openURL).not.toHaveBeenCalled();
  });
});
