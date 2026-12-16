import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { supabase } from '../lib/supabase';

// Approximate centre points. The server rounds them to about 1 km before saving.
const AREAS = [
  { name: 'Savar', lat: 23.85, lng: 90.26 },
  { name: 'Ashulia', lat: 23.9, lng: 90.28 },
  { name: 'Dhamrai', lat: 23.92, lng: 90.21 },
  { name: 'Mirpur', lat: 23.81, lng: 90.37 },
  { name: 'Uttara', lat: 23.88, lng: 90.38 },
  { name: 'Mohammadpur', lat: 23.76, lng: 90.36 },
  { name: 'Dhanmondi', lat: 23.75, lng: 90.37 },
  { name: 'Banani', lat: 23.79, lng: 90.4 },
  { name: 'Gulshan', lat: 23.79, lng: 90.41 },
  { name: 'Motijheel', lat: 23.73, lng: 90.42 },
];

export default function SetHome({
  currentArea,
  onDone,
}: {
  currentArea: string | null;
  onDone: () => void;
}) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(lat: number, lng: number, label: string | null) {
    setBusy(true);
    setMessage('');
    const { error } = await supabase.rpc('set_home_area', {
      p_lat: lat,
      p_lng: lng,
      p_label: label,
    });
    setBusy(false);
    setMessage(error ? error.message : label ? `Home area saved: ${label}.` : 'Home area saved.');
  }

  async function useHere() {
    setBusy(true);
    setMessage('');
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        setBusy(false);
        setMessage('Location permission is needed.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setBusy(false);
      await save(pos.coords.latitude, pos.coords.longitude, null);
    } catch (e: any) {
      setBusy(false);
      setMessage(e?.message ?? 'Could not get your location.');
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 60, gap: 14 }}>
      <Text style={{ fontSize: 24, fontWeight: '700' }}>Set your home area</Text>
      <Text style={{ color: '#55625A' }}>
        Your feed opens around this place, even when you are far away. It is saved to about 1 km, never your exact address.
      </Text>
      <Text style={{ fontWeight: '600' }}>Current: {currentArea ?? 'not set'}</Text>

      <Pressable
        disabled={busy}
        onPress={useHere}
        style={{
          backgroundColor: '#0B7A4B',
          padding: 14,
          borderRadius: 12,
          alignItems: 'center',
          opacity: busy ? 0.6 : 1,
        }}
      >
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>Use my current location</Text>
      </Pressable>
      <Text style={{ fontSize: 12, color: '#55625A' }}>
        Only use this when you are at home. The name stays as it is, so pick from the list to change the name too.
      </Text>

      <Text style={{ fontSize: 16, fontWeight: '700', marginTop: 6 }}>Or pick an area</Text>
      <View style={{ gap: 8 }}>
        {AREAS.map((a) => (
          <Pressable
            key={a.name}
            disabled={busy}
            onPress={() => save(a.lat, a.lng, a.name)}
            style={{
              padding: 14,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: currentArea === a.name ? '#0B7A4B' : '#DCE2DD',
              backgroundColor: currentArea === a.name ? '#E3EFE8' : '#fff',
              opacity: busy ? 0.6 : 1,
            }}
          >
            <Text style={{ fontWeight: '600', fontSize: 16 }}>{a.name}</Text>
          </Pressable>
        ))}
      </View>

      {message ? <Text style={{ color: '#14201A', fontWeight: '600' }}>{message}</Text> : null}

      <Pressable onPress={onDone} style={{ alignItems: 'center', padding: 10 }}>
        <Text style={{ color: '#0B5C39', fontWeight: '600', fontSize: 16 }}>Done</Text>
      </Pressable>
    </ScrollView>
  );
}