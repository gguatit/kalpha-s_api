import { jsonResponse } from '../helpers';

function randomInt(max: number): number {
    const limit = Math.floor(0x1_0000_0000 / max) * max;
    const buf = new Uint32Array(1);
    let value: number;
    do {
        crypto.getRandomValues(buf);
        value = buf[0];
    } while (value >= limit);
    return value % max;
}

function parseBool(raw: string | null, fallback: boolean): boolean {
    if (raw === null) return fallback;
    return !['0', 'false', 'no', 'off'].includes(raw.toLowerCase());
}

// ── Password / passphrase ────────────────────

const CHARSETS = {
    lower: 'abcdefghijklmnopqrstuvwxyz',
    upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    digits: '0123456789',
    symbols: '!@#$%^&*()-_=+[]{};:,.?/',
};

const PASSPHRASE_WORDS = [
    'able', 'acid', 'aged', 'also', 'area', 'army', 'away', 'baby', 'back', 'ball', 'band', 'bank', 'base', 'bath', 'bear', 'beat',
    'been', 'beer', 'bell', 'belt', 'bend', 'best', 'bike', 'bill', 'bird', 'blue', 'boat', 'body', 'bone', 'book', 'born', 'both',
    'bowl', 'bulk', 'burn', 'bush', 'busy', 'cafe', 'cage', 'cake', 'call', 'calm', 'came', 'camp', 'card', 'care', 'cart', 'case',
    'cash', 'cast', 'cave', 'cell', 'chat', 'chef', 'chip', 'chop', 'city', 'clad', 'clay', 'clip', 'club', 'clue', 'coal', 'coat',
    'code', 'coin', 'cold', 'come', 'cook', 'cool', 'cope', 'copy', 'core', 'corn', 'cost', 'cove', 'crew', 'crop', 'crow', 'cube',
    'curb', 'cure', 'curl', 'dale', 'dame', 'damp', 'dare', 'dark', 'dart', 'data', 'date', 'dawn', 'days', 'dead', 'deal', 'dear',
    'debt', 'deck', 'deed', 'deep', 'deer', 'deli', 'demo', 'dent', 'deny', 'desk', 'dial', 'dice', 'diet', 'dime', 'dine', 'dirt',
    'dish', 'disk', 'dive', 'dock', 'does', 'doll', 'dome', 'done', 'door', 'dose', 'down', 'doze', 'drab', 'drag', 'draw', 'drew',
    'drip', 'drop', 'drum', 'dual', 'duck', 'duel', 'duet', 'dull', 'dump', 'dune', 'dusk', 'dust', 'duty', 'each', 'earn', 'ease',
    'east', 'easy', 'echo', 'edge', 'edit', 'else', 'emit', 'epic', 'even', 'ever', 'evil', 'exam', 'exit', 'face', 'fact', 'fade',
    'fail', 'fair', 'fall', 'fame', 'farm', 'fast', 'fate', 'fear', 'feed', 'feel', 'feet', 'fell', 'felt', 'file', 'fill', 'film',
    'find', 'fine', 'fire', 'firm', 'fish', 'five', 'flag', 'flat', 'flaw', 'flow', 'foam', 'fold', 'folk', 'fond', 'font', 'food',
    'foot', 'ford', 'fore', 'fork', 'form', 'fort', 'four', 'free', 'from', 'fuel', 'full', 'fume', 'fund', 'gain', 'game', 'gang',
    'gate', 'gave', 'gaze', 'gear', 'gift', 'girl', 'give', 'glad', 'glee', 'glow', 'glue', 'goal', 'goat', 'gold', 'golf', 'gone',
    'good', 'gown', 'grab', 'gray', 'grew', 'grey', 'grid', 'grin', 'grip', 'grow', 'gulf', 'gust', 'hack', 'hail', 'hair', 'half',
    'hall', 'halt', 'hand', 'hang', 'hard', 'hare', 'harm', 'harp', 'hash', 'hate', 'haul', 'have', 'hawk', 'haze', 'head', 'heal',
    'heap', 'heat', 'heel', 'held', 'helm', 'help', 'herb', 'herd', 'here', 'hero', 'hide', 'high', 'hill', 'hint', 'hire', 'hive',
    'hold', 'hole', 'home', 'hood', 'hook', 'hope', 'horn', 'host', 'hour', 'huge', 'hull', 'hunt', 'hurt', 'hymn', 'icon', 'idea',
    'idle', 'inch', 'info', 'into', 'iron', 'isle', 'item', 'jade', 'jail', 'jazz', 'join', 'joke', 'jolt', 'jump', 'june', 'junk',
    'jury', 'just', 'keen', 'keep', 'kept', 'kick', 'kind', 'king', 'kiss', 'kite', 'knee', 'knew', 'knit', 'knob', 'knot', 'know',
    'lace', 'lack', 'lady', 'laid', 'lake', 'lamb', 'lamp', 'land', 'lane', 'lark', 'last', 'late', 'lawn', 'lazy', 'lead', 'leaf',
    'lean', 'leap', 'left', 'lend', 'lens', 'lent', 'less', 'liar', 'lick', 'life', 'lift', 'like', 'limb', 'lime', 'line', 'link',
    'lion', 'list', 'live', 'load', 'loaf', 'loan', 'lobe', 'lock', 'loft', 'logo', 'long', 'look', 'loom', 'loop', 'lord', 'lore',
    'lose', 'loss', 'lost', 'loud', 'love', 'luck', 'luge', 'lump', 'lure', 'lurk', 'lush', 'made', 'mail', 'main', 'make', 'male',
    'mall', 'malt', 'mane', 'many', 'mare', 'mark', 'mars', 'mash', 'mask', 'mass', 'mast', 'mate', 'math', 'maze', 'meal', 'mean',
    'meat', 'meek', 'meet', 'melt', 'memo', 'mend', 'menu', 'mere', 'mesh', 'mess', 'mice', 'mild', 'mile', 'milk', 'mill', 'mime',
    'mind', 'mine', 'mint', 'mire', 'miss', 'mist', 'mite', 'mitt', 'moan', 'moat', 'mock', 'mode', 'mold', 'mole', 'molt', 'monk',
    'mood', 'moon', 'moor', 'mope', 'more', 'morn', 'moss', 'most', 'mote', 'moth', 'move', 'mown', 'much', 'muck', 'muff', 'mule',
    'mull', 'muse', 'mush', 'must', 'mute', 'myth', 'nail', 'name', 'nape', 'navy', 'near', 'neat', 'neck', 'need', 'neon', 'nest',
    'news', 'newt', 'next', 'nice', 'nick', 'nine', 'node', 'none', 'noon', 'norm', 'nose', 'note', 'noun', 'oath', 'obey', 'odds',
    'odor', 'oily', 'oink', 'okay', 'omen', 'omit', 'once', 'only', 'onto', 'onus', 'ooze', 'opal', 'open', 'oral', 'orca', 'oven',
    'over', 'pace', 'pack', 'pact', 'page', 'paid', 'pail', 'pain', 'pair', 'pale', 'palm', 'pane', 'pang', 'pant', 'papa', 'pare',
    'park', 'part', 'pass', 'past', 'path', 'pave', 'pawn', 'peak', 'peal', 'pear', 'peat', 'peck', 'peek', 'peel', 'peer', 'pelt',
    'pend', 'perk', 'perm', 'pert', 'pest', 'pets', 'pick', 'pier', 'pike', 'pile', 'pill', 'pine', 'ping', 'pink', 'pint', 'pipe',
    'pita', 'pith', 'pity', 'plan', 'play', 'plea', 'plod', 'plop', 'plot', 'plow', 'ploy', 'plug', 'plum', 'plus', 'pock', 'poem',
    'poet', 'poke', 'pole', 'poll', 'polo', 'pond', 'pony', 'pool', 'poof', 'poor', 'pope', 'pore', 'pork', 'port', 'pose', 'posh',
    'post', 'pour', 'pout', 'pram', 'pray', 'prep', 'prey', 'prig', 'prim', 'prod', 'prom', 'prop', 'prow', 'puff', 'pull', 'pulp',
    'puma', 'pump', 'punk', 'punt', 'puny', 'pupa', 'pure', 'purl', 'purr', 'push', 'putt', 'quay', 'quid', 'quip', 'quit', 'quiz',
    'race', 'rack', 'raft', 'rage', 'raid', 'rail', 'rain', 'rake', 'ramp', 'rang', 'rank', 'rant', 'raze', 'rapt', 'rare', 'rash',
    'rasp', 'rate', 'rave', 'read', 'real', 'ream', 'reap', 'rear', 'redo', 'reef', 'reek', 'reel', 'rein', 'rely', 'rend', 'rent',
    'rest', 'rice', 'rich', 'rick', 'ride', 'rife', 'rift', 'rile', 'rill', 'rime', 'rind', 'ring', 'rink', 'riot', 'ripe', 'rise',
    'risk', 'rite', 'road', 'roam', 'roan', 'roar', 'robe', 'rock', 'rode', 'roil', 'role', 'roll', 'romp', 'roof', 'rook', 'room',
    'root', 'rope', 'ropy', 'rose', 'rosy', 'rout', 'rove', 'rude', 'ruin', 'rule', 'rump', 'rune', 'rung', 'runt', 'ruse', 'rush',
    'rust', 'safe', 'saga', 'sage', 'said', 'sail', 'sake', 'sale', 'salt', 'same', 'sand', 'sane', 'sang', 'sank', 'sash', 'save',
    'seal', 'seam', 'seed', 'seek', 'seem', 'seen', 'self', 'sell', 'send', 'sent', 'shed', 'shin', 'ship', 'shoe', 'shop', 'shot',
    'show', 'shun', 'shut', 'sick', 'side', 'sift', 'sigh', 'sign', 'silk', 'silo', 'silt', 'sine', 'sing', 'sink', 'sire', 'site',
    'size', 'skew', 'skid', 'skim', 'skin', 'skip', 'skit', 'slab', 'slag', 'slam', 'slap', 'slat', 'slaw', 'slay', 'sled', 'slew',
    'slid', 'slim', 'slit', 'slob', 'sloe', 'slog', 'slop', 'slot', 'slow', 'slug', 'slum', 'slur', 'smog', 'smug', 'snag', 'snap',
    'snip', 'snit', 'snob', 'snot', 'snow', 'snub', 'snug', 'soak', 'soap', 'soar', 'sock', 'soda', 'sofa', 'soft', 'soil', 'sold',
    'sole', 'solo', 'some', 'song', 'soon', 'soot', 'sore', 'sort', 'soul', 'soup', 'sour', 'sown', 'span', 'spar', 'spat', 'sped',
    'spin', 'spit', 'spot', 'spry', 'spud', 'spur', 'stab', 'stag', 'star', 'stay', 'stem', 'step', 'stew', 'stir', 'stop', 'stow',
    'stub', 'stud', 'stun', 'such', 'suit', 'sulk', 'sumo', 'sung', 'sunk', 'sure', 'surf', 'swab', 'swag', 'swam', 'swan', 'swap',
    'swat', 'sway', 'swim', 'swob', 'swum', 'sync', 'tabs', 'tack', 'tact', 'tail', 'take', 'talc', 'tale', 'talk', 'tall', 'tame',
    'tang', 'tank', 'tape', 'taps', 'tare', 'tarn', 'taro', 'tart', 'task', 'taxi', 'teak', 'teal', 'team', 'tear', 'teem', 'teen',
    'tell', 'temp', 'tend', 'tens', 'tent', 'term', 'tern', 'test', 'text', 'than', 'that', 'thaw', 'thee', 'them', 'then', 'they',
    'thin', 'this', 'thou', 'thud', 'thug', 'thus', 'tick', 'tide', 'tier', 'tile', 'till', 'tilt', 'time', 'tine', 'ting', 'tint',
    'tiny', 'tire', 'toad', 'toga', 'toil', 'told', 'toll', 'tomb', 'tome', 'tone', 'tong', 'tons', 'tool', 'toot', 'tore', 'torn',
    'torso', 'tort', 'toss', 'tote', 'tour', 'tout', 'town', 'tram', 'trap', 'tray', 'tree', 'trek', 'trim', 'trio', 'trip', 'trod',
    'trot', 'true', 'tuba', 'tube', 'tuck', 'tuft', 'tuna', 'tune', 'turf', 'turn', 'tusk', 'twig', 'twin', 'twit', 'type', 'typo',
    'ugly', 'ulna', 'undo', 'unit', 'unto', 'upon', 'urea', 'urge', 'used', 'user', 'vail', 'vain', 'vale', 'vane', 'vary', 'vase',
    'vast', 'veal', 'veer', 'veil', 'vein', 'vend', 'vent', 'verb', 'very', 'vest', 'veto', 'vial', 'vibe', 'vice', 'view', 'vile',
    'vine', 'viol', 'visa', 'vise', 'viva', 'void', 'vole', 'volt', 'vote', 'vows', 'wade', 'wage', 'waif', 'wail', 'wait', 'wake',
    'wale', 'walk', 'wall', 'wand', 'wane', 'want', 'ward', 'ware', 'warm', 'warn', 'warp', 'wart', 'wary', 'wash', 'wasp', 'wave',
    'wavy', 'waxy', 'weak', 'weal', 'wean', 'wear', 'weed', 'week', 'weep', 'weft', 'weir', 'weld', 'well', 'welt', 'wend', 'went',
    'wept', 'were', 'west', 'wham', 'what', 'whee', 'when', 'whet', 'whey', 'whim', 'whip', 'whir', 'whit', 'whiz', 'whom', 'wick',
    'wide', 'wife', 'wild', 'wile', 'will', 'wilt', 'wily', 'wimp', 'wind', 'wine', 'wing', 'wink', 'wipe', 'wire', 'wiry', 'wise',
    'wish', 'wisp', 'with', 'wits', 'woke', 'wolf', 'womb', 'wont', 'wood', 'woof', 'wool', 'word', 'wore', 'work', 'worm', 'worn',
    'wort', 'wove', 'wrap', 'wren', 'writ', 'yack', 'yank', 'yard', 'yarn', 'yawn', 'yeah', 'year', 'yeas', 'yell', 'yelp', 'yeti',
    'yoga', 'yoke', 'yolk', 'your', 'yowl', 'yule', 'zeal', 'zebu', 'zero', 'zest', 'zinc', 'zing', 'zone', 'zoom',
];

function buildPasswordFromCharset(length: number, classes: string[]): { password: string; poolSize: number } {
    const pool = classes.join('');
    const chars: string[] = [];
    for (const cls of classes) {
        chars.push(cls[randomInt(cls.length)]);
    }
    while (chars.length < length) {
        chars.push(pool[randomInt(pool.length)]);
    }
    for (let i = chars.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return { password: chars.slice(0, length).join(''), poolSize: pool.length };
}

/** GET /password — 안전한 랜덤 비밀번호 / 패스프레이즈 */
export function handlePassword(request: Request): Response {
    const params = new URL(request.url).searchParams;
    const type = (params.get('type') || 'random').toLowerCase();
    if (type === 'passphrase') {
        let words = 6;
        const wordsRaw = params.get('words');
        if (wordsRaw !== null) {
            if (!/^\d+$/.test(wordsRaw)) return jsonResponse({ error: 'words must be an integer (3-12)' }, 400);
            words = parseInt(wordsRaw, 10);
            if (words < 3 || words > 12) return jsonResponse({ error: 'words must be between 3 and 12' }, 400);
        }
        const separator = params.get('sep') ?? '-';
        if (separator.length > 3) return jsonResponse({ error: 'sep too long (max 3 characters)' }, 400);
        const picked: string[] = [];
        for (let i = 0; i < words; i++) picked.push(PASSPHRASE_WORDS[randomInt(PASSPHRASE_WORDS.length)]);
        const passphrase = picked.join(separator);
        return jsonResponse({
            type: 'passphrase',
            passphrase,
            words,
            separator,
            wordlistSize: PASSPHRASE_WORDS.length,
            entropyBits: Math.round(words * Math.log2(PASSPHRASE_WORDS.length) * 10) / 10,
        });
    }
    if (type !== 'random') {
        return jsonResponse({ error: "invalid type (expected 'random' or 'passphrase')" }, 400);
    }

    let length = 16;
    const lenRaw = params.get('length');
    if (lenRaw !== null) {
        if (!/^\d+$/.test(lenRaw)) return jsonResponse({ error: 'length must be an integer (8-128)' }, 400);
        length = parseInt(lenRaw, 10);
        if (length < 8 || length > 128) return jsonResponse({ error: 'length must be between 8 and 128' }, 400);
    }
    const classes: string[] = [];
    if (parseBool(params.get('lower'), true)) classes.push(CHARSETS.lower);
    if (parseBool(params.get('upper'), true)) classes.push(CHARSETS.upper);
    if (parseBool(params.get('digits'), true)) classes.push(CHARSETS.digits);
    if (parseBool(params.get('symbols'), true)) classes.push(CHARSETS.symbols);
    if (classes.length === 0) return jsonResponse({ error: 'at least one character class must be enabled' }, 400);

    const { password, poolSize } = buildPasswordFromCharset(length, classes);
    return jsonResponse({
        type: 'random',
        password,
        length,
        charsetSize: poolSize,
        entropyBits: Math.round(length * Math.log2(poolSize) * 10) / 10,
    });
}

// ── ULID / NanoID ────────────────────────────

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function generateUlid(): string {
    let ts = Date.now();
    const timeChars = new Array<string>(10);
    for (let i = 9; i >= 0; i--) {
        timeChars[i] = CROCKFORD[ts % 32];
        ts = Math.floor(ts / 32);
    }
    let rand = '';
    for (let i = 0; i < 16; i++) rand += CROCKFORD[randomInt(32)];
    return timeChars.join('') + rand;
}

function parseCount(raw: string | null, max: number): number | null {
    if (raw === null) return 1;
    if (!/^\d+$/.test(raw)) return null;
    const n = parseInt(raw, 10);
    return n >= 1 && n <= max ? n : null;
}

/** GET /ulid — 시간정렬 ULID 생성 (count=1..100) */
export function handleUlid(request: Request): Response {
    const params = new URL(request.url).searchParams;
    const count = parseCount(params.get('count'), 100);
    if (count === null) return jsonResponse({ error: 'count must be an integer between 1 and 100' }, 400);
    const ulids = Array.from({ length: count }, () => generateUlid());
    return jsonResponse({ ulids });
}

const NANOID_DEFAULT_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';

/** GET /nanoid — 짧은 랜덤 ID 생성 (size=1..64, count=1..100) */
export function handleNanoid(request: Request): Response {
    const params = new URL(request.url).searchParams;
    let size = 21;
    const sizeRaw = params.get('size');
    if (sizeRaw !== null) {
        if (!/^\d+$/.test(sizeRaw)) return jsonResponse({ error: 'size must be an integer (1-64)' }, 400);
        size = parseInt(sizeRaw, 10);
        if (size < 1 || size > 64) return jsonResponse({ error: 'size must be between 1 and 64' }, 400);
    }
    const count = parseCount(params.get('count'), 100);
    if (count === null) return jsonResponse({ error: 'count must be an integer between 1 and 100' }, 400);
    const alphabet = params.get('alphabet') ?? NANOID_DEFAULT_ALPHABET;
    if (alphabet.length < 2 || alphabet.length > 64 || new Set(alphabet).size !== alphabet.length) {
        return jsonResponse({ error: 'alphabet must be 2-64 unique characters' }, 400);
    }
    const ids: string[] = [];
    for (let c = 0; c < count; c++) {
        let id = '';
        for (let i = 0; i < size; i++) id += alphabet[randomInt(alphabet.length)];
        ids.push(id);
    }
    return jsonResponse({ ids, size, alphabetSize: alphabet.length });
}
