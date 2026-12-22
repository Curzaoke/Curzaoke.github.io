import { normalizeForSearch, type PublicTrack } from '@karaoke-desk/shared';

export interface SongCategory {
  id: string;
  label: string;
  tagline: string;
  image: string;
  keywords: string[];
  crowdIdeas: Array<{ artist: string; title: string }>;
}

export const SONG_CATEGORIES: SongCategory[] = [
  {
    id: 'classics',
    label: 'Karaoke Classics',
    tagline: 'Guaranteed pub singalongs',
    image: './categories/classics.svg',
    keywords: [
      'queen',
      'abba',
      'neil diamond',
      'sweet caroline',
      'bon jovi',
      'journey',
      'elton john',
      'robbie williams',
      'angels',
      'oasis',
      'wonderwall',
      'fleetwood mac',
      'patsy cline',
      'frank sinatra',
      'my way',
      'elvis',
      'stevie wonder',
      'dolly parton',
      'jolene',
      '9 to 5',
      'toto',
      'africa',
      'van morrison',
      'brown eyed girl',
      'lynyrd skynyrd',
      'sweet home alabama',
      'john denver',
      'country roads',
      'billy joel',
      'piano man',
      'beatles',
      'hey jude',
      'tom jones',
      'delilah',
      'gloria gaynor',
      'i will survive',
      'tina turner',
      'proud mary',
      'simply the best',
    ],
    crowdIdeas: [
      { artist: 'Neil Diamond', title: 'Sweet Caroline' },
      { artist: 'Queen', title: 'Bohemian Rhapsody' },
      { artist: 'ABBA', title: 'Dancing Queen' },
      { artist: 'Journey', title: "Don't Stop Believin'" },
    ],
  },
  {
    id: 'ballads',
    label: 'Power Ballads',
    tagline: 'Belt your heart out',
    image: './categories/ballads.svg',
    keywords: [
      'adele',
      'celine dion',
      'mariah carey',
      'whitney houston',
      'i will always love you',
      'lewis capaldi',
      'someone you loved',
      'sam smith',
      'john legend',
      'all of me',
      'meat loaf',
      'aerosmith',
      'miss a thing',
      'prince',
      'purple rain',
      'kelly clarkson',
      'bruno mars',
      'when i was your man',
      'sinead',
      'nothing compares',
      'bonnie tyler',
      'total eclipse',
      'foreigner',
      'coldplay',
      'fix you',
      'christina aguilera',
      'leonard cohen',
      'hallelujah',
      'crazy',
      'patsy cline',
      'ed sheeran',
      'perfect',
      'thinking out loud',
    ],
    crowdIdeas: [
      { artist: 'Whitney Houston', title: 'I Will Always Love You' },
      { artist: 'Adele', title: 'Someone Like You' },
      { artist: 'Celine Dion', title: 'My Heart Will Go On' },
      { artist: 'Lewis Capaldi', title: 'Someone You Loved' },
    ],
  },
  {
    id: 'modern',
    label: 'Modern Hits',
    tagline: 'Fresh chart bangers',
    image: './categories/modern.svg',
    keywords: [
      'taylor swift',
      'ed sheeran',
      'azizam',
      'dua lipa',
      'chappell roan',
      'pink pony club',
      'hot to go',
      'sabrina carpenter',
      'espresso',
      'olivia rodrigo',
      'harry styles',
      'billie eilish',
      'miley cyrus',
      'flowers',
      'the weeknd',
      'blinding lights',
      'ariana grande',
      'lady gaga',
      'katy perry',
      'bruno mars',
      'uptown funk',
      'lizzo',
      'doja cat',
      'sza',
      'noah kahan',
      'stick season',
      'benson boone',
      'beautiful things',
      'teddy swims',
      'lose control',
      'charli xcx',
      'beyonce',
      'texas hold',
      'rihanna',
    ],
    crowdIdeas: [
      { artist: 'Chappell Roan', title: 'Pink Pony Club' },
      { artist: 'Sabrina Carpenter', title: 'Espresso' },
      { artist: 'Taylor Swift', title: 'Cruel Summer' },
      { artist: 'Teddy Swims', title: 'Lose Control' },
    ],
  },
  {
    id: 'rock',
    label: 'Rock & Indie',
    tagline: 'Loud guitars & air drums',
    image: './categories/rock.svg',
    keywords: [
      'the killers',
      'mr brightside',
      'arctic monkeys',
      'oasis',
      'green day',
      'blink 182',
      'blink-182',
      'ac/dc',
      'acdc',
      'foo fighters',
      'nirvana',
      'red hot chili',
      'kings of leon',
      'sex on fire',
      'paramore',
      'blur',
      'kaiser chiefs',
      'pulp',
      'common people',
      'guns n roses',
      'sweet child',
      'livin on a prayer',
      'summer of 69',
      'bryan adams',
      'cranberries',
      'zombie',
      'metallica',
      'linkin park',
      'my chemical romance',
      'fall out boy',
      'stereophonics',
      'dakota',
      'the darkness',
      'tenacious d',
    ],
    crowdIdeas: [
      { artist: 'The Killers', title: 'Mr. Brightside' },
      { artist: 'Bon Jovi', title: "Livin' on a Prayer" },
      { artist: 'Kings of Leon', title: 'Sex on Fire' },
      { artist: 'Oasis', title: "Don't Look Back in Anger" },
    ],
  },
  {
    id: 'throwbacks',
    label: '80s & 90s Gold',
    tagline: 'Pure nostalgia & disco',
    image: './categories/throwbacks.svg',
    keywords: [
      'spice girls',
      'wannabe',
      'backstreet boys',
      'i want it that way',
      'britney spears',
      'madonna',
      'like a prayer',
      'george michael',
      'wham',
      'rick astley',
      'cyndi lauper',
      'girls just want',
      'cher',
      'believe',
      'tlc',
      'no scrubs',
      'take that',
      'shania twain',
      'man i feel like a woman',
      'aqua',
      'barbie girl',
      'vengaboys',
      's club',
      'steps',
      'kylie minogue',
      'a-ha',
      'take on me',
      'erasure',
      'pet shop boys',
      'phil collins',
      'lionel richie',
      'michael jackson',
      'billie jean',
      'earth wind',
      'september',
      'bee gees',
      'stayin alive',
      'village people',
      'ymca',
    ],
    crowdIdeas: [
      { artist: 'Backstreet Boys', title: 'I Want It That Way' },
      { artist: 'Spice Girls', title: 'Wannabe' },
      { artist: 'Shania Twain', title: 'Man! I Feel Like a Woman!' },
      { artist: 'a-ha', title: 'Take On Me' },
    ],
  },
  {
    id: 'duets',
    label: 'Duets & Party',
    tagline: 'Grab a mate for the mic',
    image: './categories/duets.svg',
    keywords: [
      'grease',
      'summer nights',
      'youre the one that i want',
      'shallow',
      'bradley cooper',
      'islands in the stream',
      'kenny rogers',
      'dont go breaking my heart',
      'time of my life',
      'dirty dancing',
      'fairytale of new york',
      'pogues',
      'a whole new world',
      'aint no mountain',
      'marvin gaye',
      'kid rock',
      'picture',
      'sonny',
      'i got you babe',
      'duet',
      'feat',
      'ft.',
      ' & ',
      'love shack',
      'b-52',
      'proclaimers',
      '500 miles',
      'dexys',
      'come on eileen',
      'cotton eye joe',
      'macarena',
      'cha cha slide',
    ],
    crowdIdeas: [
      { artist: 'John Travolta & Olivia Newton-John', title: 'Summer Nights' },
      { artist: 'Lady Gaga & Bradley Cooper', title: 'Shallow' },
      { artist: 'Dolly Parton & Kenny Rogers', title: 'Islands in the Stream' },
      { artist: 'The Proclaimers', title: "I'm Gonna Be (500 Miles)" },
    ],
  },
];

/**
 * Smart Auto-Categorizer: checks curated artists, title keywords, and brand/folder tags
 * so tracks automatically sort into the right vibe folders! Tracks that don't match a
 * specific era/genre automatically surface in "Karaoke Classics" so NO song is ever orphaned.
 */
export function categorizeTrack(track: PublicTrack): string[] {
  const hay = normalizeForSearch(`${track.artist} ${track.title} ${track.brand}`);
  const matched: string[] = [];

  for (const cat of SONG_CATEGORIES) {
    if (cat.keywords.some((kw) => hay.includes(normalizeForSearch(kw)))) {
      matched.push(cat.id);
    }
  }

  // Secondary genre/mood auto-detection cues for any track not in the curated artist list
  if (matched.length === 0) {
    if (/\b(love|heart|cry|tears|forever|angel|always|ballad|slow|piano|alone|goodbye)\b/.test(hay)) {
      matched.push('ballads');
    } else if (/\b(rock|roll|punk|metal|guitar|rebel|highway|thunder|fire|indie)\b/.test(hay)) {
      matched.push('rock');
    } else if (/\b(duet|feat|ft|with|party|dance|disco|groove|night|club)\b/.test(hay)) {
      matched.push('duets');
    } else if (/\b(80s|90s|retro|synth|funk|motown|soul|oldies)\b/.test(hay)) {
      matched.push('throwbacks');
    } else if (/\b(2020|2021|2022|2023|2024|2025|2026|tiktok|viral|pop)\b/.test(hay)) {
      matched.push('modern');
    } else {
      // Every remaining song automatically joins Karaoke Classics so 100% of the songbook is categorized!
      matched.push('classics');
    }
  }

  return matched;
}

export function matchTracksForCategory(tracks: PublicTrack[], categoryId: string): PublicTrack[] {
  return tracks.filter((t) => categorizeTrack(t).includes(categoryId));
}
