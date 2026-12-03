// Every word printed in the book. Public information only.
// Keep it short: one line per entry (about 45 characters), a second only if
// it adds a fact (about 50).

export const PERSON = {
  name: 'Emad',
  place: 'Toronto',
  role: 'Finance Strategy Partner',
  employer: 'Opendoor',
  email: 'hi@emad.gg',
  x: '@_emadg',
  github: 'Emad-log',
  issuer: 'emad.gg',
};

export const LINKS = {
  email: 'mailto:hi@emad.gg',
  x: 'https://x.com/_emadg',
  github: 'https://github.com/Emad-log',
};

// The entry pages, in the order they are bound (page 4 onward), two to a
// spread: what is being built now; what is in use; what never shipped; what
// is finished.
//   status  the word in the Status field and on the stamp
//   role    printed as its own field
//   site    printed and linked (url); source links the code
//   access  printed where a site would be, when there is nothing to open
//   quiet   a shelved idea: one faint stamp, not two
//   from/to dates struck as ENTRY and EXIT stamps
export const ENTRIES = [
  {
    kind: 'project', name: 'Koa', status: 'BETA', role: 'Founder',
    site: 'koa.university', url: 'https://koa.university',
    what: 'An AI study partner for university students.',
    more: null,
  },
  {
    // Kept high-level on purpose: nothing internal, no numbers, and nothing
    // described as live that is not.
    kind: 'work', name: 'Opendoor', status: 'CURRENT', role: 'Finance Strategy Partner',
    what: 'Building a financial forecasting platform to simulate the business in real time.',
  },
  {
    kind: 'project', name: 'MyDocs', status: 'IN USE', access: 'Private',
    what: 'A document portal for mortgage files.',
    more: 'In real use today.',
  },
  {
    kind: 'project', name: 'hires.md', status: 'UNSHIPPED', quiet: true,
    what: 'Markdown resumes, searchable by AI agents.',
    more: 'A good idea that never shipped.',
  },
  {
    kind: 'project', name: 'Iolit', status: 'SHELVED', quiet: true,
    site: 'iolit.dev', url: 'https://iolit.dev', source: 'https://github.com/Emad-log/iolit-client',
    what: 'Your AI subscription should pay you back.',
    more: 'A waitlist for an idea that never took off.',
  },
  {
    kind: 'project', name: 'Oxeye', status: 'CLOSED', from: 'FEB 2020', to: 'SEP 2022',
    what: 'A clothing brand. One drop. It sold out.',
    more: 'February 2020 to September 2022.',
  },
];
export const PROJECTS = ENTRIES.filter((e) => e.kind === 'project');

// Research: BIPO (github.com/Emad-log/bipo). Every fact here is on its model card.
//   fields  the labelled links printed on the page, two to a row
export const RESEARCH = {
  name: 'BIPO', status: 'PUBLISHED',
  what: 'A text-to-image model that works on raw bytes.',
  more: '1B parameters. It draws 64x64 images.',
  fields: [
    { en: 'Paper', fr: 'Article', val: 'PDF', href: 'https://github.com/Emad-log/bipo/blob/main/paper/BIPO-paper.pdf' },
    { en: 'Code', fr: 'Code', val: 'GitHub', href: 'https://github.com/Emad-log/bipo' },
    { en: 'Weights', fr: 'Poids', val: 'Hugging Face', href: 'https://huggingface.co/emadgg/bipo-1b' },
    { en: 'Demo', fr: 'Démo', val: 'Hugging Face', href: 'https://huggingface.co/spaces/emadgg/bipo-demo' },
  ],
};

// Section ids used by tabs, edge labels and the contents page.
// `spread` = number of sheets turned (0 = closed, 1 = identity).
export const SECTIONS = [
  { id: 'identity', label: 'Identity', spread: 1, page: 2 },
  { id: 'projects', label: 'Projects', spread: 2, page: 4 },
  { id: 'research', label: 'Research', spread: 5, page: 10 },
];

// Thumb-index tabs printed at the fore-edge bleed (in page-height fractions,
// measured from the top of the page).
export const TABS = {
  identity: { from: 0.08, to: 0.22, color: '#b9c7cf', ink: '#33424d' },
  projects: { from: 0.25, to: 0.42, color: '#9fc4b4', ink: '#1f3d33' },
  research: { from: 0.45, to: 0.62, color: '#b8acd0', ink: '#352a4d' },
};
