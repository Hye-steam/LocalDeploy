import React, {useContext, useMemo, useState} from 'react';
import {
  View,
  ScrollView,
  TouchableOpacity,
  Alert,
  Image,
  Linking,
  Pressable,
} from 'react-native';

import DeviceInfo from 'react-native-device-info';
import Clipboard from '@react-native-clipboard/clipboard';
import {Text, Button} from 'react-native-paper';
import {SafeAreaView, useSafeAreaInsets} from 'react-native-safe-area-context';
import {BuildInfo} from 'llama.rn';

import phononNotices from '../../assets/licenses/phononThirdPartyNotices.json';
import {REPO_URL} from '../../config/urls';

import {CopyIcon, GithubIcon} from '../../assets/icons';

import {Sheet} from '../../components';
import {useTheme} from '../../hooks';
import {createStyles} from './styles';
import {L10nContext} from '../../utils';
import {reflowNotice} from './reflowNotice';

const GithubButtonIcon = ({color}: {color: string}) => (
  <GithubIcon stroke={color} />
);

const QQ_GROUP = '1094669183';

export const AboutScreen: React.FC = () => {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const styles = createStyles(theme, insets);
  const l10n = useContext(L10nContext);
  const [showNotices, setShowNotices] = useState(false);
  const noticeSections = useMemo(() => phononNotices.map(reflowNotice), []);

  const [appInfo, setAppInfo] = React.useState({
    version: '',
    build: '',
  });

  React.useEffect(() => {
    setAppInfo({
      version: DeviceInfo.getVersion(),
      build: DeviceInfo.getBuildNumber(),
    });
  }, []);

  const copyVersionToClipboard = () => {
    Clipboard.setString(`LocalDeploy v${appInfo.version} (${appInfo.build})`);
    Alert.alert(
      l10n.about.versionCopiedTitle,
      l10n.about.versionCopiedDescription,
    );
  };

  const copyQqGroup = () => {
    Clipboard.setString(QQ_GROUP);
    Alert.alert('QQ群号已复制', `QQ群 ${QQ_GROUP} 已复制到剪贴板`);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.headerContent}>
              <Image
                source={require('../../assets/app-icon.png')}
                style={styles.avatar}
                resizeMode="cover"
                accessibilityRole="image"
              />
              <Text variant="titleLarge" style={styles.title}>
                LocalDeploy
              </Text>
              <Text variant="bodyMedium" style={styles.description}>
                本地部署大模型到你的手机：本地聊天、角色
                Pals、小说创作与本地生图，离线运行、数据不出手机。
              </Text>
              <View style={styles.versionContainer}>
                <TouchableOpacity
                  style={styles.versionButton}
                  onPress={copyVersionToClipboard}>
                  <Text style={styles.versionText}>
                    v{appInfo.version} ({appInfo.build})
                  </Text>
                  <CopyIcon
                    width={16}
                    height={16}
                    stroke={theme.colors.textSecondary}
                  />
                </TouchableOpacity>
              </View>
              <Text style={styles.llamaBuildText}>
                llama.cpp {BuildInfo.number} ({BuildInfo.commit.substring(0, 7)}
                )
              </Text>
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>作者</Text>
            <Text variant="bodyMedium" style={styles.description}>
              辉夜（Hye-steam）
            </Text>
            <Button
              mode="outlined"
              onPress={() => Linking.openURL(REPO_URL)}
              style={styles.actionButton}
              icon={GithubButtonIcon}>
              github.com/Hye-steam/LocalDeploy
            </Button>
            <View style={{height: 12}} />
            <Button
              mode="outlined"
              onPress={copyQqGroup}
              style={styles.actionButton}>
              QQ群 {QQ_GROUP}（点按复制群号）
            </Button>
          </View>

          <View style={styles.legalRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setShowNotices(true)}
              style={styles.legalHit}
              testID="about-open-source-notices">
              <Text style={styles.legalLink}>
                {l10n.about.openSourceNotices}
              </Text>
            </Pressable>
          </View>
          <Text style={styles.creditText}>
            基于开源项目 PocketPal AI 二次开发，遵循 MIT 许可，感谢原作者。
            内置生图：stable-diffusion.cpp（MIT）跑 Anima（CircleStone
            Labs 非商用许可）、MNN（Apache-2.0）、WinkyUpscaler2
            （Apache-2.0，Luca Castelli / getwinky.me）；模型均为
            下载式安装，不打包进 APK。
          </Text>
        </View>
      </ScrollView>

      <Sheet
        title={l10n.about.openSourceNotices}
        isVisible={showNotices}
        displayFullHeight
        onClose={() => setShowNotices(false)}>
        <Sheet.ScrollView
          contentContainerStyle={styles.noticesContent}
          testID="about-open-source-notices-sheet">
          <Text style={styles.noticesCredit}>
            {l10n.about.phononNoticesCredit}
          </Text>
          {noticeSections.map((section, i) => (
            <Text key={i} selectable style={styles.noticesText}>
              {section}
            </Text>
          ))}
        </Sheet.ScrollView>
      </Sheet>
    </SafeAreaView>
  );
};
