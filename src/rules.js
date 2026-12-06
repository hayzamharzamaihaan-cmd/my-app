export const rarities = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic', 'Secret', 'Exclusive'];

export const badges = [
  { id: 'owner', name: 'Owner', description: 'Exclusive to the verified Lootlet owner.', icon: 'Crown', color: '#FFD700', exclusive: true },
  { id: 'co-owner', name: 'Co-Owner', description: 'For officially appointed co-owners.', icon: 'Crown', color: '#C0C0C0' },
  { id: 'artist', name: 'Artist', description: 'For official Lootlet artwork creators.', icon: 'Palette', color: '#FF6B6B' },
  { id: 'supporter', name: 'Supporter', description: 'For recognised Lootlet supporters.', icon: 'Heart', color: '#FF4757' },
  { id: 'verified', name: 'Verified', description: 'For officially verified accounts.', icon: 'BadgeCheck', color: '#3B82F6' },
  { id: 'moderator', name: 'Moderator', description: 'For trusted community moderators.', icon: 'Shield', color: '#2ED573' },
  { id: 'og', name: 'OG', description: 'For recognised early Lootlet members.', icon: 'Gem', color: '#7C3AED' },
  { id: 'champion', name: 'Champion', description: 'For outstanding community achievements.', icon: 'Trophy', color: '#F59E0B' },
  { id: 'vip', name: 'VIP', description: 'For specially recognised members.', icon: 'Sparkles', color: '#EC4899' },
  { id: 'beta-tester', name: 'Beta Tester', description: 'For players who helped test Lootlet.', icon: 'Zap', color: '#10B981' },
];
export const channels = ['general', 'trading', 'fishing', 'gaming', 'community'];
export const locations = {
  'Amber Pier': { level: 1, fish: [['Goldfin Minnow', 'Common', 8], ['Copper Koi', 'Uncommon', 14], ['Lantern Ray', 'Rare', 30]] },
  'Emerald Cove': { level: 2, fish: [['Cove Snapper', 'Common', 14], ['Jade Grouper', 'Rare', 25], ['Crownscale', 'Epic', 50]] },
  'Moonlit Reef': { level: 4, fish: [['Silver Dart', 'Uncommon', 20], ['Lunar Eel', 'Epic', 55], ['Starfin', 'Legendary', 100]] },
};
export const props = {
  Pine: { type: 'Nature', price: 20 }, Lantern: { type: 'Decoration', price: 30 }, Cottage: { type: 'Building', price: 85 },
  Bench: { type: 'Furniture', price: 25 }, Bridge: { type: 'Prop', price: 45 }, Path: { type: 'Tile', price: 10 }, Fountain: { type: 'Special', price: 70 },
};
export const modes = ['Quiz Rush', 'Collect Quest', 'Blook Battle', 'Coin Sprint'];
export const quizzes = [
  { question: 'Which currency upgrades clans?', options: ['Coins', 'Gems', 'XP'], answer: 1 },
  { question: 'Where can you list individual Blooks?', options: ['Bazaar', 'Pack Hub', 'Fishing'], answer: 0 },
  { question: 'What must published drop rates add up to?', options: ['50%', '90%', '100%'], answer: 2 },
  { question: 'Where do you open a pack you own?', options: ['Clans', 'Inventory', 'Leaderboard'], answer: 1 },
  { question: 'Which rarity comes right after Epic?', options: ['Rare', 'Exclusive', 'Legendary'], answer: 2 },
];
export const achievements = [
  ['first-pack', 'First Unboxing', 'Open your first pack.', 'opens', 1, 25], ['rare', 'Rare Find', 'Discover a Rare or higher Blook.', 'rare', 1, 40],
  ['complete', 'The Whole Set', 'Complete a pack collection.', 'complete', 1, 80], ['trade', 'Master of the Deal', 'Complete a trade.', 'trades', 1, 45],
  ['angler', 'Hooked', 'Catch five fish.', 'fish', 5, 40], ['games', 'Victory Lap', 'Win a multiplayer game.', 'wins', 1, 50],
  ['clan', 'Stronger Together', 'Join or create a clan.', 'clans', 1, 25], ['island', 'Island Architect', 'Place three island props.', 'props', 3, 45],
  ['event', 'Festival Regular', 'Join a live event.', 'events', 1, 25],
];
export const missions = [
  ['daily', 'Go fishing', 'fish', 1, 25], ['daily', 'Create a pack', 'created', 1, 30], ['daily', 'Open a pack', 'opens', 1, 35],
  ['weekly', 'Reel in five fish', 'fish', 5, 100], ['weekly', 'Play three games', 'played', 3, 120], ['weekly', 'Build up an island', 'props', 5, 125],
];

export const level = xp => 1 + Math.floor(xp / 100);
export const fishLevel = xp => 1 + Math.floor((xp || 0) / 75);
export const period = (type, clock = Date.now()) => {
  if (type === 'hourly') return String(Math.floor(clock / 3_600_000));
  const date = new Date(clock);
  if (type === 'monthly') return date.toISOString().slice(0, 7);
  if (type === 'seasonal') return `${date.getUTCFullYear()}-${Math.floor(date.getUTCMonth() / 3)}`;
  if (type === 'weekly') date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
};

export const guide = [
  ['Create a pack', 'Open Pack Hub, create a pack, and upload an icon, background and Blook artwork. Set a price for the pack and separate sell prices for each Blook.'],
  ['Understand rarities', 'There are eight rarities, from Common to Exclusive. Each Blook has its own drop rate; published pack rates always total exactly 100%.'],
  ['Find and open packs', 'The Market only shows separately approved listings. Purchased packs appear in Inventory. Opening one spends it and awards one Blook.'],
  ['Grow your collection', 'Collections are grouped by original pack. Favourite a discovery, inspect duplicates or equip an owned Blook on your Profile.'],
  ['Use coins and gems', 'Spend coins on packs, Blooks and island props. Spend gems on clans and island upgrades. Claim daily and hourly rewards to refill your wallet.'],
  ['Trade or visit the Bazaar', 'Trade with another player after both sides confirm, or list an individual Blook for coins in the Bazaar.'],
  ['Go fishing', 'Pick a location, cast your line and reel in when a bite appears. Catching fish unlocks higher-level spots and better rods.'],
  ['Find your people', 'Add friends in Chat, join or create a clan, and visit a friend’s island by entering their room code.'],
  ['Play and compete', 'Join a Games room, answer prompts or play a timed challenge, then track your scores and achievements.'],
  ['Meet Lootlet Bot', 'In Chat, use /ai followed by a question to ask the private assistant about Lootlet. Use /help for available commands.'],
];
