import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { supabase } from '../lib/supabase';
import { CONFIRMABLE, Post, TYPE_LABEL, dist, timeAgo } from '../lib/posts';

type Comment = {
  id: string;
  parent_id: string | null;
  body: string;
  created_at: string;
  nickname: string;
  is_mine: boolean;
  like_count: number;
  liked_by_me: boolean;
};
type Stats = { like_count: number; comment_count: number; liked_by_me: boolean };

const REASONS = [
  { key: 'hate_or_abuse', label: 'Hate or abuse' },
  { key: 'false_or_rumour', label: 'False or a rumour' },
  { key: 'scam', label: 'Scam or asks for money' },
  { key: 'naming_or_accusing', label: 'Names or accuses someone' },
  { key: 'private_or_unsafe', label: 'Private details or unsafe' },
  { key: 'other', label: 'Something else' },
];

export default function PostDetail({ post, onBack }: { post: Post; onBack: () => void }) {
  const [status, setStatus] = useState(post.status);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState<Stats>({ like_count: 0, comment_count: 0, liked_by_me: false });
  const [comments, setComments] = useState<Comment[]>([]);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [sending, setSending] = useState(false);
  const [commentError, setCommentError] = useState('');
  const [reportTarget, setReportTarget] = useState<{ type: 'post' | 'comment'; id: string } | null>(null);
  const [reporting, setReporting] = useState(false);
  const inputRef = useRef<TextInput>(null);

  const loadExtras = useCallback(async () => {
    const [s, c] = await Promise.all([
      supabase.rpc('post_stats', { p_post_id: post.id }),
      supabase.rpc('get_comments', { p_post_id: post.id }),
    ]);
    const row = Array.isArray(s.data) ? s.data[0] : s.data;
    if (row) setStats(row as Stats);
    if (c.error) setCommentError(c.error.message);
    else setComments((c.data ?? []) as Comment[]);
  }, [post.id]);

  useEffect(() => {
    loadExtras();
  }, [loadExtras]);

  async function confirm() {
    setBusy(true);
    setNote('Checking your location...');
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        setNote('Location permission is needed to confirm.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({});
      const { data, error } = await supabase.rpc('confirm_post', {
        p_post_id: post.id,
        user_lat: pos.coords.latitude,
        user_lng: pos.coords.longitude,
      });
      if (error) {
        setNote(error.message);
        return;
      }
      const row = Array.isArray(data) ? data[0] : data;
      setStatus(row.post_status);
      setNote(`Thanks. ${row.confirmations} nearby confirmation(s) so far.`);
    } catch (e: any) {
      setNote(e?.message ?? 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleLike() {
    const wasLiked = stats.liked_by_me;
    setStats((s) => ({
      ...s,
      liked_by_me: !wasLiked,
      like_count: s.like_count + (wasLiked ? -1 : 1),
    }));
    const { data, error } = await supabase.rpc('toggle_like', { p_post_id: post.id });
    if (error) {
      setStats((s) => ({
        ...s,
        liked_by_me: wasLiked,
        like_count: s.like_count + (wasLiked ? 1 : -1),
      }));
      setNote(error.message);
      return;
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (row) setStats((s) => ({ ...s, liked_by_me: row.liked, like_count: row.like_count }));
  }

  async function sharePost() {
    try {
      await Share.share({
        message: `${TYPE_LABEL[post.post_type] ?? 'Post'}${
          post.area_label ? ' in ' + post.area_label : ''
        }: ${post.body}`,
      });
    } catch {
      // The person closed the share sheet.
    }
  }

  async function toggleCommentLike(c: Comment) {
    const was = c.liked_by_me;
    const base = c.like_count;
    const patch = (liked: boolean, count: number) =>
      setComments((cs) =>
        cs.map((x) => (x.id === c.id ? { ...x, liked_by_me: liked, like_count: count } : x))
      );
    patch(!was, base + (was ? -1 : 1));
    const { data, error } = await supabase.rpc('toggle_comment_like', { p_comment_id: c.id });
    if (error) {
      patch(was, base);
      setCommentError(error.message);
      return;
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (row) patch(row.liked, row.like_count);
  }

  async function sendReport(reason: string) {
    if (!reportTarget) return;
    const target = reportTarget;
    setReporting(true);
    const { data, error } = await supabase.rpc('report_content', {
      p_type: target.type,
      p_id: target.id,
      p_reason: reason,
    });
    setReporting(false);
    setReportTarget(null);
    if (error) {
      Alert.alert('Could not report', error.message);
      return;
    }
    if (data === 'hidden') {
      if (target.type === 'post') {
        Alert.alert(
          'Thanks',
          'Enough people reported this post, so it is hidden while a moderator reviews it.',
          [{ text: 'OK', onPress: onBack }]
        );
      } else {
        Alert.alert(
          'Thanks',
          'Enough people reported this comment, so it is hidden while a moderator reviews it.'
        );
        loadExtras();
      }
    } else {
      Alert.alert('Thanks', 'Your report was sent. It stays private.');
    }
  }

  function startReply(c: Comment) {
    setReplyTo(c);
    inputRef.current?.focus();
  }

  async function sendComment() {
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    setCommentError('');
    const { error } = await supabase.rpc('add_comment', {
      p_post_id: post.id,
      p_body: text,
      p_parent_id: replyTo ? replyTo.id : null,
    });
    setSending(false);
    if (error) {
      setCommentError(error.message);
      return;
    }
    setDraft('');
    setReplyTo(null);
    await loadExtras();
  }

  const isEmergency = post.post_type === 'emergency';
  const name = post.author_nickname ?? 'Anonymous';
  const initial = post.author_nickname ? post.author_nickname.charAt(0).toUpperCase() : '?';
  const likeWord = stats.like_count === 1 ? 'like' : 'likes';
  const commentWord = stats.comment_count === 1 ? 'comment' : 'comments';

  const topLevel = comments.filter((c) => !c.parent_id);
  const repliesOf = (id: string) => comments.filter((c) => c.parent_id === id);

  const actionButton = {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center' as const,
  };

  const renderComment = (c: Comment, isReply: boolean) => (
    <View key={c.id} style={{ flexDirection: 'row', gap: 10, marginLeft: isReply ? 42 : 0 }}>
      <View
        style={{
          width: isReply ? 26 : 32,
          height: isReply ? 26 : 32,
          borderRadius: 16,
          backgroundColor: '#ECEEEC',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontWeight: '700', color: '#44514A', fontSize: isReply ? 12 : 14 }}>
          {c.nickname.charAt(0).toUpperCase()}
        </Text>
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ backgroundColor: '#F6F7F4', borderRadius: 12, padding: 10, gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: '700' }}>
            {c.nickname}
            {c.is_mine ? ' (you)' : ''}
          </Text>
          <Text style={{ fontSize: 15, lineHeight: 21 }}>{c.body}</Text>
          <Text style={{ fontSize: 11, color: '#55625A' }}>{timeAgo(c.created_at)}</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 18, paddingLeft: 4 }}>
          <Pressable onPress={() => toggleCommentLike(c)}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: c.liked_by_me ? '#0B7A4B' : '#55625A' }}>
              {c.liked_by_me ? 'Liked' : 'Like'}
              {c.like_count > 0 ? ` (${c.like_count})` : ''}
            </Text>
          </Pressable>
          <Pressable onPress={() => startReply(c)}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: '#55625A' }}>Reply</Text>
          </Pressable>
          {!c.is_mine ? (
            <Pressable onPress={() => setReportTarget({ type: 'comment', id: c.id })}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: '#55625A' }}>Report</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 24, paddingTop: 60, gap: 14 }}
      >
        <Pressable onPress={onBack}>
          <Text style={{ color: '#0B5C39', fontWeight: '600', fontSize: 16 }}>Back to feed</Text>
        </Pressable>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: '#E3EFE8',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontSize: 18, fontWeight: '700', color: '#0B5C39' }}>{initial}</Text>
          </View>
          <View style={{ gap: 2, flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '700' }}>{name}</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {post.area_label ? (
                <Text style={{ fontSize: 12, color: '#55625A' }}>{post.area_label}</Text>
              ) : null}
              <Text style={{ fontSize: 12, color: '#55625A' }}>{timeAgo(post.created_at)}</Text>
              <Text style={{ fontSize: 12, color: '#55625A' }}>{dist(post.distance_m)}</Text>
            </View>
          </View>
          <Pressable onPress={() => setReportTarget({ type: 'post', id: post.id })}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: '#55625A' }}>Report</Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 14, fontWeight: '700', color: isEmergency ? '#B91C1C' : '#0B5C39' }}>
            {TYPE_LABEL[post.post_type] ?? post.post_type}
          </Text>
          <Text
            style={{
              fontSize: 13,
              fontWeight: '600',
              color: status === 'confirmed' ? '#0B5C39' : '#55625A',
            }}
          >
            {status === 'confirmed' ? 'Confirmed by nearby users' : 'Not yet confirmed'}
          </Text>
        </View>

        {post.media_url ? (
          <Image
            source={{ uri: post.media_url }}
            style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 12, backgroundColor: '#ECEEEC' }}
            resizeMode="cover"
          />
        ) : null}

        <Text style={{ fontSize: 18, lineHeight: 26 }}>{post.body}</Text>

        {post.post_type === 'opportunity' ? (
          <View style={{ backgroundColor: '#FCE9DF', borderRadius: 12, padding: 12 }}>
            <Text style={{ color: '#9A3412', fontWeight: '600' }}>
              Verify before you pay or share documents. Real employers never ask for an advance fee.
            </Text>
          </View>
        ) : null}

        {isEmergency ? (
          <Pressable
            onPress={() => Linking.openURL('tel:999')}
            style={{ backgroundColor: '#B91C1C', padding: 16, borderRadius: 12, alignItems: 'center' }}
          >
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>Call 999</Text>
          </Pressable>
        ) : null}

        {CONFIRMABLE.includes(post.post_type) ? (
          <Pressable
            disabled={busy}
            onPress={confirm}
            style={{
              padding: 14,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: '#0B7A4B',
              alignItems: 'center',
              opacity: busy ? 0.6 : 1,
            }}
          >
            <Text style={{ color: '#0B5C39', fontWeight: '600', fontSize: 16 }}>I see this too</Text>
          </Pressable>
        ) : null}

        {note ? <Text style={{ color: '#55625A' }}>{note}</Text> : null}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 13, color: '#55625A' }}>
            {stats.like_count} {likeWord}
          </Text>
          <Text style={{ fontSize: 13, color: '#55625A' }}>
            {stats.comment_count} {commentWord}
          </Text>
        </View>

        <View
          style={{
            flexDirection: 'row',
            borderTopWidth: 1,
            borderBottomWidth: 1,
            borderColor: '#DCE2DD',
          }}
        >
          <Pressable style={actionButton} onPress={toggleLike}>
            <Text style={{ fontWeight: '600', color: stats.liked_by_me ? '#0B7A4B' : '#44514A' }}>
              {stats.liked_by_me ? 'Liked' : 'Like'}
            </Text>
          </Pressable>
          <Pressable style={actionButton} onPress={() => inputRef.current?.focus()}>
            <Text style={{ fontWeight: '600', color: '#44514A' }}>Comment</Text>
          </Pressable>
          <Pressable style={actionButton} onPress={sharePost}>
            <Text style={{ fontWeight: '600', color: '#44514A' }}>Share</Text>
          </Pressable>
        </View>

        <View style={{ gap: 14 }}>
          {topLevel.length === 0 ? (
            <Text style={{ color: '#55625A' }}>No comments yet. Be the first.</Text>
          ) : (
            topLevel.map((c) => (
              <View key={c.id} style={{ gap: 8 }}>
                {renderComment(c, false)}
                {repliesOf(c.id).map((r) => renderComment(r, true))}
              </View>
            ))
          )}
        </View>

        {replyTo ? (
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              backgroundColor: '#E3EFE8',
              borderRadius: 10,
              paddingVertical: 8,
              paddingHorizontal: 12,
            }}
          >
            <Text style={{ color: '#0B5C39', fontWeight: '600' }}>Replying to {replyTo.nickname}</Text>
            <Pressable onPress={() => setReplyTo(null)}>
              <Text style={{ color: '#0B5C39', fontWeight: '700' }}>Cancel</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput
            ref={inputRef}
            value={draft}
            onChangeText={setDraft}
            placeholder={replyTo ? 'Write a reply' : 'Write a comment'}
            maxLength={500}
            style={{
              flex: 1,
              borderWidth: 1,
              borderColor: '#DCE2DD',
              borderRadius: 12,
              padding: 12,
              fontSize: 16,
            }}
          />
          <Pressable
            disabled={sending}
            onPress={sendComment}
            style={{
              backgroundColor: '#0B7A4B',
              paddingVertical: 12,
              paddingHorizontal: 16,
              borderRadius: 12,
              opacity: sending ? 0.6 : 1,
            }}
          >
            <Text style={{ color: '#fff', fontWeight: '600' }}>Send</Text>
          </Pressable>
        </View>
        {commentError ? <Text style={{ color: '#B91C1C' }}>{commentError}</Text> : null}
      </ScrollView>

      <Modal
        visible={!!reportTarget}
        transparent
        animationType="slide"
        onRequestClose={() => setReportTarget(null)}
      >
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' }}>
          <View
            style={{
              backgroundColor: '#fff',
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              padding: 20,
              paddingBottom: 32,
              gap: 8,
            }}
          >
            <Text style={{ fontSize: 18, fontWeight: '700' }}>
              Report this {reportTarget?.type === 'comment' ? 'comment' : 'post'}
            </Text>
            <Text style={{ color: '#55625A', marginBottom: 4 }}>
              Why are you reporting it? Your report is private.
            </Text>
            {REASONS.map((r) => (
              <Pressable
                key={r.key}
                disabled={reporting}
                onPress={() => sendReport(r.key)}
                style={{
                  padding: 14,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: '#DCE2DD',
                  opacity: reporting ? 0.6 : 1,
                }}
              >
                <Text style={{ fontWeight: '600', fontSize: 16 }}>{r.label}</Text>
              </Pressable>
            ))}
            <Pressable onPress={() => setReportTarget(null)} style={{ alignItems: 'center', padding: 10 }}>
              <Text style={{ color: '#0B5C39', fontWeight: '600', fontSize: 16 }}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}