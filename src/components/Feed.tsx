import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { supabase } from '../lib/supabase';

type Post = {
  id: string;
  post_type: string;
  body: string;
  area_label: string | null;
  status: string;
  created_at: string;
  distance_m: number;
  author_nickname: string | null;
};

const RADII = [2000, 5000, 10000, 20000];
const TYPE_LABEL: Record<string, string> = {
  emergency: 'Emergency',
  help_needed: 'Help needed',
  opportunity: 'Opportunity',
  social_work: 'Social work',
  civic_issue: 'Civic issue',
};

function timeAgo(iso: string) {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  return `${Math.floor(hrs / 24)} d ago`;
}

function dist(m: number) {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

export default function Feed() {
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
      if (err) setError(err.message);
      else setPosts((data ?? []) as Post[]);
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
        ListEmptyComponent={!loading ? <Text>No posts near you yet.</Text> : null}
        contentContainerStyle={{ gap: 10, paddingBottom: 24 }}
        renderItem={({ item }) => (
          <View
            style={{
              backgroundColor: '#fff',
              borderWidth: 1,
              borderColor: '#DCE2DD',
              borderRadius: 14,
              padding: 14,
              gap: 6,
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: '700',
                color: item.post_type === 'emergency' ? '#B91C1C' : '#0B5C39',
              }}
            >
              {TYPE_LABEL[item.post_type] ?? item.post_type}
              {item.status === 'confirmed' ? ' · Confirmed by nearby users' : ' · Unconfirmed'}
            </Text>
            <Text style={{ fontSize: 16 }}>{item.body}</Text>
            <Text style={{ fontSize: 12, color: '#55625A' }}>
              {item.author_nickname ?? 'Anonymous'} · {timeAgo(item.created_at)} · {dist(item.distance_m)} away
            </Text>
          </View>
        )}
      />
    </View>
  );
}