import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

// Turns 01700000001 into +8801700000001
function toE164(input: string) {
  const digits = input.replace(/\D/g, '');
  if (digits.startsWith('880')) return '+' + digits;
  if (digits.startsWith('0')) return '+880' + digits.slice(1);
  return '+880' + digits;
}

export default function Index() {
  const [session, setSession] = useState<Session | null>(null);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  async function sendCode() {
    setBusy(true);
    setMessage('');
    const { error } = await supabase.auth.signInWithOtp({ phone: toE164(phone) });
    setBusy(false);
    if (error) setMessage(error.message);
    else setStep('code');
  }

  async function verify() {
    setBusy(true);
    setMessage('');
    const { error } = await supabase.auth.verifyOtp({
      phone: toE164(phone),
      token: code,
      type: 'sms',
    });
    setBusy(false);
    if (error) setMessage(error.message);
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

  if (session) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16 }}>
        <Text style={{ fontSize: 20, fontWeight: '600' }}>Signed in</Text>
        <Text>Phone: {session.user.phone}</Text>
        <Pressable style={button} onPress={() => supabase.auth.signOut()}>
          <Text style={{ color: '#fff', fontWeight: '600' }}>Sign out</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16 }}>
      <Text style={{ fontSize: 24, fontWeight: '700' }}>Samachar</Text>
      <Text>
        {step === 'phone'
          ? 'Enter your mobile number'
          : 'Enter the 6-digit code'}
      </Text>
      {step === 'phone' ? (
        <TextInput
          style={input}
          value={phone}
          onChangeText={setPhone}
          placeholder="01XXXXXXXXX"
          keyboardType="phone-pad"
        />
      ) : (
        <TextInput
          style={input}
          value={code}
          onChangeText={setCode}
          placeholder="123456"
          keyboardType="number-pad"
          maxLength={6}
        />
      )}
      <Pressable
        style={button}
        disabled={busy}
        onPress={step === 'phone' ? sendCode : verify}
      >
        <Text style={{ color: '#fff', fontWeight: '600' }}>
          {step === 'phone' ? 'Send code' : 'Verify'}
        </Text>
      </Pressable>
      {message ? <Text style={{ color: '#B91C1C' }}>{message}</Text> : null}
    </View>
  );
}