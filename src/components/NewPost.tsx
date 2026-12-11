import { useState } from 'react';
import { Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import * as Location from 'expo-location';
import { supabase } from '../lib/supabase';

const TYPES = [
  { key: 'emergency', label: 'Emergency' },
  { key: 'help_needed', label: 'Help needed' },
  { key: 'opportunity', label: 'Opportunity' },
  { key: 'social_work', label: 'Social work' },
  { key: 'civic_issue', label: 'Civic issue' },
];

export default function NewPost({
  userId,
  areaLabel,
  onDone,
}: {
  userId: string;
  areaLabel: string | null;
  onDone: () => void;
}) {
  const [type, setType] = useState('help_needed');
  const [text, setText] = useState('');
  const [anon, setAnon] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    const body = text.trim();
    if (!body) {
      setMessage('Write what you saw or need.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        setMessage('Location permission is needed to post.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({});
      const { latitude, longitude } = pos.coords;
      const { error } = await supabase.from('posts').insert({
        author_id: userId,
        post_type: type,
        body,
        location: `SRID=4326;POINT(${longitude} ${latitude})`,
        area_label: areaLabel,
        is_anonymous: anon,
      });
      if (error) setMessage(error.message);
      else {
        setMessage('Submitted for review.');
        setText('');
      }
    } catch (e: any) {
      setMessage(e?.message ?? 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 24, gap: 16, paddingTop: 60 }}>
      <Text style={{ fontSize: 24, fontWeight: '700' }}>New post</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {TYPES.map((t) => (
          <Pressable
            key={t.key}
            onPress={() => setType(t.key)}
            style={{
              paddingVertical: 8,
              paddingHorizontal: 12,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: type === t.key ? '#0B7A4B' : '#DCE2DD',
              backgroundColor: type === t.key ? '#0B7A4B' : '#fff',
            }}
          >
            <Text style={{ color: type === t.key ? '#fff' : '#14201A' }}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
      {type === 'emergency' ? (
        <Text style={{ color: '#B91C1C', fontWeight: '600' }}>
          If anyone is in danger, call 999 first.
        </Text>
      ) : null}
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder="Describe what you saw. Do not name or accuse anyone."
        multiline
        style={{
          borderWidth: 1,
          borderColor: '#DCE2DD',
          borderRadius: 12,
          padding: 12,
          fontSize: 16,
          minHeight: 120,
          textAlignVertical: 'top',
        }}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Switch value={anon} onValueChange={setAnon} />
        <Text>Post anonymously (hidden from other users)</Text>
      </View>
      <Pressable
        disabled={busy}
        onPress={submit}
        style={{
          backgroundColor: '#0B7A4B',
          padding: 14,
          borderRadius: 12,
          alignItems: 'center',
          opacity: busy ? 0.6 : 1,
        }}
      >
        <Text style={{ color: '#fff', fontWeight: '600' }}>Submit</Text>
      </Pressable>
      <Pressable onPress={onDone} style={{ alignItems: 'center', padding: 8 }}>
        <Text style={{ color: '#0B5C39', fontWeight: '600' }}>Back</Text>
      </Pressable>
      {message ? <Text>{message}</Text> : null}
    </ScrollView>
  );
}