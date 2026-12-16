import { Linking, Pressable, ScrollView, Text, View } from 'react-native';

// Confirm each number on an official government source before launch.
const HELPLINES = [
  { number: '109', name: 'Violence against women and children' },
  { number: '1098', name: 'National Child Helpline' },
  { number: '333', name: 'Violence against women and child marriage' },
];

export default function Help() {
  return (
    <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 24 }}>
      <Text style={{ fontSize: 22, fontWeight: '700' }}>Get help</Text>

      <Pressable
        onPress={() => Linking.openURL('tel:999')}
        style={{ backgroundColor: '#B91C1C', padding: 20, borderRadius: 16, alignItems: 'center', gap: 4 }}
      >
        <Text style={{ color: '#fff', fontSize: 26, fontWeight: '700' }}>Call 999</Text>
        <Text style={{ color: '#fff', fontSize: 14 }}>Police, fire and ambulance</Text>
      </Pressable>

      <Text style={{ color: '#55625A' }}>
        A button opens your phone's dialer with the number ready. You press call yourself.
      </Text>

      <Text style={{ fontSize: 16, fontWeight: '700', marginTop: 4 }}>National helplines</Text>
      {HELPLINES.map((h) => (
        <View
          key={h.number}
          style={{
            backgroundColor: '#fff',
            borderWidth: 1,
            borderColor: '#DCE2DD',
            borderRadius: 14,
            padding: 14,
            gap: 10,
          }}
        >
          <View>
            <Text style={{ fontSize: 20, fontWeight: '700' }}>{h.number}</Text>
            <Text style={{ color: '#55625A' }}>{h.name}</Text>
          </View>
          <Pressable
            onPress={() => Linking.openURL(`tel:${h.number}`)}
            style={{
              alignSelf: 'flex-start',
              paddingVertical: 10,
              paddingHorizontal: 16,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: '#0B7A4B',
            }}
          >
            <Text style={{ color: '#0B5C39', fontWeight: '600' }}>Call {h.number}</Text>
          </Pressable>
        </View>
      ))}

      <View style={{ backgroundColor: '#FCE9DF', borderRadius: 12, padding: 12 }}>
        <Text style={{ color: '#9A3412', fontWeight: '600' }}>
          This app is not an emergency service. If someone is in danger now, call 999.
        </Text>
      </View>
    </ScrollView>
  );
}