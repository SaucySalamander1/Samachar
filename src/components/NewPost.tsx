import { useState } from 'react';
import { Image, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { decode } from 'base64-arraybuffer';
import { supabase } from '../lib/supabase';

const TYPES = [
  { key: 'emergency', label: 'Emergency' },
  { key: 'help_needed', label: 'Help needed' },
  { key: 'opportunity', label: 'Jobs' },
  { key: 'social_work', label: 'Social work' },
  { key: 'civic_issue', label: 'Civic issue' },
];

// These types need a photo taken right now, not one from the gallery.
const LIVE_ONLY = ['emergency', 'civic_issue'];

async function uploadPhoto(asset: ImagePicker.ImagePickerAsset) {
  let step = 'resize';
  try {
    // Shrink first: a camera photo can be several MB, which is slow on mobile data.
    const small = await manipulateAsync(
      asset.uri,
      asset.width > 1080 ? [{ resize: { width: 1080 } }] : [],
      { compress: 0.7, format: SaveFormat.JPEG, base64: true }
    );
    if (!small.base64) throw new Error('No image data was produced.');

    // Turn the photo into raw bytes and check it is a real photo, not an empty file.
    step = 'upload';
    const bytes = decode(small.base64);
    if (bytes.byteLength < 5000) {
      throw new Error(`The photo is too small (${bytes.byteLength} bytes).`);
    }
    const path = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`;
    const { error } = await supabase.storage
      .from('post-media')
      .upload(path, bytes, { contentType: 'image/jpeg' });
    if (error) throw new Error(error.message);
    return path;
  } catch (e: any) {
    throw new Error(`Photo ${step} failed: ${e?.message ?? e}`);
  }
}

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
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [photoSource, setPhotoSource] = useState<'camera' | 'gallery' | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const liveOnly = LIVE_ONLY.includes(type);

  async function takePhoto() {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setMessage('Camera permission is needed to take a photo.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.6,
      exif: false,
    });
    if (!result.canceled) {
      setPhoto(result.assets[0]);
      setPhotoSource('camera');
      setMessage('');
    }
  }

  async function choosePhoto() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.6,
      exif: false,
    });
    if (!result.canceled) {
      setPhoto(result.assets[0]);
      setPhotoSource('gallery');
      setMessage('');
    }
  }

  async function submit() {
    const body = text.trim();
    if (!body) {
      setMessage('Write what you saw or need.');
      return;
    }
    if (liveOnly && photo && photoSource !== 'camera') {
      setMessage('Emergency and civic posts need a photo taken now. Tap Take photo.');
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

      let mediaPath: string | null = null;
      if (photo) mediaPath = await uploadPhoto(photo);

      const { error } = await supabase.from('posts').insert({
        author_id: userId,
        post_type: type,
        body,
        location: `SRID=4326;POINT(${longitude} ${latitude})`,
        area_label: areaLabel,
        is_anonymous: anon,
        media_path: mediaPath,
      });
      if (error) setMessage(error.message);
      else {
        setMessage('Submitted for review.');
        setText('');
        setPhoto(null);
        setPhotoSource(null);
      }
    } catch (e: any) {
      setMessage(e?.message ?? 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  const photoButton = {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#0B7A4B',
  };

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

      {photo ? (
        <View style={{ gap: 8 }}>
          <Image
            source={{ uri: photo.uri }}
            style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 12 }}
            resizeMode="cover"
          />
          <Pressable
            onPress={() => {
              setPhoto(null);
              setPhotoSource(null);
            }}
          >
            <Text style={{ color: '#B91C1C', fontWeight: '600' }}>Remove photo</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable style={photoButton} onPress={takePhoto}>
            <Text style={{ color: '#0B5C39', fontWeight: '600' }}>Take photo</Text>
          </Pressable>
          {!liveOnly ? (
            <Pressable style={photoButton} onPress={choosePhoto}>
              <Text style={{ color: '#0B5C39', fontWeight: '600' }}>Choose from gallery</Text>
            </Pressable>
          ) : null}
        </View>
      )}
      {liveOnly && !photo ? (
        <Text style={{ fontSize: 12, color: '#55625A' }}>
          Photos for this type must be taken right now, so others can trust them.
        </Text>
      ) : null}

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
        <Text style={{ color: '#fff', fontWeight: '600' }}>{busy ? 'Submitting...' : 'Submit'}</Text>
      </Pressable>
      <Pressable onPress={onDone} style={{ alignItems: 'center', padding: 8 }}>
        <Text style={{ color: '#0B5C39', fontWeight: '600' }}>Back</Text>
      </Pressable>
      {message ? <Text>{message}</Text> : null}
    </ScrollView>
  );
}