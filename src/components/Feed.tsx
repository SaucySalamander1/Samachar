import { useCallback, useEffect, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, Share, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { supabase } from '../lib/supabase';
import { JOB_KIND_LABEL, Post, TYPE_LABEL, dist, timeAgo } from '../lib/posts';

// 0 means no distance limit: browse everything.
const RADII = [2000, 5000, 10000, 20000, 0];
const PAGE = 50;

async function getPosition() {
  let perm = await Location.getForegroundPermissionsAsync();
  if (!perm.granted) perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) return null;
  const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60 * 1000 });
  if (last) return last;
  return Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
}

export default function Feed({
  onOpen,
  types,
  emptyText,
}: {
  onOpen: (post: Post) => void;
  types?: string[];
  emptyText?: string;
}) {
  // A stable text key, so passing a new array each render does not reload the feed.
  const typesKey = types ? types.join(',') : '';
  const [posts, setPosts] = useState<Post[]>([]);
  const [hasHome, setHasHome] = useState<boolean | null>(null);
  const [origin, setOrigin] = useState<'home' | 'here'>('home');
  const [radius, setRadius] = useState(20000);
  const [sort, setSort] = useState<'new' | 'near'>('new');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [imgNote, setImgNote] = useState('');

  // Does this person have a saved home point? That decides where the feed starts.
  useEffect(() => {
    supabase.rpc('has_home_point').then(({ data, error: err }) => {
      const has = !err && data === true;
      setHasHome(has);
      setOrigin(has ? 'home' : 'here');
    });
  }, []);

  const load = useCallback(
    async (offset: number, append: boolean) => {
      setError('');
      if (!append) setImgNote('');
      try {
        // From the home point the server needs no GPS, so the feed opens faster.
        let lat = 0;
        let lng = 0;
        if (origin === 'here') {
          const pos = await getPosition();
          if (!pos) {
            setError('Allow location to see posts near you.');
            setLoading(false);
            return;
          }
          lat = pos.coords.latitude;
          lng = pos.coords.longitude;
        }
        const { data, error: err } = await supabase.rpc('nearby_posts', {
          user_lat: lat,
          user_lng: lng,
          radius_m: radius,
          p_types: typesKey ? typesKey.split(',') : null,
          p_origin: origin,
          p_sort: sort,
          p_offset: offset,
        });
        if (err) {
          setError(err.message);
          setLoading(false);
          return;
        }
        const rows = (data ?? []) as Post[];
        setHasMore(rows.length >= PAGE);
        setPosts((prev) => {
          if (!append) return rows;
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...rows.filter((r) => !seen.has(r.id))];
        });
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
            prev.map((p) => ({
              ...p,
              media_url: p.media_path ? urls[p.media_path] ?? p.media_url ?? null : null,
            }))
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
    },
    [radius, typesKey, origin, sort]
  );

  // Start again from the first page whenever a control changes.
  useEffect(() => {
    if (hasHome === null) return;
    setLoading(true);
    load(0, false);
  }, [load, hasHome]);

  async function onRefresh() {
    setRefreshing(true);
    await load(0, false);
    setRefreshing(false);
  }

  async function loadMore() {
    if (loadingMore) return;
    setLoadingMore(true);
    await load(posts.length, true);
    setLoadingMore(false);
  }

  const chip = (active: boolean) => ({
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: active ? '#0B7A4B' : '#ECEEEC',
  });
  const chipText = (active: boolean) => ({
    color: active ? '#fff' : '#44514A',
    fontWeight: '600' as const,
  });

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
      {hasHome ? (
        <View style={{ flexDirection: 'row', backgroundColor: '#ECEEEC', borderRadius: 12, padding: 4, marginBottom: 10 }}>
          {(['home', 'here'] as const).map((o) => (
            <Pressable
              key={o}
              onPress={() => setOrigin(o)}
              style={{
                flex: 1,
                paddingVertical: 8,
                alignItems: 'center',
                borderRadius: 9,
                backgroundColor: origin === o ? '#fff' : 'transparent',
              }}
            >
              <Text style={{ fontWeight: '600', color: origin === o ? '#0B5C39' : '#55625A' }}>
                {o === 'home' ? 'My area' : 'Near me'}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : hasHome === false ? (
        <Text style={{ color: '#55625A', marginBottom: 8 }}>
          Your home area is not set yet, so this shows posts around where you are now.
        </Text>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
        {RADII.map((r) => (
          <Pressable key={r} onPress={() => setRadius(r)} style={chip(radius === r)}>
            <Text style={chipText(radius === r)}>{r === 0 ? 'All' : `${r / 1000} km`}</Text>
          </Pressable>
        ))}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <Text style={{ color: '#55625A', fontSize: 13 }}>Sort</Text>
        <Pressable onPress={() => setSort('new')} style={chip(sort === 'new')}>
          <Text style={chipText(sort === 'new')}>Newest</Text>
        </Pressable>
        <Pressable onPress={() => setSort('near')} style={chip(sort === 'near')}>
          <Text style={chipText(sort === 'near')}>Nearest</Text>
        </Pressable>
      </View>

      <Text style={{ fontSize: 12, color: '#55625A', marginBottom: 8 }}>
        {origin === 'home' ? 'Around your home area' : 'Around where you are now'},{' '}
        {radius === 0 ? 'no distance limit' : `within ${radius / 1000} km`}
      </Text>
      {error ? <Text style={{ color: '#B91C1C', marginBottom: 8 }}>{error}</Text> : null}
      {imgNote ? <Text style={{ color: '#B91C1C', marginBottom: 8 }}>{imgNote}</Text> : null}
      {loading && !refreshing ? <Text>Loading...</Text> : null}
      <FlatList
        data={posts}
        keyExtractor={(p) => p.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={loading ? undefined : <Text>{emptyText ?? 'No posts near you yet.'}</Text>}
        contentContainerStyle={{ gap: 10, paddingBottom: 24 }}
        ListFooterComponent={
          hasMore ? (
            <Pressable
              onPress={loadMore}
              style={{ alignItems: 'center', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#0B7A4B' }}
            >
              <Text style={{ color: '#0B5C39', fontWeight: '600' }}>
                {loadingMore ? 'Loading...' : 'Load more'}
              </Text>
            </Pressable>
          ) : undefined
        }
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
              {item.post_type === 'opportunity' && item.job_title ? (
                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 18, fontWeight: '700' }}>{item.job_title}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {item.job_kind ? (
                      <View style={{ backgroundColor: '#E3EFE8', borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#0B5C39' }}>
                          {JOB_KIND_LABEL[item.job_kind] ?? item.job_kind}
                        </Text>
                      </View>
                    ) : null}
                    {item.job_pay ? (
                      <View style={{ backgroundColor: '#ECEEEC', borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 }}>
                        <Text style={{ fontSize: 12, fontWeight: '600', color: '#44514A' }}>{item.job_pay}</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              ) : null}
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
                  <Text style={{ fontSize: 12, color: '#55625A' }}>
                    {origin === 'home' ? dist(item.distance_m).replace(' away', ' from home') : dist(item.distance_m)}
                  </Text>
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