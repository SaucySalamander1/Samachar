import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Feed from './Feed';
import { Post } from '../lib/posts';
import { Section } from '../lib/sections';

// One screen for one or two sections. With two, a switch at the top moves between them,
// and each section keeps its own feed and its own "new" button.
export default function SectionScreen({
  title,
  sections,
  onOpen,
  onNew,
}: {
  title: string;
  sections: Section[];
  onOpen: (post: Post) => void;
  onNew: (section: Section) => void;
}) {
  const [activeKey, setActiveKey] = useState(sections[0].key);
  const active = sections.find((s) => s.key === activeKey) ?? sections[0];

  return (
    <View style={{ flex: 1, gap: 12 }}>
      <Text style={{ fontSize: 22, fontWeight: '700' }}>{title}</Text>

      {sections.length > 1 ? (
        <View style={{ flexDirection: 'row', backgroundColor: '#ECEEEC', borderRadius: 12, padding: 4 }}>
          {sections.map((s) => (
            <Pressable
              key={s.key}
              onPress={() => setActiveKey(s.key)}
              style={{
                flex: 1,
                paddingVertical: 8,
                alignItems: 'center',
                borderRadius: 9,
                backgroundColor: active.key === s.key ? '#fff' : 'transparent',
              }}
            >
              <Text
                style={{
                  fontWeight: '600',
                  color: active.key === s.key ? (s.danger ? '#B91C1C' : '#0B5C39') : '#55625A',
                }}
              >
                {s.title}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <Text style={{ color: '#55625A' }}>{active.blurb}</Text>

      <Pressable
        onPress={() => onNew(active)}
        style={{
          backgroundColor: active.danger ? '#B91C1C' : '#0B7A4B',
          padding: 14,
          borderRadius: 12,
          alignItems: 'center',
        }}
      >
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>{active.newLabel}</Text>
      </Pressable>

      <Feed
        key={active.key}
        types={active.types}
        emptyText={active.emptyText}
        onOpen={onOpen}
      />
    </View>
  );
}