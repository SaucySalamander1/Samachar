import { useCallback, useEffect, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, Share, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { supabase } from '../lib/supabase';
import { Post, TYPE_LABEL, dist, timeAgo } from '../lib/posts';

const RADII = [2000, 5000, 10000, 20000];

async function getPosition() {
  let perm = await Location.getForegroundPermissionsAsync();
  if (!perm.granted) perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) return null;
  const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60 * 1000 });
  if (last) return last;
  return Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
}

export default function Feed({ onOpen }: { onOpen: (post: Post) => void }) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [radius, setRadius] = useState(5000);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [imgNote, setImgNote] = useState('');

  const load = useCallback(async () => {
    setError('');
    setImgNote('');
    try {
      const pos = await getPosition();
      if (!pos) {
        setError('Allow location to see posts near you.');
        setLoading(false);
        return;
      }
      const { data, error: err } = await supabase.rpc('nearby_posts', {
        user_lat: pos.coords.latitude,
        user_lng: pos.coords.longitude,
        radius_m: radius,
      });
      if (err) {
        setError(err.message);
        setLoading(false);
        return;
      }
      const rows = (data ?? []) as Post[];
      setPosts(rows);
      setLoading(false);

      // Photos and like/comment counts load after the posts, so the feed appears fast.
      const loadPhotos = async () => {
        const paths = rows.map((r) => r.media_path).filter((p): p is string => !!p);
        if (!paths.length) return;
        const { data: signed, error: sErr } = await supabase.storage
          .from('post-media')
          .createSignedUrls(paths, 3600);
        if (sErr) {
          setImgNote(`Photos could not load: ${sErr.message}`);
          return;
        }
        const urls: Record<string, string> = {};
        signed?.forEach((s) => {
          if (s.path && s.signedUrl) urls[s.path] = s.signedUrl;
        });
        setPosts((prev) =>
          prev.map((p) => ({ ...p, media_url: p.media_path ? urls[p.media_path] ?? null : null }))
        );
        if (Object.keys(urls).length < paths.length) {
          setImgNote('Some photos could not be found in storage.');
        }
      };

      const loadStats = async () => {
        if (!rows.length) return;
        const { data: st } = await supabase.rpc('posts_stats', {
          p_post_ids: rows.map((r) => r.id),
        });
        const byId: Record<string, any> = {};
        ((st ?? []) as any[]).forEach((s) => {
          byId[s.post_id] = s;
        });
        setPosts((prev) =>
          prev.map((p) =>
            byId[p.id]
              ? {
                  ...p,
                  like_count: byId[p.id].like_count,
                  comment_count: byId[p.id].comment_count,
                  liked_by_me: byId[p.id].liked_by_me,
                }
              : p
          )
        );
      };

      await Promise.all([loadPhotos(), loadStats()]);
    } catch (e: any) {
      setError(e?.message ?? 'Something went wrong.');
      setLoading(false);
    }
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

  async function toggleLike(item: Post) {
    const wasLiked = !!item.liked_by_me;
    const base = item.like_count ?? 0;
    const patch = (liked: boolean, count: number) =>
      setPosts((ps) =>
        ps.map((p) => (p.id === item.id ? { ...p, liked_by_me: liked, like_count: count } : p))
      );
    patch(!wasLiked, base + (wasLiked ? -1 : 1));
    const { data, error: err } = await supabase.rpc('toggle_like', { p_post_id: item.id });
    if (err) {
      patch(wasLiked, base);
      setError(err.message);
      return;
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (row) patch(row.liked, row.like_count);
  }

  async function sharePost(item: Post) {
    try {
      await Share.share({
        message: `${TYPE_LABEL[item.post_type] ?? 'Post'}${
          item.area_label ? ' in ' + item.area_label : ''
        }: ${item.body}`,
      });
    } catch {
      // The person closed the share sheet.
    }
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
      {imgNote ? <Text style={{ color: '#B91C1C', marginBottom: 8 }}>{imgNote}</Text> : null}
      {loading && !refreshing ? <Text>Loading...</Text> : null}
      <FlatList
        data={posts}
        keyExtractor={(p) => p.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={loading ? undefined : <Text>No posts near you yet.</Text>}
        contentContainerStyle={{ gap: 10, paddingBottom: 24 }}
        renderItem={({ item }) => {
          const likes = item.like_count ?? 0;
          const comments = item.comment_count ?? 0;
          return (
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
                  onError={(e) => setImgNote(`A photo failed to load: ${e.nativeEvent.error}`)}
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

              {likes > 0 || comments > 0 ? (
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ fontSize: 12, color: '#55625A' }}>
                    {likes > 0 ? `${likes} ${likes === 1 ? 'like' : 'likes'}` : ''}
                  </Text>
                  <Text style={{ fontSize: 12, color: '#55625A' }}>
                    {comments > 0 ? `${comments} ${comments === 1 ? 'comment' : 'comments'}` : ''}
                  </Text>
                </View>
              ) : null}

              <View
                style={{
                  flexDirection: 'row',
                  borderTopWidth: 1,
                  borderColor: '#ECEEEC',
                  marginTop: 2,
                }}
              >
                <Pressable
                  onPress={() => toggleLike(item)}
                  style={{ flex: 1, paddingVertical: 10, alignItems: 'center' }}
                >
                  <Text style={{ fontWeight: '600', color: item.liked_by_me ? '#0B7A4B' : '#44514A' }}>
                    {item.liked_by_me ? 'Liked' : 'Like'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => onOpen(item)}
                  style={{ flex: 1, paddingVertical: 10, alignItems: 'center' }}
                >
                  <Text style={{ fontWeight: '600', color: '#44514A' }}>Comment</Text>
                </Pressable>
                <Pressable
                  onPress={() => sharePost(item)}
                  style={{ flex: 1, paddingVertical: 10, alignItems: 'center' }}
                >
                  <Text style={{ fontWeight: '600', color: '#44514A' }}>Share</Text>
                </Pressable>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}