import { useState } from 'react';
import { Image, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { decode } from 'base64-arraybuffer';
import { supabase } from '../lib/supabase';
import { JOB_KIND_LABEL } from '../lib/posts';
import { Section } from '../lib/sections';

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
  section,
  onDone,
}: {
  userId: string;
  areaLabel: string | null;
  section: Section;
  onDone: () => void;
}) {
  // The section decides the post type, so a job can only be posted from Jobs.
  const type = section.types[0];
  const [text, setText] = useState('');
  const [anon, setAnon] = useState(false);
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [photoSource, setPhotoSource] = useState<'camera' | 'gallery' | null>(null);
  const [jobTitle, setJobTitle] = useState('');
  const [jobKind, setJobKind] = useState('full_time');
  const [jobPay, setJobPay] = useState('');
  const [jobApply, setJobApply] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const liveOnly = LIVE_ONLY.includes(type);
  const isJob = type === 'opportunity';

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
      setMessage(isJob ? 'Describe the work, hours and place.' : 'Write what you saw or need.');
      return;
    }
    if (isJob) {
      if (jobTitle.trim().length < 3) {
        setMessage('Add a job title (at least 3 characters).');
        return;
      }
      if (!jobApply.trim()) {
        setMessage('Say how to apply, without asking for money.');
        return;
      }
    }
    if (liveOnly && photo && photoSource !== 'camera') {
      setMessage('This section needs a photo taken now. Tap Take photo.');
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

      const row: Record<string, any> = {
        author_id: userId,
        post_type: type,
        body,
        location: `SRID=4326;POINT(${longitude} ${latitude})`,
        area_label: areaLabel,
        is_anonymous: anon,
        media_path: mediaPath,
      };
      if (isJob) {
        row.job_title = jobTitle.trim();
        row.job_kind = jobKind;
        row.job_pay = jobPay.trim() || null;
        row.job_apply = jobApply.trim();
      }

      const { error } = await supabase.from('posts').insert(row);
      if (error) setMessage(error.message);
      else {
        setMessage('Submitted for review.');
        setText('');
        setPhoto(null);
        setPhotoSource(null);
        setJobTitle('');
        setJobPay('');
        setJobApply('');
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
  const field = {
    borderWidth: 1,
    borderColor: '#DCE2DD',
    borderRadius: 12,
    padding: 12,
    fontSize: 16,
  };

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 24, gap: 16, paddingTop: 60 }}
    >
      <Text style={{ fontSize: 24, fontWeight: '700' }}>{section.newLabel}</Text>
      {type === 'emergency' ? (
        <Text style={{ color: '#B91C1C', fontWeight: '600' }}>
          If anyone is in danger, call 999 first.
        </Text>
      ) : null}

      {isJob ? (
        <View style={{ gap: 12 }}>
          <TextInput
            value={jobTitle}
            onChangeText={setJobTitle}
            placeholder="Job title, for example Shop assistant"
            maxLength={80}
            style={field}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {Object.entries(JOB_KIND_LABEL).map(([key, label]) => (
              <Pressable
                key={key}
                onPress={() => setJobKind(key)}
                style={{
                  paddingVertical: 8,
                  paddingHorizontal: 12,
                  borderRadius: 999,
                  backgroundColor: jobKind === key ? '#0B7A4B' : '#ECEEEC',
                }}
              >
                <Text style={{ color: jobKind === key ? '#fff' : '#44514A', fontWeight: '600' }}>
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={jobPay}
            onChangeText={setJobPay}
            placeholder="Pay, for example 15,000 BDT a month, or Negotiable"
            maxLength={60}
            style={field}
          />
          <TextInput
            value={jobApply}
            onChangeText={setJobApply}
            placeholder="How to apply: a phone number or a place to go"
            maxLength={200}
            style={field}
          />
          <View style={{ backgroundColor: '#FCE9DF', borderRadius: 12, padding: 12 }}>
            <Text style={{ color: '#9A3412', fontWeight: '600' }}>
              Never ask applicants for money. Posts that mention fees, deposits or payment apps are rejected.
            </Text>
          </View>
        </View>
      ) : null}

      <TextInput
        value={text}
        onChangeText={setText}
        placeholder={
          isJob
            ? 'Describe the work, hours and place.'
            : 'Describe what you saw or need. Do not name or accuse anyone.'
        }
        multiline
        style={{ ...field, minHeight: 120, textAlignVertical: 'top' }}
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
          Photos here must be taken right now, so others can trust them.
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