/** @jsxImportSource nativewind */
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import Constants from 'expo-constants';
import { useQueryClient } from '@tanstack/react-query';
import Feather from '@expo/vector-icons/Feather';

import { InfoRow } from '@/components/profile-parts';
import { SettingRow } from '@/components/setting-row';
import { Avatar } from '@/components/ui/avatar';
import { HeroTitle } from '@/components/ui/form-screen';
import { Glass } from '@/components/ui/glass';
import { Divider, ListCard, MoreRow, Page, SectionHead } from '@/components/ui/page';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { WithSubmitBar } from '@/components/ui/submit-bar';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { BASE_URL } from '@/lib/api';
import { useAppearance, type AppearancePref } from '@/lib/appearance';
import { formatRelative, latestTimestamp } from '@/lib/format';
import { goBack } from '@/lib/nav';
import { roleLabel } from '@/lib/profile-format';
import { useSession } from '@/lib/session';
import { useLogout } from '@/lib/use-logout';
import { triggerFlush, useOutboxSummary } from '@/lib/use-outbox';

const APPEARANCE_OPTIONS = [
  { value: 'light', label: 'Light', icon: 'sunny-outline' },
  { value: 'dark', label: 'Dark', icon: 'moon-outline' },
  { value: 'system', label: 'Auto, same as the phone', icon: 'contrast-outline' },
] as const satisfies readonly { value: AppearancePref; label: string; icon: string }[];

/** The server's address without the scheme and path, e.g. "192.168.0.5:5085": enough to tell which one this phone is talking to. */
const serverHost = BASE_URL.replace(/^https?:\/\//, '').replace(/\/.*$/, '');

/** docs/navigation-redesign-design.md — app settings, plus a way back to the person at the top. */
export default function SettingsScreen() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const { signedIn, employee } = useSession();
  const { data: outbox } = useOutboxSummary();
  const [appearance, setAppearance] = useAppearance();
  const [syncing, setSyncing] = useState(false);
  // When any screen's data was last refreshed from the server. Read once and again after Sync now; the
  // "last upload" below is only when a record last left this phone, which can be long ago and is not freshness.
  const latestData = () => latestTimestamp(queryClient.getQueryCache().getAll().map((q) => q.state.dataUpdatedAt));
  const [updatedAt, setUpdatedAt] = useState(latestData);
  const onLogout = useLogout();

  // After logout the session clears before the route unmounts; render nothing rather than flash.
  if (!signedIn) return null;

  const pending = outbox?.pendingCount ?? 0;
  const failed = outbox?.deadLetterCount ?? 0;
  const status = failed > 0 ? `${failed} couldn't send` : pending > 0 ? `${pending} waiting to send` : 'Everything is sent';
  const lastUpload = outbox?.lastSyncedAt ? `Last upload ${formatRelative(new Date(outbox.lastSyncedAt))}` : 'No uploads yet';

  const syncNow = async () => {
    setSyncing(true);
    try {
      await triggerFlush(queryClient);
      setUpdatedAt(latestData());
    } finally {
      setSyncing(false);
    }
  };

  const hero = (
    <>
      <HeroTitle title="Settings" leading="back" onLeave={goBack} />
      {employee ? (
        <Glass tone="hero" style={{ marginTop: Spacing.xxl }}>
          <Pressable
            onPress={() => router.push('/profile' as Href)}
            accessibilityRole="button"
            accessibilityLabel={`${employee.profile.name}, ${roleLabel(employee.role)}. Open profile`}
            className="flex-row items-center gap-4 p-4 active:opacity-70"
          >
            <View className="rounded-full border-2 border-onHero/40 bg-surface">
              <Avatar name={employee.profile.name} uri={employee.profile.avatar?.image_url} size={48} />
            </View>
            <View className="flex-1">
              <Text className="font-body-medium text-body text-onHero" numberOfLines={1}>
                {employee.profile.name}
              </Text>
              <Text className="font-body text-caption text-onHero" numberOfLines={1}>
                {[roleLabel(employee.role), employee.profile.email].filter(Boolean).join(', ')}
              </Text>
            </View>
            <Feather name="chevron-right" size={24} color={theme.onHero} />
          </Pressable>
        </Glass>
      ) : null}
    </>
  );

  return (
    <WithSubmitBar>
      <Page hero={hero}>
        <SectionHead title="Appearance" />
        <ListCard>
          <View className="flex-row items-center gap-4 p-4">
            <Text className="flex-1 font-body-medium text-body text-ink">Theme</Text>
            <View style={{ width: 160 }}>
              <SegmentedToggle options={APPEARANCE_OPTIONS} value={appearance} onChange={setAppearance} />
            </View>
          </View>
        </ListCard>

        <SectionHead title="Sync" />
        <ListCard>
          <SettingRow
            icon={failed > 0 ? 'alert-circle' : pending > 0 ? 'clock' : 'check-circle'}
            tone={failed > 0 ? 'critical' : pending > 0 ? 'warning' : 'success'}
            label={status}
            note={lastUpload}
            onPress={() => router.push('/sync' as Href)}
          />
          <Divider />
          <SettingRow
            icon="download-cloud"
            label="Farm data"
            note={updatedAt ? `Updated ${formatRelative(new Date(updatedAt))}` : 'Not loaded yet'}
          />
          <MoreRow label={syncing ? 'Syncing…' : 'Sync now'} onPress={() => (syncing ? undefined : void syncNow())} />
        </ListCard>

        <SectionHead title="Account" />
        <ListCard>
          <SettingRow icon="lock" label="Change password" onPress={() => router.push('/change-password' as Href)} />
          <Divider />
          <SettingRow icon="log-out" tone="critical" label="Log out" onPress={onLogout} chevron={false} />
        </ListCard>

        <SectionHead title="About" />
        <ListCard>
          <InfoRow label="App version" value={Constants.expoConfig?.version} />
          <InfoRow label="Connected to" value={serverHost} last />
        </ListCard>
      </Page>
    </WithSubmitBar>
  );
}
