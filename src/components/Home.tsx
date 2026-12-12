import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { Post } from '../lib/posts';
import NewPost from './NewPost';
import Feed from './Feed';
import PostDetail from './PostDetail';

type Profile = { nickname: string; home_area: string | null; trust_level: string };

export default function Home({ session }: { session: Session }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [nickname, setNickname] = useState('');
  const [area, setArea] = useState('Savar');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPost, setShowPost] = useState(false);
  const [openPost, setOpenPost] = useState<Post | null>(null);

  useEffect(() => {
    supabase
      .from('profiles')
      .select('nickname, home_area, trust_level')
      .eq('id', session.user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) setMessage(error.message);
        else setProfile(data);
        setLoading(false);
      });
  }, [session.user.id]);

  async function save() {
    const name = nickname.trim();
    if (name.length < 3 || name.length > 30) {
      setMessage('Nickname must be 3 to 30 characters.');
      return;
    }
    setBusy(true);
    setMessage('');
    const { error } = await supabase.from('profiles').insert({
      id: session.user.id,
      nickname: name,
      home_area: area.trim() || null,
    });
    setBusy(false);
    if (error) setMessage(error.message);
    else setProfile({ nickname: name, home_area: area.trim() || null, trust_level: 'newcomer' });
  }

  const button = {
    backgroundColor: '#0B7A4B',
    padding: 14,
    borderRadius: 12,
    alignItems: 'center' as const,
    opacity: busy ? 0.6 : 1,
  };
  const input = {
    borderWidth: 1,
    borderColor: '#DCE2DD',
    borderRadius: 12,
    padding: 12,
    fontSize: 18,
  };

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
        <Text>Loading...</Text>
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16 }}>
        <Text style={{ fontSize: 24, fontWeight: '700' }}>Choose a nickname</Text>
        <Text>This is the name other people see. Your phone number stays private.</Text>
        <TextInput style={input} value={nickname} onChangeText={setNickname} placeholder="Nickname" autoCapitalize="none" />
        <Text>Home area</Text>
        <TextInput style={input} value={area} onChangeText={setArea} placeholder="Savar" />
        <Pressable style={button} disabled={busy} onPress={save}>
          <Text style={{ color: '#fff', fontWeight: '600' }}>Continue</Text>
        </Pressable>
        {message ? <Text style={{ color: '#B91C1C' }}>{message}</Text> : null}
      </View>
    );
  }

  if (showPost) {
    return (
      <NewPost
        userId={session.user.id}
        areaLabel={profile.home_area}
        onDone={() => setShowPost(false)}
      />
    );
  }

  if (openPost) {
    return <PostDetail post={openPost} onBack={() => setOpenPost(null)} />;
  }

  return (
    <View style={{ flex: 1, paddingTop: 60, paddingHorizontal: 20, gap: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View>
          <Text style={{ fontSize: 22, fontWeight: '700' }}>Hello, {profile.nickname}</Text>
          <Text style={{ color: '#55625A' }}>
            {profile.home_area ?? 'No area'} · {profile.trust_level}
          </Text>
        </View>
        <Pressable onPress={() => supabase.auth.signOut()}>
          <Text style={{ color: '#0B5C39', fontWeight: '600' }}>Sign out</Text>
        </Pressable>
      </View>
      <Pressable style={button} onPress={() => setShowPost(true)}>
        <Text style={{ color: '#fff', fontWeight: '600' }}>New post</Text>
      </Pressable>
      <Feed onOpen={setOpenPost} />
    </View>
  );
}