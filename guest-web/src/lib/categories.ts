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

export const ROULETTE_CROWD_FALLBACKS: Record<
  Exclude<RouletteVocalFilter, 'any'>,
  Array<{ artist: string; title: string }>
> = {
  male: [
    { artist: 'Neil Diamond', title: 'Sweet Caroline' },
    { artist: 'The Killers', title: 'Mr. Brightside' },
    { artist: 'Robbie Williams', title: 'Angels' },
    { artist: 'Queen', title: 'Bohemian Rhapsody' },
    { artist: 'Oasis', title: "Don't Look Back in Anger" },
    { artist: 'Bon Jovi', title: "Livin' on a Prayer" },
    { artist: 'Tom Jones', title: 'Delilah' },
    { artist: 'Elvis Presley', title: 'Suspicious Minds' },
    { artist: 'Teddy Swims', title: 'Lose Control' },
    { artist: 'Lewis Capaldi', title: 'Someone You Loved' },
  ],
  female: [
    { artist: 'Whitney Houston', title: 'I Wanna Dance with Somebody' },
    { artist: 'Shania Twain', title: 'Man! I Feel Like a Woman!' },
    { artist: 'Adele', title: 'Rolling in the Deep' },
    { artist: 'Tina Turner', title: 'Proud Mary' },
    { artist: 'Spice Girls', title: 'Wannabe' },
    { artist: 'Chappell Roan', title: 'Pink Pony Club' },
    { artist: 'Sabrina Carpenter', title: 'Espresso' },
    { artist: 'Gloria Gaynor', title: 'I Will Survive' },
    { artist: 'Dolly Parton', title: '9 to 5' },
    { artist: 'Taylor Swift', title: 'Shake It Off' },
    { artist: 'Amy Winehouse', title: 'Valerie' },
    { artist: 'Celine Dion', title: 'My Heart Will Go On' },
  ],
  duet: [
    { artist: 'John Travolta & Olivia Newton-John', title: 'Summer Nights' },
    { artist: 'Lady Gaga & Bradley Cooper', title: 'Shallow' },
    { artist: 'Dolly Parton & Kenny Rogers', title: 'Islands in the Stream' },
    { artist: 'Elton John & Kiki Dee', title: "Don't Go Breaking My Heart" },
    { artist: 'The Pogues & Kirsty MacColl', title: 'Fairytale of New York' },
    { artist: 'Bill Medley & Jennifer Warnes', title: "(I've Had) The Time of My Life" },
    { artist: 'Sonny & Cher', title: 'I Got You Babe' },
    { artist: 'Marvin Gaye & Tammi Terrell', title: "Ain't No Mountain High Enough" },
  ],
};

const FEMALE_VOCAL_ARTISTS = [
  'spice girls', 'adele', 'whitney houston', 'celine dion', 'mariah carey', 'taylor swift',
  'dua lipa', 'chappell roan', 'sabrina carpenter', 'olivia rodrigo', 'billie eilish',
  'miley cyrus', 'ariana grande', 'lady gaga', 'katy perry', 'lizzo', 'doja cat', 'sza',
  'charli xcx', 'beyonce', 'rihanna', 'britney spears', 'madonna', 'cyndi lauper', 'cher',
  'tlc', 'shania twain', 'kylie minogue', 'dolly parton', 'patsy cline', 'gloria gaynor',
  'tina turner', 'bonnie tyler', 'kelly clarkson', 'christina aguilera', 'sinead oconnor',
  'the cranberries', 'cranberries', 'paramore', 'pink', 'amy winehouse', 'alanis morissette',
  'avril lavigne', 'alicia keys', 'aretha franklin', 'diana ross', 'blondie', 'kate bush',
  'carly rae jepsen', 'ellie goulding', 'jessie j', 'leona lewis', 'little mix',
  'girls aloud', 'sugababes', 'destinys child', 'en vogue', 'no doubt', 'gwen stefani',
  'evanescence', 'heart', 'pat benatar', 'joan jett', 'stevie nicks', 'carole king',
  'barbra streisand', 'dusty springfield', 'cilla black', 'lulu', 'paloma faith',
  'florence and the machine', 'florence + the machine', 'lana del rey', 'lorde', 'halsey',
  'meghan trainor', 'sia', 'dido', 'natasha bedingfield', 'kelly rowland', 'nelly furtado',
  'shakira', 'jennifer lopez', 'selena gomez', 'demi lovato', 'anne marie', 'rita ora',
  'becky hill', 'raye', 'kacey musgraves', 'carrie underwood', 'miranda lambert', 'abba',
  'vengaboys', 'aqua', 'steps', 's club', 'bananarama', 'pointer sisters', 'the supremes',
  'supremes', 'bangles', 'the go gos', 'the corrs', 'roxette', 'cardigans', 'sixpence',
  'sade', 'natalie imbruglia', 'meredith brooks', 'kt tunstall', 'duffy', 'gabriella cilmi',
  'anastacia', 'jamelia', 'joss stone', 'beverley knight', 'bonnie raitt', 'sheryl crow',
  'faith hill', 'leann rimes', 'martina mcbride', 'reba mcentire', 'loretta lynn',
  'tammy wynette', 'alison moyet', 'kim wilde', 'belinda carlisle', 'tiffany', 'debbie gibson',
  'lisa stansfield', 'toni braxton', 'salt n pepa', 'missy elliott', 'lauryn hill',
  'mary j blige', 'faith evans', 'brandy', 'monica', 'aaliyah', 'ashanti', 'ciara', 'fergie',
  'tate mcrae', 'gracie abrams', 'maisie peters', 'jorja smith', 'mabel', 'jess glynne',
  'ella henderson', 'birdy', 'freya ridings', 'emeli sande', 'pixie lott', 'cheryl',
  'lily allen', 'kate nash', 'marina', 'mitski', 'phoebe bridgers', 'chrissie hynde',
  'pretenders', 'siouxsie', 'bjork', 'tori amos', 'fiona apple', 'jewel', 'sarah mclachlan',
  'norah jones', 'katie melua', 'eva cassidy', 'etta james', 'nina simone', 'ella fitzgerald',
  'billie holiday', 'dinah washington', 'peggy lee', 'doris day', 'judy garland',
  'julie andrews', 'liza minnelli', 'bette midler', 'olivia newton john', 'carpenters',
  'janet jackson', 'paula abdul', 'gloria estefan', 'annie lennox', 'eurythmics',
  'tracy chapman', 'suzanne vega', 'natalie merchant', 'vanessa carlton', 'michelle branch',
  'colbie caillat', 'sara bareilles', 'ingrid michaelson', 'christina perri', 'kesha',
  'nicki minaj', 'cardi b', 'megan thee stallion', 'summer walker', 'kehlani', 'tyla',
  'pinkpantheress', 'zara larsson', 'bebe rexha', 'ava max', 'dannii minogue', 'delta goodrem',
  'tones and i', 'pussycat dolls', 'atomic kitten', 'all saints', 'eternal', 'b*witched',
  'bwitched', 'the saturdays', 'fifth harmony', 'blackpink', 'chaka khan', 'donna summer',
  'roberta flack', 'gladys knight', 'sister sledge', 'labelle', 'weather girls', 'chaka',
  'kim carnes', 'laura branigan', 'irene cara', 'sheena easton', 'kate ryan', 'cascada',
  'sophie ellis bextor', 'robyn', 'stacey q', 'taylor dayne', 'martika', 'wilson phillips',
  'female version', 'female vocal',
];

const MALE_VOCAL_ARTISTS = [
  'queen', 'neil diamond', 'bon jovi', 'journey', 'elton john', 'robbie williams',
  'oasis', 'frank sinatra', 'elvis', 'stevie wonder', 'toto', 'van morrison',
  'lynyrd skynyrd', 'john denver', 'billy joel', 'the beatles', 'beatles', 'tom jones',
  'lewis capaldi', 'sam smith', 'john legend', 'meat loaf', 'aerosmith', 'prince',
  'bruno mars', 'foreigner', 'coldplay', 'leonard cohen', 'ed sheeran', 'harry styles',
  'the weeknd', 'noah kahan', 'benson boone', 'teddy swims', 'the killers', 'arctic monkeys',
  'green day', 'blink 182', 'ac dc', 'acdc', 'foo fighters', 'nirvana', 'red hot chili',
  'kings of leon', 'blur', 'kaiser chiefs', 'pulp', 'guns n roses', 'bryan adams',
  'metallica', 'linkin park', 'my chemical romance', 'fall out boy', 'stereophonics',
  'the darkness', 'tenacious d', 'backstreet boys', 'george michael', 'wham', 'rick astley',
  'take that', 'a ha', 'erasure', 'pet shop boys', 'phil collins', 'lionel richie',
  'michael jackson', 'earth wind', 'bee gees', 'village people', 'proclaimers', 'dexys',
  'david bowie', 'bruce springsteen', 'rod stewart', 'eric clapton', 'bob marley',
  'johnny cash', 'garth brooks', 'luke combs', 'morgan wallen', 'chris stapleton',
  'post malone', 'justin timberlake', 'justin bieber', 'shawn mendes', 'charlie puth',
  'marvin gaye', 'otis redding', 'bill withers', 'ray charles', 'dean martin',
  'michael buble', 'george ezra', 'james arthur', 'calum scott', 'paolo nutini',
  'rag n bone', 'hozier', 'vance joy', 'mumford', 'imagine dragons', 'maroon 5',
  'one direction', 'westlife', 'boyzone', 'blue', 'mcfly', 'busted', 'kasabian',
  'stone roses', 'the smiths', 'the cure', 'u2', 'r e m', 'pearl jam', 'nickelback',
  'creed', 'matchbox twenty', 'counting crows', 'goo goo dolls', 'wheatus',
  'fountains of wayne', 'smash mouth', 'sum 41', 'offspring', 'weezer', 'rolling stones',
  'led zeppelin', 'pink floyd', 'dire straits', 'the police', 'sting', 'genesis', 'inxs',
  'crowded house', 'paul simon', 'cat stevens', 'don mclean', 'james taylor',
  'barry manilow', 'engelbert', 'tony christie', 'barry white', 'al green', 'luther vandross',
  'usher', 'ne yo', 'drake', 'eminem', 'outkast', 'pitbull', 'flo rida', 'akon', 'sean paul',
  'sam fender', 'liam gallagher', 'noel gallagher', 'paul mccartney', 'john lennon',
  'george harrison', 'ringo starr', 'bob dylan', 'tom petty', 'bob seger', 'steve miller',
  'boston', 'kansas', 'styx', 'def leppard', 'whitesnake', 'van halen', 'kiss', 'deep purple',
  'black sabbath', 'iron maiden', 'judas priest', 'ozzy osbourne', 'alice cooper',
  'david hasselhoff', 'kenny loggins', 'huey lewis', 'hall and oates', 'hall oates',
  'daryl hall', 'tears for fears', 'duran duran', 'spandau ballet', 'depeche mode',
  'new order', 'simple minds', 'ultravox', 'human league', 'soft cell', 'madness',
  'the specials', 'the jam', 'the clash', 'sex pistols', 'the who', 'the kinks',
  'creedence', 'eagles', 'the doors', 'jimi hendrix', 'cream', 'free', 'bad company',
  'status quo', 'thin lizzy', 'slade', 't rex', 'sweet', 'mud', 'bay city rollers',
  'elvis costello', 'billy idol', 'bryan ferry', 'roxy music', 'paul weller', 'ocean colour',
  'verve', 'travis', 'keane', 'snow patrol', 'razorlight', 'fratellis', 'wombats',
  'two door cinema', 'bastille', 'the 1975', 'catfish and the bottlemen', 'courteeners',
  'james', 'shed seven', 'supergrass', 'suede', 'manic street', 'feeder', 'muse', 'radiohead',
  'placebo', 'bush', 'silverchair', 'soundgarden', 'alice in chains', 'stone temple',
  'incubus', 'audioslave', 'system of a down', 'slipknot', 'disturbed', 'korn', 'limp bizkit',
  'papa roach', '3 doors down', 'lifehouse', 'the fray', 'script', 'one republic', 'train',
  'jason mraz', 'jack johnson', 'john mayer', 'damien rice', 'james blunt', 'olly murs',
  'craig david', 'robbie', 'gary barlow', 'ronan keating', 'shane filan', 'enrique iglesias',
  'ricky martin', 'luis fonsi', 'daddy yankee', 'bad bunny', 'the weeknd', 'frank ocean',
  'miguel', 'chris brown', 'trey songz', 'jason derulo', 'taio cruz', 'jay sean', 'tinie tempah',
  'stormzy', 'dave', 'aj tracey', 'central cee', 'male version', 'male vocal',
];

const FEMALE_FIRST_NAMES = new Set([
  'adele', 'alicia', 'alison', 'amanda', 'amy', 'anastacia', 'anna', 'anne', 'annie', 'aretha',
  'ariana', 'ashanti', 'ashley', 'ava', 'avril', 'barbra', 'bebe', 'becky', 'belinda', 'bette',
  'beverley', 'beyonce', 'billie', 'birdy', 'bjork', 'bonnie', 'brandy', 'brenda', 'britney',
  'camila', 'cardi', 'carly', 'carol', 'carole', 'carrie', 'catherine', 'celine', 'chaka',
  'chappell', 'charli', 'charlotte', 'cher', 'cheryl', 'chloe', 'chrissie', 'christina',
  'christine', 'ciara', 'cilla', 'claire', 'colbie', 'cyndi', 'dannii', 'debbie', 'deborah',
  'delta', 'demi', 'diana', 'diane', 'dido', 'dinah', 'doja', 'dolly', 'dolores', 'donna',
  'doris', 'dua', 'duffy', 'dusty', 'ella', 'ellie', 'emeli', 'emily', 'emma', 'etta', 'eva',
  'faith', 'fergie', 'fiona', 'florence', 'freya', 'gabriella', 'gladys', 'gloria', 'grace',
  'gracie', 'gwen', 'halsey', 'hannah', 'hayley', 'helen', 'ingrid', 'irene', 'jamelia',
  'janet', 'jennifer', 'jess', 'jessica', 'jessie', 'jewel', 'joan', 'jorja', 'joss', 'joyce',
  'judy', 'julie', 'kacey', 'karen', 'kate', 'katherine', 'katie', 'katy', 'kehlani', 'kelly',
  'kesha', 'kim', 'kylie', 'lana', 'laura', 'lauryn', 'leann', 'leona', 'lily', 'linda', 'lisa',
  'liza', 'lizzo', 'lorde', 'loretta', 'louise', 'lucy', 'lulu', 'mabel', 'madonna', 'maisie',
  'mariah', 'maria', 'marie', 'marina', 'martika', 'martina', 'mary', 'megan', 'meghan',
  'melissa', 'meredith', 'michelle', 'miley', 'miranda', 'missy', 'mitski', 'monica', 'natalie',
  'natasha', 'nelly', 'nicki', 'nicole', 'nina', 'norah', 'olivia', 'paloma', 'pat', 'patricia',
  'patsy', 'paula', 'peggy', 'phoebe', 'pink', 'pixie', 'rachel', 'raye', 'reba', 'rebecca',
  'rihanna', 'rita', 'roberta', 'robyn', 'ruth', 'sabrina', 'sade', 'samantha', 'sandra', 'sara',
  'sarah', 'selena', 'shakira', 'shania', 'sharon', 'sheena', 'sheryl', 'sia', 'sinead', 'siouxsie',
  'sophie', 'stacey', 'stephanie', 'stevie', 'susan', 'suzanne', 'sza', 'tammy', 'tate', 'taylor',
  'tiffany', 'tina', 'toni', 'tori', 'tracy', 'tyla', 'vanessa', 'victoria', 'whitney', 'zara',
]);

const MALE_FIRST_NAMES = new Set([
  'adam', 'akon', 'al', 'alan', 'alex', 'anthony', 'antony', 'art', 'barry', 'ben', 'benson',
  'bill', 'billy', 'bing', 'blake', 'bob', 'bobby', 'bono', 'brad', 'bradley', 'brandon', 'brian',
  'bruce', 'bruno', 'bryan', 'buddy', 'caleb', 'calum', 'cat', 'charlie', 'chester', 'chris',
  'chuck', 'cliff', 'craig', 'damien', 'damon', 'dan', 'daniel', 'danny', 'daryl', 'dave', 'david',
  'dean', 'don', 'dougie', 'drake', 'duncan', 'ed', 'eddie', 'elton', 'elvis', 'eminem', 'engelbert',
  'enrique', 'eric', 'frank', 'freddie', 'garth', 'gary', 'george', 'gerard', 'harry', 'howard',
  'hozier', 'huey', 'ian', 'jack', 'jake', 'james', 'jarvis', 'jason', 'jay', 'jeff', 'jerry',
  'jim', 'jimmy', 'joe', 'joey', 'john', 'johnny', 'jon', 'josh', 'justin', 'kanye', 'keith',
  'kendrick', 'kenny', 'kevin', 'kurt', 'lars', 'lee', 'lenny', 'leonard', 'lewis', 'liam',
  'lionel', 'louis', 'luis', 'luke', 'luther', 'mark', 'marvin', 'matt', 'michael', 'mick', 'miguel',
  'mike', 'mikey', 'morgan', 'morrissey', 'nat', 'neil', 'niall', 'nick', 'noah', 'noel', 'olly',
  'otis', 'ozzy', 'paolo', 'patrick', 'paul', 'perry', 'pete', 'peter', 'pharrell', 'phil',
  'pitbull', 'post', 'prince', 'ray', 'rick', 'ricky', 'ringo', 'robbie', 'robert', 'rod', 'roger',
  'ronan', 'roy', 'ryan', 'sam', 'sean', 'shane', 'shawn', 'simon', 'slash', 'snoop', 'stephen',
  'steve', 'stevie', 'sting', 'stormzy', 'taio', 'teddy', 'thom', 'tim', 'tom', 'tony', 'trey',
  'usher', 'van', 'vance', 'waylon', 'willie', 'zayn',
]);

const DUET_MARKERS = [
  'duet', ' & ', ' feat ', ' feat. ', ' ft ', ' ft. ', ' with ',
  'summer nights', 'youre the one that i want', 'shallow', 'islands in the stream',
  'dont go breaking my heart', 'time of my life', 'fairytale of new york',
  'a whole new world', 'aint no mountain', 'i got you babe', 'picture',
  'love shack', 'dead ringer for love', 'especially for you', 'up where we belong',
  'endless love', 'senorita', 'die with a smile', 'under pressure', 'stop draggin',
];

function hasWordPhrase(normalizedHaystack: string, phrase: string): boolean {
  const norm = normalizeForSearch(phrase);
  if (!norm) return false;
  return ` ${normalizedHaystack} `.includes(` ${norm} `);
}

export function inferTrackVocalStyle(track: PublicTrack): 'male' | 'female' | 'duet' | 'unknown' {
  const artistNorm = normalizeForSearch(track.artist);
  const titleNorm = normalizeForSearch(track.title);
  const fullNorm = normalizeForSearch(`${track.artist} ${track.title} ${track.brand}`);
  const raw = `${track.artist} ${track.title}`.toLowerCase();

  // Tier 1: Explicit karaoke gender/duet tags & Duet markers
  if (/\b(female version|female vocal|female key)\b/i.test(raw) || /\(female\)|\[female\]/i.test(raw)) {
    return 'female';
  }
  if (/\b(male version|male vocal|male key)\b/i.test(raw) || /\(male\)|\[male\]/i.test(raw)) {
    return 'male';
  }
  if (DUET_MARKERS.some((kw) => raw.includes(kw) || hasWordPhrase(fullNorm, kw))) {
    if (
      !/\b(guns n|mumford|simon & garfunkel|earth wind|hall & oates|florence and the machine|florence \+ the machine|belle and sebastian|kool & the gang|kc & the sunshine|derek & the dominos|tears for fears|echo & the bunnymen|brooks & dunn|florida georgia|catfish and the bottlemen|hootie & the blowfish|huey lewis & the news|tom petty & the heartbreakers|bob marley & the wailers|bruce springsteen & the e street|nick cave & the bad seeds)\b/i.test(
        raw
      )
    ) {
      return 'duet';
    }
  }

  // Tier 2: Curated 350+ UK/US karaoke artist database (strict word-boundary matching!)
  if (FEMALE_VOCAL_ARTISTS.some((kw) => hasWordPhrase(artistNorm, kw) || hasWordPhrase(titleNorm, kw))) {
    return 'female';
  }
  if (MALE_VOCAL_ARTISTS.some((kw) => hasWordPhrase(artistNorm, kw) || hasWordPhrase(titleNorm, kw))) {
    return 'male';
  }

  // Tier 3: Smart solo-artist first-name heuristic for 30,000-track libraries
  if (artistNorm && !artistNorm.startsWith('the ') && !/\b(band|orchestra|choir|brothers|sisters|boys|girls|club|crew|project|machine|collective)\b/.test(artistNorm)) {
    const firstWord = artistNorm.split(' ')[0];
    if (firstWord && firstWord.length >= 2) {
      if (FEMALE_FIRST_NAMES.has(firstWord)) return 'female';
      if (MALE_FIRST_NAMES.has(firstWord)) return 'male';
    }
  }

  return 'unknown';
}

export function filterTracksByVocal(
  tracks: PublicTrack[],
  vocal: RouletteVocalFilter
): { tracks: PublicTrack[]; isExact: boolean } {
  if (vocal === 'any') return { tracks, isExact: true };
  const exact = tracks.filter((t) => inferTrackVocalStyle(t) === vocal);
  return { tracks: exact, isExact: exact.length > 0 };
}
