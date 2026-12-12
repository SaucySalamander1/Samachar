export type Post = {
  id: string;
  post_type: string;
  body: string;
  area_label: string | null;
  status: string;
  created_at: string;
  distance_m: number;
  author_nickname: string | null;
  media_path: string | null;
  media_url?: string | null;
  like_count?: number;
  comment_count?: number;
  liked_by_me?: boolean;
};

export const TYPE_LABEL: Record<string, string> = {
  emergency: 'Emergency',
  help_needed: 'Help needed',
  opportunity: 'Jobs',
  social_work: 'Social work',
  civic_issue: 'Civic issue',
};

// Only these post types can be confirmed with "I see this too".
export const CONFIRMABLE = ['emergency', 'civic_issue'];

export function timeAgo(iso: string) {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  return `${Math.floor(hrs / 24)} d ago`;
}

export function dist(m: number) {
  return m < 1000 ? `${Math.round(m)} m away` : `${(m / 1000).toFixed(1)} km away`;
}