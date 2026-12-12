import { useCallback, useEffect, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { supabase } from '../lib/supabase';
import { Post, TYPE_LABEL, dist, timeAgo } from '../lib/posts';
import * as ImageManipulator from 'expo-image-manipulator';

const RADII = [2000, 5000, 10000, 20000];

export default function Feed({ onOpen }: { onOpen: (post: Post) => void }) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [radius, setRadius] = useState(5000);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        setError('Allow location to see posts near you.');
        setLoading(false);
        return;
      }
      const pos = await Location.getCurrentPositionAsync({});
      const { data, error: err } = await supabase.rpc('nearby_posts', {
        user_lat: pos.coords.latitude,
        user_lng: pos.coords.longitude,
        radius_m: radius,
      });
      if (err) {
        setError(err.message);
      } else {
        const rows = (data ?? []) as Post[];
        const paths = rows.map((r) => r.media_path).filter((p): p is string => !!p);
        const urls: Record<string, string> = {};
        if (paths.length) {
          const { data: signed } = await supabase.storage
            .from('post-media')
            .createSignedUrls(paths, 3600);
          signed?.forEach((s) => {
            if (s.path && s.signedUrl) urls[s.path] = s.signedUrl;
          });
        }
        setPosts(
          rows.map((r) => ({
            ...r,
            media_url: r.media_path ? urls[r.media_path] ?? null : null,
          }))
        );
      }
    } catch (e: any) {
      setError(e?.message ?? 'Something went wrong.');
    }
    setLoading(false);
  }, [radius]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
        {RADII.map((r) => (
          <Pressable
            key={r}
            onPress={() => setRadius(r)}
            style={{
              paddingVertical: 6,
              paddingHorizontal: 12,
              borderRadius: 999,
              backgroundColor: radius === r ? '#0B7A4B' : '#ECEEEC',
            }}
          >
            <Text style={{ color: radius === r ? '#fff' : '#44514A', fontWeight: '600' }}>
              {r / 1000} km
            </Text>
          </Pressable>
        ))}
      </View>
      {error ? <Text style={{ color: '#B91C1C', marginBottom: 8 }}>{error}</Text> : null}
      {loading && !refreshing ? <Text>Loading...</Text> : null}
      <FlatList
        data={posts}
        keyExtractor={(p) => p.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={loading ? undefined : <Text>No posts near you yet.</Text>}
        contentContainerStyle={{ gap: 10, paddingBottom: 24 }}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => onOpen(item)}
            style={{
              backgroundColor: '#fff',
              borderWidth: 1,
              borderColor: '#DCE2DD',
              borderLeftWidth: 4,
              borderLeftColor:
                item.post_type === 'emergency'
                  ? '#B91C1C'
                  : item.status === 'confirmed'
                  ? '#0B7A4B'
                  : '#DCE2DD',
              borderRadius: 14,
              padding: 14,
              gap: 8,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: '700',
                  color: item.post_type === 'emergency' ? '#B91C1C' : '#0B5C39',
                }}
              >
                {TYPE_LABEL[item.post_type] ?? item.post_type}
              </Text>
              {item.status === 'confirmed' ? (
                <Text style={{ fontSize: 12, fontWeight: '600', color: '#0B5C39' }}>
                  Confirmed nearby
                </Text>
              ) : null}
            </View>
            {item.media_url ? (
              <Image
                source={{ uri: item.media_url }}
                style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 10, backgroundColor: '#ECEEEC' }}
                resizeMode="cover"
              />
            ) : null}
            <Text numberOfLines={3} style={{ fontSize: 16, lineHeight: 22 }}>
              {item.body}
            </Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 12, color: '#55625A' }}>
                {item.author_nickname ?? 'Anonymous'}
              </Text>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Text style={{ fontSize: 12, color: '#55625A' }}>{timeAgo(item.created_at)}</Text>
                <Text style={{ fontSize: 12, color: '#55625A' }}>{dist(item.distance_m)}</Text>
              </View>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}