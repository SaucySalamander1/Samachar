import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { Post } from '../lib/posts';
import { SECTIONS, Section } from '../lib/sections';
import NewPost from './NewPost';
import Feed from './Feed';
import PostDetail from './PostDetail';
import Help from './Help';
import SectionScreen from './SectionScreen';
import SetHome from './SetHome';

type Profile = { nickname: string; home_area: string | null; trust_level: string };
type Tab = 'home' | 'alerts' | 'jobs' | 'support' | 'help';

const bySection = (...keys: string[]) => SECTIONS.filter((s) => keys.includes(s.key));

// The five places in the bottom bar. Alerts and Support each hold two separate sections.
const TABS: {
  key: Tab;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconOn: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'home', label: 'Home', icon: 'home-outline', iconOn: 'home' },
  { key: 'alerts', label: 'Alerts', icon: 'warning-outline', iconOn: 'warning' },
  { key: 'jobs', label: 'Jobs', icon: 'briefcase-outline', iconOn: 'briefcase' },
  { key: 'support', label: 'Support', icon: 'people-outline', iconOn: 'people' },
  { key: 'help', label: 'Help', icon: 'call-outline', iconOn: 'call' },
];

export default function Home({ session }: { session: Session }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [nickname, setNickname] = useState('');
  const [area, setArea] = useState('Savar');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [newIn, setNewIn] = useState<Section | null>(null);
  const [openPost, setOpenPost] = useState<Post | null>(null);
  const [tab, setTab] = useState<Tab>('home');
  const [menuOpen, setMenuOpen] = useState(false);
  const [showSetHome, setShowSetHome] = useState(false);

  async function loadProfile() {
    const { data, error } = await supabase
      .from('profiles')
      .select('nickname, home_area, trust_level')
      .eq('id', session.user.id)
      .maybeSingle();
    if (error) setMessage(error.message);
    else setProfile(data);
    setLoading(false);
  }

  useEffect(() => {
    loadProfile();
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

  if (showSetHome) {
    return (
      <SetHome
        currentArea={profile.home_area}
        onDone={() => {
          setShowSetHome(false);
          loadProfile();
        }}
      />
    );
  }

  if (newIn) {
    return (
      <NewPost
        userId={session.user.id}
        areaLabel={profile.home_area}
        section={newIn}
        onDone={() => setNewIn(null)}
      />
    );
  }

  if (openPost) {
    return <PostDetail post={openPost} onBack={() => setOpenPost(null)} />;
  }

  const initial = profile.nickname.charAt(0).toUpperCase();

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      {/* Top bar */}
      <View
        style={{
          paddingTop: 54,
          paddingBottom: 10,
          paddingHorizontal: 20,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderBottomWidth: 1,
          borderColor: '#DCE2DD',
        }}
      >
        <Text style={{ fontSize: 24, fontWeight: '800', color: '#0B7A4B' }}>Samachar</Text>
        <Pressable
          onPress={() => setMenuOpen((o) => !o)}
          style={{
            width: 38,
            height: 38,
            borderRadius: 19,
            backgroundColor: '#E3EFE8',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontWeight: '700', color: '#0B5C39', fontSize: 16 }}>{initial}</Text>
        </Pressable>
      </View>

      {menuOpen ? (
        <View
          style={{
            margin: 12,
            padding: 14,
            gap: 4,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: '#DCE2DD',
            backgroundColor: '#F6F7F4',
          }}
        >
          <Text style={{ fontSize: 17, fontWeight: '700' }}>{profile.nickname}</Text>
          <Text style={{ color: '#55625A' }}>Area: {profile.home_area ?? 'not set'}</Text>
          <Text style={{ color: '#55625A' }}>Trust level: {profile.trust_level}</Text>
          <Pressable
            onPress={() => {
              setMenuOpen(false);
              setShowSetHome(true);
            }}
            style={{ paddingTop: 8 }}
          >
            <Text style={{ color: '#0B5C39', fontWeight: '600' }}>Set home area</Text>
          </Pressable>
          <Pressable onPress={() => supabase.auth.signOut()} style={{ paddingTop: 8 }}>
            <Text style={{ color: '#B91C1C', fontWeight: '600' }}>Sign out</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Screen for the selected tab */}
      <View style={{ flex: 1, paddingTop: 12, paddingHorizontal: 20 }}>
        {tab === 'home' ? (
          <View style={{ flex: 1, gap: 12 }}>
            <Text style={{ fontSize: 22, fontWeight: '700' }}>Near you</Text>
            <Text style={{ color: '#55625A' }}>
              Everything happening around you. To post, open Alerts, Jobs or Support.
            </Text>
            <Feed onOpen={setOpenPost} />
          </View>
        ) : null}
        {tab === 'alerts' ? (
          <SectionScreen
            title="Alerts"
            sections={bySection('emergency', 'civic')}
            onOpen={setOpenPost}
            onNew={setNewIn}
          />
        ) : null}
        {tab === 'jobs' ? (
          <SectionScreen
            title="Jobs"
            sections={bySection('jobs')}
            onOpen={setOpenPost}
            onNew={setNewIn}
          />
        ) : null}
        {tab === 'support' ? (
          <SectionScreen
            title="Support"
            sections={bySection('help_needed', 'social_work')}
            onOpen={setOpenPost}
            onNew={setNewIn}
          />
        ) : null}
        {tab === 'help' ? <Help /> : null}
      </View>

      {/* Bottom bar */}
      <View
        style={{
          flexDirection: 'row',
          paddingTop: 8,
          paddingBottom: 22,
          paddingHorizontal: 8,
          borderTopWidth: 1,
          borderColor: '#DCE2DD',
          backgroundColor: '#fff',
        }}
      >
        {TABS.map((t) => {
          const on = tab === t.key;
          const color = on ? (t.key === 'help' ? '#B91C1C' : '#0B7A4B') : '#55625A';
          return (
            <Pressable
              key={t.key}
              onPress={() => {
                setTab(t.key);
                setMenuOpen(false);
              }}
              style={{ flex: 1, alignItems: 'center', gap: 2, paddingVertical: 4 }}
            >
              <Ionicons name={on ? t.iconOn : t.icon} size={24} color={color} />
              <Text style={{ fontSize: 11, fontWeight: '600', color }}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}