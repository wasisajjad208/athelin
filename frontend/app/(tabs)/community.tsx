import { useCallback, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Image, Pressable, TextInput, ActivityIndicator,
  RefreshControl, Modal, KeyboardAvoidingView, Platform, ScrollView, useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { apiGet, apiPost, apiPatch, apiDelete } from '../../src/api';
import { useAuth } from '../../src/auth';
import { colors, radius, shadow, spacing, type } from '../../src/theme';
import { confirm, notify } from '../../src/confirm';
import { VerificationBanner, useVerificationGate } from '../../src/components/VerificationBanner';

type Post = {
  post_id: string;
  user_id: string;
  user_name: string;
  user_avatar?: string | null;
  user_role: string;
  text: string;
  image_url?: string | null;
  likes_count: number;
  liked_by_me: boolean;
  comments_count: number;
  comments: { comment_id: string; user_id: string; user_name: string; text: string; created_at: string }[];
  created_at: string;
};

function timeAgo(d: string) {
  const diff = (Date.now() - new Date(d).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

export default function Community() {
  const router = useRouter();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const sheetBounds = { maxHeight: Math.max(220, height - insets.top - 24), paddingBottom: Math.max(insets.bottom, 16) };
  const { user } = useAuth();
  const { needsVerification, ensureVerified } = useVerificationGate();
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [text, setText] = useState('');
  const [posting, setPosting] = useState(false);
  const [commentingOn, setCommentingOn] = useState<Post | null>(null);
  const [commentText, setCommentText] = useState('');
  const [editingComment, setEditingComment] = useState<string | null>(null);
  const [commentBusy, setCommentBusy] = useState(false);
  const [error, setError] = useState('');
  const commentLock = useRef(false);
  const postLock = useRef(false);
  const actionLocks = useRef(new Set<string>());

  const updateComments = (postId: string, transform: (comments: Post['comments']) => Post['comments']) => {
    const update = (post: Post) => {
      if (post.post_id !== postId) return post;
      const comments = transform(post.comments);
      return { ...post, comments, comments_count: comments.length };
    };
    setPosts((current) => current.map(update));
    setCommentingOn((current) => current ? update(current) : null);
  };

  const closeComments = () => {
    if (commentLock.current) return;
    setCommentingOn(null); setCommentText(''); setEditingComment(null);
  };

  const load = useCallback(async () => {
    try {
      setError('');
      const r = await apiGet<Post[]>('/posts');
      setPosts(r);
    } catch (e: any) { setError(e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const requireLogin = () => {
    if (!user) {
      router.push('/login');
      return true;
    }
    return false;
  };

  const submitPost = async () => {
    if (!text.trim() || postLock.current) return;
    if (!ensureVerified()) return;
    postLock.current = true;
    setPosting(true);
    try {
      await apiPost('/posts', { text });
      setText('');
      setComposerOpen(false);
      load();
    } catch (e: any) {
      notify('Could not post', e.message);
    } finally { setPosting(false); postLock.current = false; }
  };

  const toggleLike = async (p: Post) => {
    if (requireLogin()) return;
    if (actionLocks.current.has(p.post_id)) return;
    actionLocks.current.add(p.post_id);
    setPosts((prev) =>
      prev.map((x) =>
        x.post_id === p.post_id
          ? { ...x, liked_by_me: !x.liked_by_me, likes_count: x.likes_count + (x.liked_by_me ? -1 : 1) }
          : x
      )
    );
    try { await apiPost(`/posts/${p.post_id}/like`); }
    catch (e: any) { notify('Could not update like', e.message); load(); }
    finally { actionLocks.current.delete(p.post_id); }
  };

  const submitComment = async () => {
    if (!commentText.trim() || !commentingOn || commentLock.current) return;
    if (needsVerification || !user) { closeComments(); ensureVerified(); return; }
    commentLock.current = true; setCommentBusy(true);
    const postId = commentingOn.post_id;
    try {
      if (editingComment) {
        const updated = await apiPatch<Post['comments'][number]>(`/posts/${postId}/comments/${editingComment}`, { text: commentText });
        updateComments(postId, (comments) => comments.map((c) => c.comment_id === updated.comment_id ? updated : c));
      } else {
        const added = await apiPost<Post['comments'][number]>(`/posts/${postId}/comments`, { text: commentText });
        updateComments(postId, (comments) => [...comments, added]);
      }
      setCommentText(''); setEditingComment(null);
    } catch (e: any) { notify('Could not save comment', e.message); }
    finally { commentLock.current = false; setCommentBusy(false); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <View style={styles.header}>
        <View>
          <Text style={styles.kicker}>YES COACH!</Text>
          <Text style={styles.title}>Community</Text>
        </View>
        <Pressable
          testID="community-new-post"
          onPress={() => { if (ensureVerified()) setComposerOpen(true); }}
          style={styles.newBtn}
        >
          <Ionicons name="add" size={22} color="#fff" />
        </Pressable>
      </View>
      <VerificationBanner scope="community" />
      {!!error && <Pressable testID="community-retry" onPress={load} style={styles.retry}><Text testID="community-error" style={styles.error}>{error} · Tap to retry</Text></Pressable>}

      {loading ? (
        <ActivityIndicator color={colors.coral} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(p) => p.post_id}
          contentContainerStyle={styles.feed}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />
          }
          renderItem={({ item }) => (
            <View style={styles.card} testID={`post-${item.post_id}`}>
              <View style={styles.row}>
                <Image
                  source={{ uri: item.user_avatar || 'https://via.placeholder.com/80' }}
                  style={styles.avatar}
                />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.name}>{item.user_name}</Text>
                    {item.user_role === 'trainer' && (
                      <View style={styles.coachPill}>
                        <Text style={styles.coachText}>COACH</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.time}>{timeAgo(item.created_at)}</Text>
                </View>
              </View>
              <Text style={styles.body}>{item.text}</Text>
              <View style={styles.actions}>
                <Pressable
                  testID={`post-like-${item.post_id}`}
                  onPress={() => toggleLike(item)}
                  style={styles.actionBtn}
                >
                  <Ionicons
                    name={item.liked_by_me ? 'heart' : 'heart-outline'}
                    size={18}
                    color={item.liked_by_me ? colors.coral : colors.textMuted}
                  />
                  <Text style={[styles.actionText, item.liked_by_me && { color: colors.coral }]}>
                    {item.likes_count}
                  </Text>
                </Pressable>
                <Pressable
                  testID={`post-comment-${item.post_id}`}
                  onPress={() => { setCommentText(''); setEditingComment(null); setCommentingOn(item); }}
                  style={styles.actionBtn}
                >
                  <Ionicons name="chatbubble-outline" size={17} color={colors.textMuted} />
                  <Text testID={`post-comment-count-${item.post_id}`} style={styles.actionText}>{item.comments_count}</Text>
                </Pressable>
                {user?.role === 'admin' && (
                  <Pressable
                    testID={`post-delete-${item.post_id}`}
                    onPress={async () => {
                      const key = `delete-${item.post_id}`;
                      if (actionLocks.current.has(key)) return;
                      actionLocks.current.add(key);
                      const ok = await confirm('Delete post?', 'This will remove the post for everyone.', {
                        confirmText: 'Delete',
                        destructive: true,
                      });
                      if (!ok) { actionLocks.current.delete(key); return; }
                      try {
                        await apiDelete(`/admin/posts/${item.post_id}`);
                        setPosts((prev) => prev.filter((x) => x.post_id !== item.post_id));
                      } catch (e: any) { notify('Error', e.message); }
                      finally { actionLocks.current.delete(key); }
                    }}
                    style={[styles.actionBtn, { marginLeft: 'auto' }]}
                  >
                    <Ionicons name="trash-outline" size={16} color={colors.error} />
                  </Pressable>
                )}
              </View>
            </View>
          )}
          ListEmptyComponent={
            <Text style={{ textAlign: 'center', color: colors.textMuted, padding: 40 }}>
              No posts yet. Be the first to share.
            </Text>
          }
        />
      )}

      {/* Composer modal */}
      <Modal
        visible={composerOpen}
        animationType={Platform.OS === 'web' ? 'fade' : 'slide'}
        transparent
        onRequestClose={() => setComposerOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
          style={styles.modalRoot}
        >
          <Pressable testID="composer-backdrop" style={styles.backdrop} onPress={() => !posting && setComposerOpen(false)} />
          <View testID="composer-sheet" style={[styles.sheet, sheetBounds]}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Share with the community</Text>
              <Pressable testID="composer-close" style={styles.close} onPress={() => !posting && setComposerOpen(false)} accessibilityLabel="Close composer"><Ionicons name="close" size={22} color={colors.text} /></Pressable>
            </View>
            <TextInput
              testID="composer-text"
              value={text}
              onChangeText={setText}
              placeholder="What's on your mind, coach?"
              placeholderTextColor={colors.textMuted}
              multiline
              autoFocus
              style={styles.sheetInput}
            />
            <Pressable
              testID="composer-submit"
              disabled={posting || !text.trim()}
              onPress={submitPost}
              style={[styles.sheetCta, (!text.trim() || posting) && { opacity: 0.6 }]}
            >
              {posting ? <ActivityIndicator color="#fff" /> : <Text style={styles.sheetCtaText}>Post</Text>}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Comments modal */}
      <Modal
        visible={!!commentingOn}
        animationType={Platform.OS === 'web' ? 'fade' : 'slide'}
        transparent
        onRequestClose={closeComments}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
          style={styles.modalRoot}
        >
          <Pressable testID="comments-backdrop" style={styles.backdrop} onPress={closeComments} />
          <View testID="comments-sheet" style={[styles.sheet, sheetBounds]}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Comments</Text>
              <Pressable testID="comments-close" style={styles.close} onPress={closeComments} accessibilityLabel="Close comments"><Ionicons name="close" size={22} color={colors.text} /></Pressable>
            </View>
            <ScrollView style={styles.commentList} keyboardShouldPersistTaps="handled">
              {(commentingOn?.comments || []).map((c) => {
                const canManage = c.user_id === user?.user_id || user?.role === 'admin';
                const mine = c.user_id === user?.user_id;
                return (
                  <View key={c.comment_id} testID={`comment-row-${c.comment_id}`} style={styles.commentRow}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={styles.commentName}>{c.user_name}</Text>
                      {canManage && (
                        <View style={{ flexDirection: 'row', gap: 12 }}>
                          {mine && (
                          <Pressable
                            testID={`comment-edit-${c.comment_id}`}
                            accessibilityRole="button"
                            accessibilityState={{ disabled: commentBusy }}
                            disabled={commentBusy}
                            style={styles.commentAction}
                            onPress={() => { setEditingComment(c.comment_id); setCommentText(c.text); }}
                          >
                            <Text style={styles.actionLink}>Edit</Text>
                          </Pressable>
                          )}
                          <Pressable
                            testID={`comment-delete-${c.comment_id}`}
                            accessibilityRole="button"
                            accessibilityState={{ disabled: commentBusy }}
                            disabled={commentBusy}
                            style={styles.commentAction}
                            onPress={async () => {
                              if (commentLock.current) return;
                              commentLock.current = true;
                              const ok = await confirm('Delete comment?', 'This cannot be undone.', {
                                confirmText: 'Delete',
                                destructive: true,
                              });
                              if (!ok || !commentingOn) { commentLock.current = false; return; }
                              setCommentBusy(true);
                              try {
                                await apiDelete(`/posts/${commentingOn.post_id}/comments/${c.comment_id}`);
                                updateComments(commentingOn.post_id, (comments) => comments.filter((item) => item.comment_id !== c.comment_id));
                                if (editingComment === c.comment_id) { setEditingComment(null); setCommentText(''); }
                              } catch (e: any) { notify('Error', e.message); }
                              finally { setCommentBusy(false); commentLock.current = false; }
                            }}
                          >
                            <Text style={[styles.actionLink, { color: colors.error }]}>Delete</Text>
                          </Pressable>
                        </View>
                      )}
                    </View>
                    <Text testID={`comment-text-${c.comment_id}`} style={styles.commentText}>{c.text}</Text>
                    <Text style={styles.commentTime}>{timeAgo(c.created_at)}</Text>
                  </View>
                );
              })}
              {(commentingOn?.comments || []).length === 0 && (
                <Text style={{ color: colors.textMuted, textAlign: 'center', padding: 16 }}>
                  No comments yet
                </Text>
              )}
            </ScrollView>
            {editingComment && <View style={styles.editNotice}><Text testID="comment-editing-label" style={styles.commentText}>Editing your comment</Text><Pressable testID="comment-edit-cancel" disabled={commentBusy} style={styles.commentAction} onPress={() => { setEditingComment(null); setCommentText(''); }}><Text style={styles.actionLink}>Cancel edit</Text></Pressable></View>}
            {needsVerification && <Pressable testID="comments-verify-email" style={styles.retry} onPress={() => { closeComments(); ensureVerified(); }}><Text style={styles.actionLink}>Verify your email to comment</Text></Pressable>}
            <View style={styles.composerRow}>
              <TextInput
                testID="comment-input"
                value={commentText}
                onChangeText={setCommentText}
                placeholder={editingComment ? 'Edit your comment…' : 'Add a comment…'}
                editable={!commentBusy}
                multiline
                maxLength={2000}
                placeholderTextColor={colors.textMuted}
                style={styles.commentInput}
              />
              <Pressable testID="comment-submit" accessibilityRole="button" accessibilityState={{ disabled: commentBusy || !commentText.trim() }} accessibilityLabel={editingComment ? 'Save comment' : 'Send comment'} disabled={commentBusy || !commentText.trim()} onPress={submitComment} style={[styles.sendBtn, (commentBusy || !commentText.trim()) && { opacity: 0.5 }]}>
                {commentBusy ? <ActivityIndicator color={colors.white} /> : <Ionicons name={editingComment ? 'checkmark' : 'paper-plane'} size={18} color={colors.white} />}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  feed: { padding: spacing.lg, gap: 10, paddingBottom: 120, width: '100%', maxWidth: 820, alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing['2xl'], paddingBottom: spacing.md },
  kicker: { ...type.overline, color: colors.textMuted, letterSpacing: 0.8 },
  title: { ...type.h2, color: colors.text, marginTop: 4 },
  newBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.coral, alignItems: 'center', justifyContent: 'center', ...shadow.coral },
  card: { backgroundColor: '#fff', borderRadius: radius['2xl'], padding: spacing.lg, borderWidth: 1, borderColor: colors.border, ...shadow.soft, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.bgMuted },
  name: { fontWeight: '600', color: colors.text, fontSize: 15 },
  coachPill: { backgroundColor: '#E8FBFF', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  coachText: { fontSize: 9, fontWeight: '600', color: colors.blue, letterSpacing: 1 },
  time: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  body: { color: colors.text, fontSize: 15, lineHeight: 22 },
  actions: { flexDirection: 'row', gap: 16, paddingTop: 4 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, minWidth: 44 },
  actionText: { color: colors.textMuted, fontWeight: '500', fontSize: 13 },
  modalRoot: { flex: 1, minHeight: 0, justifyContent: 'flex-end', overflow: 'hidden' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    backgroundColor: '#fff', borderTopLeftRadius: radius['3xl'], borderTopRightRadius: radius['3xl'],
    padding: spacing['2xl'], gap: 12, flexShrink: 1, minHeight: 0,
  },
  sheetHandle: { width: 44, height: 5, borderRadius: 999, backgroundColor: colors.bgMuted, alignSelf: 'center' },
  sheetTitle: { ...type.h3, color: colors.text, flex: 1 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 0 },
  commentList: { flexGrow: 0, flexShrink: 1, minHeight: 0, maxHeight: 300 },
  sheetInput: { backgroundColor: colors.bgSoft, borderRadius: radius.lg, padding: 16, minHeight: 100, maxHeight: 220, flexShrink: 1, color: colors.text, fontSize: 15, textAlignVertical: 'top' },
  sheetCta: { backgroundColor: colors.coral, minHeight: 48, flexShrink: 0, paddingVertical: 16, borderRadius: 999, alignItems: 'center', ...shadow.coral },
  sheetCtaText: { color: '#fff', fontWeight: '600', fontSize: 15 },
  commentRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  commentName: { fontWeight: '600', color: colors.text, fontSize: 13 },
  commentText: { color: colors.text, marginTop: 2 },
  commentTime: { color: colors.textMuted, fontSize: 11, marginTop: 2, fontWeight: '600' },
  composerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4, flexShrink: 0 },
  commentInput: { flex: 1, minHeight: 44, maxHeight: 100, backgroundColor: colors.bgSoft, borderRadius: 22, paddingHorizontal: 14, paddingVertical: 10, color: colors.text },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.coral, alignItems: 'center', justifyContent: 'center' },
  commentAction: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  editNotice: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-end' },
  retry: { padding: spacing.md, minHeight: 44 },
  error: { ...type.body, color: colors.error },
  actionLink: { fontSize: 12, fontWeight: '600', color: colors.blue },
});
