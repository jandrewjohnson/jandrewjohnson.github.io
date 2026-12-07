// Balance and layout constants. Everything tunable lives here.

export const TILE = 16;         // art pixels per tile
export const COLS = 96;         // the field, in tiles; everything on it is placed by the player
export const ROWS = 48;         // a road runs along its bottom edge, and the airport grows up from it
export const ART_W = COLS * TILE;
export const ART_H = ROWS * TILE;
export const ROAD_H = 30;       // art units of road below the field
// Planes come in three sizes. A stand is `w` tiles across the wings and `l`
// nose to tail; its gate is the tile just beyond the nose. `time` is how long
// the plane boards before it leaves, full or not.
export const SIZES = [
  { name: 'Small',  w: 3, l: 4, seats: 8,  time: 30, cost: 0.6, art: 19 },
  { name: 'Medium', w: 3, l: 5, seats: 16, time: 45, cost: 1,   art: 24 },
  { name: 'Jumbo',  w: 5, l: 7, seats: 40, time: 70, cost: 2.6, art: 38, unlock: 5 },
];
// Where a plane lands from; it parks with its nose pointing the other way.
export const DIRS = [{ name: 'From the top', icon: '↓' }, { name: 'From the left', icon: '→' }, { name: 'From the right', icon: '←' }];
export const START_MONEY = 600;

// Each plane stand is a flight with its own colour: its passengers wear it,
// and the plane's tail and its gate are painted in it.
export const FLIGHT_COLORS = ['#f59e0b', '#3b82f6', '#a855f7', '#14b8a6', '#ec4899', '#84cc16', '#0ea5e9'];
export const NO_FLIGHT_COLOR = '#cbd5e1';

// Passenger journey: ticket -> security -> gate -> plane
export const STAGES = ['ticket', 'security', 'gate'];

// The three kinds of traveller. `pay` scales everything they spend (and what
// they cost when they storm out), `speed` their walking, `temper` how fast
// waiting angers them; `hungry` and `shop` are the chances they want a meal
// or a browse.
export const KINDS = {
  eco: { name: 'Economy',  share: 0.6, pay: 1,   speed: 1,    temper: 1,   hungry: 0.4, shop: 0.3 },
  biz: { name: 'Business', share: 0.2, pay: 2.5, speed: 1.25, temper: 2,   hungry: 0.2, shop: 0.5 },
  fam: { name: 'Family',   share: 0.2, pay: 1.6, speed: 0.75, temper: 0.6, hungry: 0.9, shop: 0.4 },
};

// `unlock` is the number of goals that must be done before it can be built.
// `radius` marks the passive ones, which work on everything within reach.
export const TYPES = {
  hall:     { name: 'Hallway',     short: 'Hall',     cost: 3,   growth: 1.012 },
  belt:     { name: 'Travelator',  short: 'Belt',     cost: 30,  growth: 1.06, unlock: 1 },
  door:     { name: 'Drop-off Zone', short: 'Drop-off', cost: 60,  growth: 1.8 },
  food:     { name: 'Restaurant',  short: 'Food',     cost: 120, growth: 1.5, service: 3.5, unlock: 1 },
  wc:       { name: 'Restroom',    short: 'Restroom', cost: 90,  growth: 1.5, service: 2.5, unlock: 2 },
  seat:     { name: 'Seating',     short: 'Seats',    cost: 70,  growth: 1.3, radius: 3, unlock: 2 },
  shop:     { name: 'Shop',        short: 'Shop',     cost: 200, growth: 1.5, service: 3, unlock: 3 },
  guard:    { name: 'Guard Post',  short: 'Guard',    cost: 300, growth: 1.6, radius: 4, unlock: 4 },
  fixer:    { name: 'Maintenance', short: 'Repairs',  cost: 400, growth: 2,   service: 20, unlock: 4 },
  ticket:   { name: 'Ticket Desk', short: 'Ticket',   cost: 50,  growth: 1.6, service: 1.5 },
  security: { name: 'Security',    short: 'Security', cost: 80,  growth: 1.6, service: 2.0 },
  gate:     { name: 'Gate',        short: 'Gate',     cost: 100, growth: 2.0, service: 0.5 },
  stand:    { name: 'Plane Stand', short: 'Plane',    cost: 150, growth: 2.4 },
};

// Goals come one at a time, in this order. Each pays a reward and may unlock
// buildings (see `unlock` above). `stat` is read by sim.goalValue.
export const GOALS = [
  { text: 'Send off your first flight',  stat: 'flights', need: 1,     reward: 150,   unlocks: 'Travelators and Restaurants' },
  { text: 'Board 100 passengers',        stat: 'boarded', need: 100,   reward: 300,   unlocks: 'Restrooms and Seating' },
  { text: 'Earn 5,000 in total',         stat: 'earned',  need: 5000,  reward: 500,   unlocks: 'Shops' },
  { text: 'Run 3 planes at once',        stat: 'stands',  need: 3,     reward: 1000,  unlocks: 'Guard Posts and Maintenance' },
  { text: 'Board 1,000 passengers',      stat: 'boarded', need: 1000,  reward: 2500,  unlocks: 'Jumbo jets' },
  { text: 'Reach a 4 star rating',       stat: 'stars',   need: 4,     reward: 5000 },
  { text: 'Board 10,000 passengers',     stat: 'boarded', need: 10000, reward: 20000 },
  { text: 'Earn 1,000,000 in total',     stat: 'earned',  need: 1e6,   reward: 100000 },
];

export const UPGRADES = {
  marketing: { name: 'Marketing',       desc: '+20% passengers at full advertising', cost: 150, growth: 1.8, max: 12 },
  fare:      { name: 'Ticket Prices',   desc: '+30% ticket fare',              cost: 200,  growth: 2.1 },
  premium:   { name: 'Premium Flights', desc: '+30% boarding payout',          cost: 300,  growth: 2.1 },
  walk:      { name: 'Wayfinding',      desc: '+8% walking speed',             cost: 250,  growth: 2.0, max: 10 },
  signage:   { name: 'Smart Signage',   desc: 'Passengers pick the fastest line, not just the nearest', cost: 2500, growth: 1, max: 1 },
};

// Heat-map overlays. `max` is the value shown as fully red (0 = scale to the
// busiest tile); numbers are value * mult, shown from `show` upwards.
export const OVERLAYS = {
  crowd:   { name: 'Congestion', unit: 'people on each tile (6 fit)',           max: 9,   mult: 1,      show: 0.5, digits: 0 },
  wait:    { name: 'Waiting',    unit: 'person-minutes waited on each tile, last minute', max: 180, mult: 1 / 60, show: 0.1, digits: 1 },
  traffic: { name: 'Traffic',    unit: 'people walking over each tile per minute', max: 0,   mult: 1,      show: 1,   digits: 0 },
};

export const TUNE = {
  fare: 3,            // base ticket fare, paid at the ticket desk
  board: 8,           // base payout per passenger, paid when the plane departs
  walk: 2.4,          // tiles per second on open floor
  beltSpeed: 3,       // extra tiles per second while riding a travelator
  beltCost: 0.4,      // route-planning cost of a travelator tile (floor = 1)
  perDoor: 200,       // passengers per minute one drop-off zone brings at full advertising
  adsStart: 0.15,      // where the advertising dial starts
  queueLimit: 6,      // without Smart Signage, passengers skip a station with this many heading to it
  paxCap: 2500,       // hard limit on passengers in the terminal
  // crowding
  tileCap: 6,         // people who fit on one tile
  crowdSlow: 0.07,    // speed lost per extra person sharing a tile, up to capacity
  jamSpeed: 0.12,     // share of walking speed on a tile that is 3 or more over capacity
  waitAnger: 120,     // seconds held up in queues to become completely fed up
  ragePenalty: 5,    // a passenger who storms out costs this many times a full fare
  fightAnger: 0.6,    // two passengers at least this angry may come to blows when they bump
  fightChance: 0.04,  // chance per second that such a pair starts a fight
  fightTime: 2.5,     // seconds a fight lasts before both are thrown out
  fightRange: 2.5,    // a fight smashes the nearest station (or travelator) within this many tiles
  repairShare: 0.6,   // repairing a smashed station costs this share of its base price
  meal: 6,            // base price of a meal
  foodLine: 12,       // hungry passengers skip a restaurant with this many heading to it
  foodPatience: 25,   // seconds a hungry passenger will spend getting a meal before giving up
  foodAnger: 0.3,     // anger added by giving up on a meal
  mealCalm: 0.4,      // anger removed by a meal
  fedBonus: 1.2,      // boarding payout multiplier for a passenger who ate
  shopSpend: 9,       // base takings from one shopper
  wcNeed: 0.35,       // share of passengers who arrive needing a restroom
  wcTemper: 1.5,      // waiting angers someone who needs one this much faster
  wcCalm: 0.25,       // anger removed by a restroom visit
  wcAnger: 0.15,      // anger added by giving up on one
  // rating: a running average of how passengers fared, 0..1, shown as 1 to 5 stars
  scoreStart: 0.5,
  scoreBlend: 0.02,   // weight of each new passenger in the average
  ratingLow: 0.7,     // fares and boarding pay at 1 star...
  ratingHigh: 1.3,    // ...and at 5 stars
  angerTime: 15,      // seconds on a badly over-capacity tile to become completely fed up
  sepR: 0.3,          // passengers closer than this push each other apart (tiles)
  push: 2.2,          // strength of the push (tiles per second at full overlap)
  heldUp: 0.35,       // moving slower than this share of walking speed counts as waiting
  reach: 0.8,         // a station serves the nearest waiting passenger within this of its front
  // stations and planes
  levelSpeed: 0.88,   // service time multiplier per station level
  levelFare: 1.2,     // ticket fare multiplier per desk level
  levelBoard: 1.15,   // boarding payout multiplier per stand level
  levelSeats: 0.5,    // extra seats per stand level, as a share of the plane's own
  lastCall: 15,       // a plane boarding with less than this left is not sold to new arrivals
  missAnger: 0.3,     // anger added by watching your plane leave without you
  arriveT: 2.5,       // plane taxi-in time
  departT: 2.5,       // plane taxi-out time
  turnT: 4,           // time until the next plane shows up
  fullBonus: 1.25,    // payout multiplier for a full flight
  moodFast: 30,       // door-to-plane time that earns the best payout
  moodSlow: 120,      // door-to-plane time that earns the worst payout
  moodBest: 1.5,
  moodWorst: 0.6,
  sellBack: 0.5,
  offlineCap: 7200,   // seconds of offline earnings counted
  offlineRate: 0.5,   // share of the live income rate earned while away
};
