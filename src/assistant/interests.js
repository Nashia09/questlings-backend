// Everyday words parents use for each class topic ("lego" → Robotics, "drums" → Music).
// The built-in rules use these to turn a sentence into interests without any AI.
// Words that are also commands are left out on purpose: "space(s)", "book (it)", "read (my cart)".
export const INTERESTS = {
  Robotics: ['robot', 'robotics', 'lego', 'build', 'building', 'builder', 'engineer', 'engineering', 'machine', 'gadget', 'electronics', 'tinker', 'tinkering'],
  Coding: ['code', 'coding', 'coder', 'program', 'programming', 'computer', 'game', 'gaming', 'video game', 'minecraft', 'roblox', 'tech', 'technology', 'app'],
  Science: ['science', 'scientist', 'experiment', 'chemistry', 'slime', 'lab', 'nature', 'outer space', 'planet', 'volcano', 'bug', 'dinosaur'],
  Art: ['art', 'arts', 'paint', 'painting', 'draw', 'drawing', 'colour', 'color', 'artist', 'creative', 'craft', 'crafts'],
  Pottery: ['clay', 'pottery', 'sculpt', 'sculpture', 'modelling', 'messy', 'creature', 'playdough', 'play doh'],
  Music: ['music', 'musical', 'drum', 'drums', 'drummer', 'instrument', 'rhythm', 'band', 'noise', 'noisy', 'beat', 'percussion', 'sing', 'singing'],
  Dance: ['dance', 'dancing', 'dancer', 'move', 'moving', 'groove', 'ballet', 'hip hop', 'tiktok'],
  Football: ['football', 'soccer', 'sport', 'sports', 'sporty', 'ball', 'running', 'active', 'energy', 'energetic', 'team', 'outdoors'],
  Chess: ['chess', 'strategy', 'board game', 'puzzle', 'thinking', 'checkmate'],
  Maths: ['maths', 'math', 'number', 'numbers', 'counting', 'sums', 'detective', 'logic', 'puzzle'],
  'Creative Writing': ['story', 'stories', 'writing', 'write', 'books', 'reading', 'author', 'imagination', 'imaginative'],
  'Public Speaking': ['speaking', 'speak', 'talk', 'talking', 'confidence', 'confident', 'shy', 'quiet', 'drama', 'acting', 'perform', 'performing', 'presenting'],
};

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// One regular expression per word, allowing a plural ("robot" matches "robots").
const WORD_PATTERNS = [];
for (const [topic, words] of Object.entries(INTERESTS)) {
  for (const word of words) {
    WORD_PATTERNS.push({ topic, word, regex: new RegExp(`\\b${escapeRegex(word)}(s|es)?\\b`, 'gi') });
  }
}

// Every interest word in the text, in the order they appear: [{ word, topics, start, end }].
// A word can point to two topics ("puzzle" → Chess and Maths). Overlapping matches keep the
// longer one, so "video games" counts once.
export function findInterests(text) {
  const hits = new Map(); // "start:end" → hit
  for (const { topic, word, regex } of WORD_PATTERNS) {
    for (const match of text.matchAll(regex)) {
      const key = `${match.index}:${match.index + match[0].length}`;
      const hit = hits.get(key) || { word, topics: [], start: match.index, end: match.index + match[0].length };
      if (!hit.topics.includes(topic)) hit.topics.push(topic);
      hits.set(key, hit);
    }
  }

  const sorted = [...hits.values()].sort((a, b) => a.start - b.start || b.end - a.end);
  const kept = [];
  for (const hit of sorted) {
    const last = kept.at(-1);
    if (last && hit.start < last.end) continue; // overlaps a longer match already kept
    kept.push(hit);
  }
  return kept;
}
