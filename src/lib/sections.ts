export type Section = {
  key: string;
  title: string;
  blurb: string; // one line on the Home tile
  types: string[]; // post_type values that live in this section
  newLabel: string; // text on the section's own "new" button
  emptyText: string;
  danger?: boolean; // red styling, used only for emergencies
};

export const SECTIONS: Section[] = [
  {
    key: 'emergency',
    title: 'Emergency',
    blurb: 'Fires, crimes and disasters near you',
    types: ['emergency'],
    newLabel: 'Report an emergency',
    emptyText: 'No emergencies reported near you.',
    danger: true,
  },
  {
    key: 'civic',
    title: 'Civic issues',
    blurb: 'Broken lights, flooded roads, garbage',
    types: ['civic_issue'],
    newLabel: 'Report an issue',
    emptyText: 'No civic issues reported near you.',
  },
  {
    key: 'jobs',
    title: 'Jobs',
    blurb: 'Work and volunteering nearby',
    types: ['opportunity'],
    newLabel: 'Post a job',
    emptyText: 'No jobs posted near you yet.',
  },
  {
    key: 'help_needed',
    title: 'Help needed',
    blurb: 'Blood, lost pets and other requests',
    types: ['help_needed'],
    newLabel: 'Ask for help',
    emptyText: 'No help requests near you.',
  },
  {
    key: 'social_work',
    title: 'Social work',
    blurb: 'Cleanups, drives and events',
    types: ['social_work'],
    newLabel: 'Share a drive or event',
    emptyText: 'No drives or events near you yet.',
  },
];