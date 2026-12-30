/** @jsxImportSource nativewind */
import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';

import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Glass } from '@/components/ui/glass';
import { Divider, HeroButton, HeroFigure, ListCard, Page, RowIcon, SectionHead } from '@/components/ui/page';
import { InfoRow, openLink } from '@/components/profile-parts';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useGetData, type Paginated } from '@/lib/api';
import { monthRange } from '@/lib/farm';
import { formatSignedPoints } from '@/lib/format';
import {
  ageFromDob,
  displayValue,
  educationLabel,
  formatDate,
  formatExperience,
  formatTenureShort,
  hasEmergencyContact,
  maritalLabel,
  maskNid,
  roleLabel,
  statusLabel,
} from '@/lib/profile-format';
import { useSession } from '@/lib/session';
import { useLogout } from '@/lib/use-logout';
import type { Employee } from '@/lib/types';
import { useNow } from '@/lib/use-now';

type ScoreEntry = { id: string; points: number; employee_id: string };

/** A way to reach someone: what it is, and a tap that calls or writes when there is something to use. */
function ContactRow({
  icon,
  label,
  value,
  url,
  last,
}: {
  icon: 'phone' | 'mail' | 'map-pin';
  label: string;
  value?: string | null;
  url?: string;
  last?: boolean;
}) {
  const theme = useTheme();
  const shown = displayValue(value);
  const tappable = !!url && !!shown;
  return (
    <>
      <Pressable
        onPress={tappable ? () => openLink(url) : undefined}
        disabled={!tappable}
        accessibilityRole={tappable ? 'button' : 'text'}
        accessibilityLabel={`${label}: ${shown ?? 'not on file'}`}
        className="flex-row items-center gap-4 p-4 active:bg-background"
      >
        <RowIcon icon={icon} />
        <View className="flex-1">
          <Text className={`text-body ${shown ? 'font-body-semibold text-ink' : 'font-body text-muted'}`}>
            {shown ?? 'Not on file'}
          </Text>
          <Text className="font-body text-caption text-muted">{label}</Text>
        </View>
        {tappable ? <Feather name="chevron-right" size={24} color={theme.muted} /> : null}
      </Pressable>
      {last ? null : <Divider />}
    </>
  );
}

/** Rows for what is on file; whatever is missing is named once at the end instead of a row each. */
function Details({ rows }: { rows: [label: string, value: string | null | undefined][] }) {
  const known = rows.filter(([, value]) => displayValue(value));
  const missing = rows.filter(([, value]) => !displayValue(value)).map(([label]) => label);
  return (
    <ListCard>
      {known.map(([label, value], i) => (
        <InfoRow key={label} label={label} value={value} last={i === known.length - 1 && !missing.length} />
      ))}
      {missing.length ? (
        <View className="p-4">
          <Text className="font-body-semibold text-caption text-ink">Not on file yet</Text>
          <Text className="font-body text-caption text-muted">{missing.join(', ')}</Text>
        </View>
      ) : null}
    </ListCard>
  );
}

/** docs/profile-redesign-design.md — the Me tab: who you are at the farm. App settings live in Settings (gear). */
export default function ProfileScreen() {
  const { employee: saved, signedIn, refresh } = useSession();
  // Read once: calling new Date() during render is impure (the React Compiler rejects it).
  const [now] = useNow();
  const { from, to } = useMemo(() => monthRange(now), [now]);

  // The copy saved at login shows at once; the fresh fetch replaces it. Offline keeps the saved copy.
  const { data: fresh, isError, refetch } = useGetData<Employee>(
    saved ? `/employees/${saved.id}` : '',
    ['employees', 'me', saved?.id ?? 'none'],
    { enabled: !!saved, initialData: saved ?? undefined },
  );
  const employee = fresh ?? saved;

  const { data: scores, refetch: refetchScores } = useGetData<Paginated<ScoreEntry>>(
    `/performance-score-entries?employee_id=${employee?.id ?? ''}&date_from=${from}&date_to=${to}&status=ACTIVE&limit=100`,
    ['performance-score-entries', 'mtd', employee?.id ?? 'none'],
    { enabled: !!employee },
  );
  const points = (scores?.results ?? []).reduce((sum, s) => sum + s.points, 0);

  const onLogout = useLogout();

  // After logout the session clears before the route unmounts; render nothing rather than flash.
  if (!signedIn) return null;

  const settings = <HeroButton icon="settings" label="Settings" onPress={() => router.push('/settings')} />;

  if (!employee) {
    return (
      <Page
        hero={
          <View className="flex-row items-center justify-between gap-4">
            <Text className="flex-1 font-heading text-title text-onHero">Profile</Text>
            {settings}
          </View>
        }
      >
        <EmptyState
          icon="user"
          tint="primarySoft"
          title="Couldn't load your profile."
          body="Check your connection and try again."
          action={{ label: 'Try again', onPress: () => void refresh().catch(() => {}) }}
        />
        <View className="mt-6">
          <Button variant="destructive" label="Log out" onPress={onLogout} block />
        </View>
      </Page>
    );
  }

  const p = employee.profile;
  const age = ageFromDob(employee.date_of_birth, now);
  const dob = employee.date_of_birth ? formatDate(employee.date_of_birth) : null;
  const onProbation = employee.employment_status === 'PROBATION' && !!employee.probation_end_date;
  const emergencyName = displayValue(employee.emergency_name);
  const emergencyRelation = displayValue(employee.emergency_relation);
  const emergencyPhone = displayValue(employee.emergency_phone);

  const hero = (
    <>
      <View className="flex-row items-center gap-4">
        {/* The ring keeps a dark photo from sinking into the header. */}
        <View className="rounded-full border-2 border-onHero/40 bg-surface">
          <Avatar name={p.name} uri={p.avatar?.image_url} size={72} />
        </View>
        <View className="flex-1">
          <Text className="font-heading text-title text-onHero" numberOfLines={2}>
            {p.name}
          </Text>
          <Text className="font-body text-caption text-onHero">{roleLabel(employee.role)}</Text>
        </View>
        {settings}
      </View>
      <Glass tone="hero" style={{ marginTop: Spacing.xl }}>
        <View className="flex-row">
          <HeroFigure
            value={scores ? formatSignedPoints(points) : '–'}
            label={`Points in ${now.toLocaleDateString(undefined, { month: 'long' })}`}
            onPress={() => router.push('/performance')}
          />
          <View className="my-4 w-px bg-onHero/30" />
          <HeroFigure value={formatTenureShort(employee.joining_date, now)} label="With the farm" />
        </View>
      </Glass>
    </>
  );

  return (
    <Page hero={hero} onRefresh={() => Promise.allSettled([refetch(), refetchScores()])}>
      {isError ? (
        <Text className="mt-4 font-body text-caption text-muted">Showing details saved on this phone.</Text>
      ) : null}

      <SectionHead title="Contact" />
      <ListCard>
        <ContactRow icon="phone" label="Mobile" value={p.mobile} url={`tel:${p.mobile}`} />
        <ContactRow icon="mail" label="Email" value={p.email} url={`mailto:${p.email}`} />
        <ContactRow icon="map-pin" label="Address" value={p.address} last />
      </ListCard>

      <SectionHead title="Emergency contact" />
      <ListCard>
        {hasEmergencyContact(employee) ? (
          <ContactRow
            icon="phone"
            label={[emergencyName, emergencyRelation].filter(Boolean).join(', ') || 'Phone'}
            value={emergencyPhone}
            url={`tel:${emergencyPhone}`}
            last
          />
        ) : (
          <View className="flex-row items-center gap-4 p-4">
            <RowIcon icon="alert-circle" tone="warning" />
            <View className="flex-1">
              <Text className="font-body-semibold text-body text-ink">No one on file</Text>
              <Text className="font-body text-caption text-muted">Ask your manager to add someone to call.</Text>
            </View>
          </View>
        )}
      </ListCard>

      <SectionHead title="Employment" />
      <Details
        rows={[
          ['Status', statusLabel(employee.employment_status)],
          ['Joined', formatDate(employee.joining_date)],
          ...(onProbation
            ? [['Probation ends', formatDate(employee.probation_end_date as string)] as [string, string | null]]
            : []),
        ]}
      />

      <SectionHead title="Personal" />
      <Details
        rows={[
          ['Date of birth', dob ? `${dob}${age !== null ? `, ${age} years old` : ''}` : null],
          ['Marital status', maritalLabel(employee.marital_status)],
          ['Education', educationLabel(employee.education)],
          ['Experience', formatExperience(employee.experience_years, employee.experience)],
          ['National ID', maskNid(employee.nid_number)],
        ]}
      />

      <Text className="mt-4 font-body text-caption text-muted">
        Something wrong? Ask your manager. Only they can change these details.
      </Text>
    </Page>
  );
}
