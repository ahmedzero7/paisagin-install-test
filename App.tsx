import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import { File, Paths } from 'expo-file-system';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import buildInfoJson from './build-info.json';

// Throwaway install test for Paisa Gin. It only proves the $0 install route:
// cloud build, Sideloadly signing, Face ID, a local reminder, saved data and
// the 7-day signing expiry. No real feature lives here.

type BuildInfo = { builtAt: string | null; commit: string | null; run: string | null };
const buildInfo = buildInfoJson as BuildInfo;

const COUNTER_KEY = 'paisagin-test:counter';
const FIRST_OPEN_KEY = 'paisagin-test:first-open';
const REMINDER_SECONDS = 120;

// Local reminders only. Free Apple signing has no push entitlement, so this
// file never asks for a push token.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function formatClock(d: Date, withSeconds = false): string {
  const hour = d.getHours() % 12 || 12;
  const seconds = withSeconds ? `:${pad(d.getSeconds())}` : '';
  return `${hour}:${pad(d.getMinutes())}${seconds} ${d.getHours() < 12 ? 'am' : 'pm'}`;
}

function formatDate(d: Date): string {
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${formatClock(d)}`;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function timeLeft(until: Date, now: Date): string {
  const ms = until.getTime() - now.getTime();
  if (ms <= 0) return 'expired';
  const hours = Math.floor(ms / 3_600_000);
  const days = Math.floor(hours / 24);
  if (days > 0) return `${plural(days, 'day')} ${plural(hours % 24, 'hour')} left`;
  if (hours > 0) return `${plural(hours, 'hour')} left`;
  return `${plural(Math.max(1, Math.floor(ms / 60_000)), 'minute')} left`;
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

type Signing =
  | { state: 'loading' }
  | { state: 'none' }
  | { state: 'found'; signed: Date | null; expires: Date }
  | { state: 'error'; message: string };

// Sideloadly signs the app with a provisioning profile and puts a copy in the
// app bundle. The copy is a signed binary wrapper around a plain-text plist,
// so it is read as bytes and searched for the 2 date keys.
function readPlistDate(text: string, key: string): Date | null {
  const match = new RegExp(`<key>${key}</key>\\s*<date>([^<]+)</date>`).exec(text);
  if (!match) return null;
  const date = new Date(match[1].trim());
  return Number.isNaN(date.getTime()) ? null : date;
}

async function readSigning(): Promise<Signing> {
  try {
    const profile = new File(Paths.bundle, 'embedded.mobileprovision');
    if (!profile.exists) return { state: 'none' };
    const bytes = await profile.bytes();
    let text = '';
    for (let i = 0; i < bytes.length; i += 4096) {
      text += String.fromCharCode(...bytes.subarray(i, i + 4096));
    }
    const expires = readPlistDate(text, 'ExpirationDate');
    if (!expires) return { state: 'error', message: 'Signing file found, but it has no expiry date.' };
    return { state: 'found', signed: readPlistDate(text, 'CreationDate'), expires };
  } catch (e) {
    return { state: 'error', message: errorText(e) };
  }
}

function describeBuild(): string {
  if (!buildInfo.builtAt) return 'Dev copy, loaded from the PC. Not a cloud build.';
  const built = new Date(buildInfo.builtAt);
  const when = Number.isNaN(built.getTime()) ? buildInfo.builtAt : formatDate(built);
  const run = buildInfo.run ? `Cloud build ${buildInfo.run}` : 'Cloud build';
  const commit = buildInfo.commit ? `, code ${buildInfo.commit.slice(0, 7)}` : '';
  return `${run}${commit}. Built ${when}.`;
}

export default function App() {
  const [now, setNow] = useState(() => new Date());
  const [signing, setSigning] = useState<Signing>({ state: 'loading' });
  const [faceId, setFaceId] = useState('Not tried yet.');
  const [reminder, setReminder] = useState('Not set yet.');
  const [count, setCount] = useState<number | null>(null);
  const [firstOpen, setFirstOpen] = useState<Date | null>(null);
  const [storageNote, setStorageNote] = useState('');

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    readSigning().then(setSigning);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(COUNTER_KEY);
        const parsed = saved === null ? 0 : Number.parseInt(saved, 10);
        setCount(Number.isNaN(parsed) ? 0 : parsed);

        let first = await AsyncStorage.getItem(FIRST_OPEN_KEY);
        if (!first) {
          first = new Date().toISOString();
          await AsyncStorage.setItem(FIRST_OPEN_KEY, first);
        }
        setFirstOpen(new Date(first));
      } catch (e) {
        setCount(0);
        setStorageNote(`Could not read saved data: ${errorText(e)}`);
      }
    })();
  }, []);

  const saveCount = useCallback(async (next: number) => {
    setCount(next);
    try {
      await AsyncStorage.setItem(COUNTER_KEY, String(next));
      setStorageNote('');
    } catch (e) {
      setStorageNote(`Could not save: ${errorText(e)}`);
    }
  }, []);

  const testFaceId = useCallback(async () => {
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !enrolled) {
        setFaceId(`Can't test: Face ID hardware ${hasHardware ? 'found' : 'missing'}, face ${enrolled ? 'set up' : 'not set up'}.`);
        return;
      }
      setFaceId('Waiting for Face ID…');
      // Face ID only, with no passcode fallback, so a pass really means Face ID.
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock Paisa Gin Test',
        cancelLabel: 'Cancel',
        disableDeviceFallback: true,
      });
      if (result.success) {
        setFaceId(`Passed at ${formatClock(new Date(), true)}. Face ID works.`);
      } else {
        const warning = result.warning ? ` (${result.warning})` : '';
        setFaceId(`Did not pass: ${result.error}${warning}.`);
      }
    } catch (e) {
      setFaceId(`Error: ${errorText(e)}`);
    }
  }, []);

  const setReminderIn2Minutes = useCallback(async () => {
    try {
      let permission = await Notifications.getPermissionsAsync();
      if (!permission.granted && permission.canAskAgain) {
        permission = await Notifications.requestPermissionsAsync({
          ios: { allowAlert: true, allowSound: true, allowBadge: false },
        });
      }
      if (!permission.granted) {
        setReminder('Notifications are off for this app. Turn them on in Settings, then try again.');
        return;
      }
      const fireAt = new Date(Date.now() + REMINDER_SECONDS * 1000);
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Paisa Gin test reminder',
          body: `This is the reminder you set for ${formatClock(fireAt, true)}.`,
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: REMINDER_SECONDS,
        },
      });
      setReminder(`Set for ${formatClock(fireAt, true)}. Close the app and lock the phone now.`);
    } catch (e) {
      setReminder(`Error: ${errorText(e)}`);
    }
  }, []);

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
        <Text style={styles.title}>Paisa Gin</Text>
        <Text style={styles.subtitle}>Install test. Not the real app.</Text>

        <View style={styles.card}>
          <Text style={styles.label}>THIS COPY</Text>
          <Text style={styles.body}>{describeBuild()}</Text>
          <Text style={styles.muted}>
            App ID: {Application.applicationId ?? 'unknown'}
            {'\n'}Version: {Application.nativeApplicationVersion ?? '?'} ({Application.nativeBuildVersion ?? '?'})
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>SIGNING (CHECKS 3 AND 7)</Text>
          {signing.state === 'loading' && <Text style={styles.body}>Reading…</Text>}
          {signing.state === 'none' && (
            <Text style={styles.body}>No signing file in this copy. Normal inside Expo Go.</Text>
          )}
          {signing.state === 'error' && <Text style={styles.warn}>{signing.message}</Text>}
          {signing.state === 'found' && (
            <>
              <Text style={styles.big}>{timeLeft(signing.expires, now)}</Text>
              <Text style={styles.body}>Expires {formatDate(signing.expires)}</Text>
              {signing.signed && <Text style={styles.muted}>Signed {formatDate(signing.signed)}</Text>}
            </>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>FACE ID (CHECK 5)</Text>
          <Pressable style={({ pressed }) => [styles.button, pressed && styles.pressed]} onPress={testFaceId}>
            <Text style={styles.buttonText}>Test Face ID</Text>
          </Pressable>
          <Text style={styles.body}>{faceId}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>REMINDER (CHECK 6)</Text>
          <Pressable
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
            onPress={setReminderIn2Minutes}>
            <Text style={styles.buttonText}>Remind me in 2 minutes</Text>
          </Pressable>
          <Text style={styles.body}>{reminder}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>SAVED ON THIS PHONE (CHECK 7)</Text>
          <Text style={styles.big}>{count === null ? '…' : count}</Text>
          <View style={styles.row}>
            <Pressable
              style={({ pressed }) => [styles.button, styles.flex, pressed && styles.pressed]}
              disabled={count === null}
              onPress={() => saveCount((count ?? 0) + 1)}>
              <Text style={styles.buttonText}>Add 1</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.button, styles.ghost, pressed && styles.pressed]}
              disabled={count === null}
              onPress={() => saveCount(0)}>
              <Text style={styles.ghostText}>Reset</Text>
            </Pressable>
          </View>
          <Text style={styles.muted}>
            First opened: {firstOpen ? formatDate(firstOpen) : '…'}
            {'\n'}Both must stay the same after a re-sign.
          </Text>
          {storageNote !== '' && <Text style={styles.warn}>{storageNote}</Text>}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0B0F14' },
  content: { padding: 20, paddingBottom: 48, gap: 14 },
  title: { color: '#F2F5F7', fontSize: 32, fontWeight: '700', marginTop: 8 },
  subtitle: { color: '#8A96A3', fontSize: 15, marginBottom: 6 },
  card: { backgroundColor: '#151B23', borderRadius: 16, padding: 16, gap: 10 },
  label: { color: '#34D399', fontSize: 12, fontWeight: '700', letterSpacing: 0.8 },
  body: { color: '#F2F5F7', fontSize: 16, lineHeight: 22 },
  muted: { color: '#8A96A3', fontSize: 14, lineHeight: 20 },
  warn: { color: '#FBBF24', fontSize: 15, lineHeight: 21 },
  big: { color: '#F2F5F7', fontSize: 28, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  button: {
    backgroundColor: '#34D399',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  buttonText: { color: '#06281C', fontSize: 16, fontWeight: '700' },
  ghost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#2A3441' },
  ghostText: { color: '#F2F5F7', fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});
