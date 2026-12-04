import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, TextInput, FlatList, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { apiGet, apiPost, Message } from '../../src/api';
import { useAuth } from '../../src/auth';
import { colors, radius, spacing, type } from '../../src/theme';
import { appAlert as Alert } from '../../src/confirm';
import { VerificationBanner, useVerificationGate } from '../../src/components/VerificationBanner';

export default function Chat() {
  const { otherUserId } = useLocalSearchParams<{ otherUserId: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { ensureVerified } = useVerificationGate();
  const [threadId, setThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const sendLock = useRef(false);
  const [error, setError] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [shareInfo, setShareInfo] = useState<{ completed_sessions: number; can_share: boolean; i_shared: boolean; they_shared: boolean; their_phone: string | null } | null>(null);
  const listRef = useRef<FlatList>(null);

  const start = useCallback(async () => {
    try {
      const r = await apiPost<{ thread_id: string }>(`/threads/start?other_user_id=${otherUserId}`);
      setThreadId(r.thread_id);
      setError('');
    } catch (e: any) { setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [otherUserId]);

  const loadMsgs = useCallback(async () => {
    if (!threadId) return;
    try {
      const msgs = await apiGet<Message[]>(`/threads/${threadId}/messages`);
      setMessages(msgs);
      const threads = await apiGet<any[]>('/threads');
      const th = threads.find((x) => x.other_user_id === otherUserId);
      if (th) setUnlocked(th.contact_unlocked);
      const share = await apiGet<any>(`/phone-share/status?other_user_id=${otherUserId}`).catch(() => null);
      if (share) setShareInfo(share);
    } catch {}
  }, [threadId, otherUserId]);

  useEffect(() => { start(); }, [start]);
  useEffect(() => { loadMsgs(); }, [loadMsgs]);

  useEffect(() => {
    if (!threadId) return;
    const i = setInterval(loadMsgs, 4000);
    return () => clearInterval(i);
  }, [threadId, loadMsgs]);

  const send = async () => {
    if (!text.trim() || !threadId || sendLock.current) return;
    if (!ensureVerified()) return;
    sendLock.current = true; setSending(true);
    const t = text.trim();
    try {
      const m = await apiPost<Message>('/messages', { thread_id: threadId, text: t });
      setMessages((prev) => prev.some((item) => item.message_id === m.message_id) ? prev : [...prev, m]);
      setText('');
      setError('');
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
    } catch (e: any) { setError(e.message); }
    finally { setSending(false); sendLock.current = false; }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={0}>
        <View style={styles.header}>
          <Pressable testID="chat-back" onPress={() => router.back()} style={styles.iconBtn}>
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>
          <Text style={styles.title}>Chat</Text>
          {unlocked ? (
            <View style={styles.unlockPill}>
              <Ionicons name="lock-open" size={12} color={colors.limeDark} />
              <Text style={{ fontSize: 10, color: colors.limeDark, fontWeight: '600' }}>CONTACT UNLOCKED</Text>
            </View>
          ) : null}
        </View>
        <VerificationBanner scope="chat" />
        {!loading && !threadId && <Pressable testID="chat-retry" onPress={start} style={styles.retry}><Text style={styles.title}>Retry chat</Text></Pressable>}

        {!unlocked && (
          <View style={styles.gate} testID="chat-gate-banner">
            <Ionicons name="lock-closed" size={14} color={colors.textMuted} />
            <Text style={{ color: colors.textMuted, flex: 1, fontSize: 12 }}>
              Contact info is private. Session must be paid before it&apos;s shared.
            </Text>
          </View>
        )}

        {shareInfo && (
          <View style={styles.shareBanner} testID="chat-share-banner">
            <Ionicons name={shareInfo.their_phone ? 'call' : 'people'} size={14} color={colors.text} />
            <View style={{ flex: 1 }}>
              {shareInfo.their_phone ? (
                <Text style={styles.shareText}>They shared their phone: {shareInfo.their_phone}</Text>
              ) : shareInfo.can_share ? (
                <Text style={styles.shareText}>
                  {shareInfo.i_shared ? 'You shared your phone number with them.' : `You've completed ${shareInfo.completed_sessions} sessions together. Share your number?`}
                </Text>
              ) : (
                <Text style={styles.shareText}>
                  Phone sharing unlocks after 3 completed sessions ({shareInfo.completed_sessions}/3).
                </Text>
              )}
            </View>
            {shareInfo.can_share && (
              <Pressable
                testID="chat-share-toggle"
                onPress={async () => {
                  try {
                    const r = await apiPost<{ shared: boolean }>(`/phone-share/toggle?other_user_id=${otherUserId}`);
                    setShareInfo((s) => s ? { ...s, i_shared: r.shared } : s);
                  } catch (e: any) { Alert.alert('Error', e.message); }
                }}
                style={styles.sharePill}
              >
                <Text style={styles.sharePillText}>{shareInfo.i_shared ? 'Un-share' : 'Share'}</Text>
              </Pressable>
            )}
          </View>
        )}

        <View style={styles.messageArea}>
        {loading ? (
          <ActivityIndicator testID="chat-loading" style={{ marginTop: 40 }} color={colors.coral} />
        ) : (
          <FlatList
            testID="chat-message-list"
            style={styles.messageList}
            ref={listRef}
            data={messages}
            keyExtractor={(m) => m.message_id}
            contentContainerStyle={{ padding: spacing.xl, gap: 8 }}
            renderItem={({ item }) => {
              const mine = item.sender_id === user?.user_id;
              return (
                <View style={[styles.bubbleWrap, { alignSelf: mine ? 'flex-end' : 'flex-start' }]}>
                  <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
                    <Text style={[styles.msg, mine && { color: '#fff' }]}>{item.text}</Text>
                  </View>
                </View>
              );
            }}
            ListEmptyComponent={
              <Text style={{ textAlign: 'center', color: colors.textMuted, padding: 32 }}>
                Say hi to start the conversation.
              </Text>
            }
          />
        )}
        </View>

        {!!error && <View testID="chat-error-banner" style={styles.errorBanner}><Text testID="chat-error" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{error}</Text></View>}
        <View style={styles.composer}>
          <TextInput
            testID="chat-input"
            value={text}
            editable={!sending && !loading && !!threadId}
            onChangeText={setText}
            placeholder="Message…"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            multiline
          />
          <Pressable testID="chat-send" accessibilityRole="button" accessibilityLabel="Send message" accessibilityState={{ disabled: sending || loading || !text.trim() || !threadId }} disabled={sending || loading || !text.trim() || !threadId} onPress={send} style={[styles.sendBtn, (sending || loading || !text.trim() || !threadId) && { opacity: 0.5 }]}>
            {sending ? <ActivityIndicator color={colors.white} /> : <Ionicons name="paper-plane" size={18} color={colors.white} />}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, minHeight: 0, backgroundColor: colors.bg, overflow: 'hidden', width: '100%', maxWidth: 1040, alignSelf: 'center' },
  messageList: { flex: 1, minHeight: 0 },
  messageArea: { flex: 1, minHeight: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: spacing.xl, borderBottomWidth: 1, borderBottomColor: colors.border },
  iconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.bgSoft, alignItems: 'center', justifyContent: 'center' },
  title: { ...type.h3, color: colors.text, flex: 1 },
  unlockPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F4FFC2', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  gate: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, backgroundColor: colors.bgSoft },
  shareBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#F4FFC2', borderTopWidth: 1, borderTopColor: colors.border },
  shareText: { color: colors.text, fontSize: 12, fontFamily: 'Montserrat_500Medium' },
  sharePill: { paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.text },
  sharePillText: { color: '#fff', fontFamily: 'Montserrat_700Bold', fontSize: 11 },
  bubbleWrap: { maxWidth: '80%' },
  bubble: { padding: 12, borderRadius: radius.xl },
  mine: { backgroundColor: colors.blue, borderBottomRightRadius: 4 },
  theirs: { backgroundColor: colors.bgSoft, borderBottomLeftRadius: 4 },
  msg: { color: colors.text, fontSize: 15 },
  composer: { flexDirection: 'row', flexShrink: 0, alignItems: 'flex-end', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg },
  input: { flex: 1, backgroundColor: colors.bgSoft, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 10, maxHeight: 120, fontSize: 15, color: colors.text },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.coral, alignItems: 'center', justifyContent: 'center' },
  error: { ...type.body, color: colors.error, padding: spacing.md },
  errorBanner: { flexShrink: 0, backgroundColor: colors.bgSoft, borderLeftWidth: 3, borderLeftColor: colors.error },
  retry: { minHeight: 44, padding: spacing.md, alignItems: 'center' },
});
