import { useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { supabase } from '../lib/supabase';
import { CONFIRMABLE, Post, TYPE_LABEL, dist, timeAgo } from '../lib/posts';

export default function PostDetail({ post, onBack }: { post: Post; onBack: () => void }) {
  const [status, setStatus] = useState(post.status);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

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

  const isEmergency = post.post_type === 'emergency';

  return (
    <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 60, gap: 14 }}>
      <Pressable onPress={onBack}>
        <Text style={{ color: '#0B5C39', fontWeight: '600', fontSize: 16 }}>Back to feed</Text>
      </Pressable>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ fontSize: 14, fontWeight: '700', color: isEmergency ? '#B91C1C' : '#0B5C39' }}>
          {TYPE_LABEL[post.post_type] ?? post.post_type}
        </Text>
        <Text style={{ fontSize: 13, fontWeight: '600', color: status === 'confirmed' ? '#0B5C39' : '#55625A' }}>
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

      <View style={{ flexDirection: 'row', gap: 14 }}>
        <Text style={{ fontSize: 13, color: '#55625A' }}>{post.author_nickname ?? 'Anonymous'}</Text>
        <Text style={{ fontSize: 13, color: '#55625A' }}>{timeAgo(post.created_at)}</Text>
        <Text style={{ fontSize: 13, color: '#55625A' }}>{dist(post.distance_m)}</Text>
      </View>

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
    </ScrollView>
  );
}