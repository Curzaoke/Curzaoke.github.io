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

export type RouletteVocalFilter = 'any' | 'male' | 'female' | 'duet';

const FEMALE_VOCAL_ARTISTS = [
  'spice girls', 'adele', 'whitney houston', 'celine dion', 'mariah carey', 'taylor swift',
  'dua lipa', 'chappell roan', 'sabrina carpenter', 'olivia rodrigo', 'billie eilish',
  'miley cyrus', 'ariana grande', 'lady gaga', 'katy perry', 'lizzo', 'doja cat', 'sza',
  'charli xcx', 'beyonce', 'rihanna', 'britney spears', 'madonna', 'cyndi lauper', 'cher',
  'tlc', 'shania twain', 'kylie minogue', 'dolly parton', 'patsy cline', 'gloria gaynor',
  'tina turner', 'bonnie tyler', 'kelly clarkson', 'christina aguilera', 'sinead',
  'cranberries', 'paramore', 'pink', 'p!nk', 'amy winehouse', 'alanis morissette',
  'avril lavigne', 'alicia keys', 'aretha franklin', 'diana ross', 'blondie', 'kate bush',
  'carly rae jepsen', 'ellie goulding', 'jessie j', 'leona lewis', 'little mix',
  'girls aloud', 'sugababes', 'destinys child', 'en vogue', 'no doubt', 'gwen stefani',
  'evanescence', 'heart', 'pat benatar', 'joan jett', 'stevie nicks', 'carole king',
  'barbra streisand', 'dusty springfield', 'cilla black', 'lulu', 'paloma faith',
  'florence', 'lana del rey', 'lorde', 'halsey', 'meghan trainor', 'sia', 'dido',
  'natasha bedingfield', 'kelly rowland', 'nelly furtado', 'shakira', 'jennifer lopez',
  'selena gomez', 'demi lovato', 'anne-marie', 'rita ora', 'becky hill', 'raye',
  'kacey musgraves', 'carrie underwood', 'miranda lambert', 'rebecca black', 'abba',
  'vengaboys', 'aqua', 'steps', 's club', 'bananarama', 'pointersisters', 'pointer sisters',
  'supremes', 'bangles', 'go-gos', 'corrs', 'roxette', 'cardigans', 'sixpence',
  'female version', '(female)', '[female]',
];

const MALE_VOCAL_ARTISTS = [
  'queen', 'neil diamond', 'bon jovi', 'journey', 'elton john', 'robbie williams',
  'oasis', 'frank sinatra', 'elvis', 'stevie wonder', 'toto', 'van morrison',
  'lynyrd skynyrd', 'john denver', 'billy joel', 'beatles', 'tom jones', 'lewis capaldi',
  'sam smith', 'john legend', 'meat loaf', 'aerosmith', 'prince', 'bruno mars',
  'foreigner', 'coldplay', 'leonard cohen', 'ed sheeran', 'harry styles', 'the weeknd',
  'noah kahan', 'benson boone', 'teddy swims', 'the killers', 'arctic monkeys', 'green day',
  'blink 182', 'blink-182', 'ac/dc', 'acdc', 'foo fighters', 'nirvana', 'red hot chili',
  'kings of leon', 'blur', 'kaiser chiefs', 'pulp', 'guns n roses', 'bryan adams',
  'metallica', 'linkin park', 'my chemical romance', 'fall out boy', 'stereophonics',
  'the darkness', 'tenacious d', 'backstreet boys', 'george michael', 'wham', 'rick astley',
  'take that', 'a-ha', 'erasure', 'pet shop boys', 'phil collins', 'lionel richie',
  'michael jackson', 'earth wind', 'bee gees', 'village people', 'proclaimers', 'dexys',
  'david bowie', 'bruce springsteen', 'rod stewart', 'eric clapton', 'bob marley',
  'johnny cash', 'garth brooks', 'luke combs', 'morgan wallen', 'chris stapleton',
  'post malone', 'justin timberlake', 'justin bieber', 'shawn mendes', 'charlie puth',
  'marvin gaye', 'otis redding', 'bill withers', 'ray charles', 'dean martin',
  'michael buble', 'george ezra', 'james arthur', 'calum scott', 'paolo nutini',
  'rag n bone', 'hozier', 'vance joy', 'mumford', 'imagine dragons', 'maroon 5',
  'one direction', 'westlife', 'boyzone', 'blue', 'mcfly', 'busted', 'kasabian',
  'stone roses', 'smiths', 'the cure', 'u2', 'r.e.m.', 'pearl jam', 'nickelback',
  'creed', 'matchbox twenty', 'counting crows', 'goo goo dolls', 'wheatus', 'fountains of wayne',
  'smash mouth', 'sum 41', 'offspring', 'weezer', 'rolling stones', 'led zeppelin',
  'pink floyd', 'dire straits', 'police', 'sting', 'genesis', 'inxs', 'crowded house',
  'paul simon', 'cat stevens', 'don mclean', 'james taylor', 'barry manilow', 'engelbert',
  'tony christie', 'barry white', 'al green', 'luther vandross', 'usher', 'ne-yo',
  'drake', 'eminem', 'outkast', 'pitbull', 'flo rida', 'akon', 'sean paul',
  'male version', '(male)', '[male]',
];

const DUET_MARKERS = [
  'duet', ' & ', ' feat ', ' feat. ', ' ft ', ' ft. ', ' with ',
  'summer nights', 'youre the one that i want', 'shallow', 'islands in the stream',
  'dont go breaking my heart', 'time of my life', 'fairytale of new york',
  'a whole new world', 'aint no mountain', 'i got you babe', 'picture',
  'love shack', 'dead ringer for love', 'especially for you', 'up where we belong',
  'endless love', 'senorita', 'die with a smile', 'under pressure', 'stop draggin',
];

export function inferTrackVocalStyle(track: PublicTrack): 'male' | 'female' | 'duet' | 'unknown' {
  const hay = normalizeForSearch(`${track.artist} ${track.title} ${track.brand}`);
  const raw = `${track.artist} ${track.title}`.toLowerCase();

  if (DUET_MARKERS.some((kw) => raw.includes(kw) || hay.includes(normalizeForSearch(kw)))) {
    // Avoid classifying band names like "Guns N Roses" or "Mumford & Sons" as duets unless duet song
    if (!/\b(guns n|mumford|simon & garfunkel|earth wind|hall & oates|florence and the machine|belle and sebastian|kool & the gang|kc & the sunshine|derek & the dominos)\b/i.test(raw)) {
      return 'duet';
    }
  }
  if (FEMALE_VOCAL_ARTISTS.some((kw) => hay.includes(normalizeForSearch(kw)))) {
    return 'female';
  }
  if (MALE_VOCAL_ARTISTS.some((kw) => hay.includes(normalizeForSearch(kw)))) {
    return 'male';
  }
  return 'unknown';
}

export function filterTracksByVocal(
  tracks: PublicTrack[],
  vocal: RouletteVocalFilter
): PublicTrack[] {
  if (vocal === 'any') return tracks;
  const exact = tracks.filter((t) => inferTrackVocalStyle(t) === vocal);
  if (exact.length > 0) return exact;
  // Soft fallback: exclude the opposite gender so Brian still never lands on Spice Girls!
  if (vocal === 'male') {
    const nonFemale = tracks.filter((t) => inferTrackVocalStyle(t) !== 'female');
    return nonFemale.length > 0 ? nonFemale : tracks;
  }
  if (vocal === 'female') {
    const nonMale = tracks.filter((t) => inferTrackVocalStyle(t) !== 'male');
    return nonMale.length > 0 ? nonMale : tracks;
  }
  return tracks;
}
