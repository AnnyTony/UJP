// Lối công cộng đối chiếu với OpenStreetMap và bản đồ USJ. Điểm uốn nằm trên từng lối đi.
const WALKWAY_NODES = {
  snoopyAce: [34.667321, 135.432326],
  freezeRay: [34.66333694, 135.4325806],
  castleWalk: [34.668686, 135.431678],
  creaturesMeet: [34.66740175, 135.4313099],
  snoopyPhoto: [34.66699, 135.432285],
  bluesBash: [34.664932, 135.433901],
  studioStarsMeet: [34.665044, 135.434312],
  gate: [34.667315, 135.435185],
  entry: [34.666975, 135.435096],
  lockers: [34.667015, 135.434726],
  beverly: [34.666262, 135.434985],
  hollywoodEast: [34.665818, 135.434907],
  hollywoodSouth: [34.664869, 135.43465],
  gramercy: [34.66445, 135.434537],
  newYorkSouth: [34.664175, 135.434501],
  pizza: [34.66429, 135.43298],
  pizzaWC: [34.664007, 135.433247],
  waterfront: [34.664774, 135.433363],
  lakeEast: [34.665368, 135.433471],
  mel: [34.665607, 135.433237],
  hollywoodBlvd: [34.665472, 135.434123],
  melWC: [34.665672, 135.434075],
  hollywoodWest: [34.665937, 135.433147],
  garden: [34.665587, 135.432926],
  wonderlandJunction: [34.666381, 135.43264],
  snoopy: [34.666819, 135.432737],
  wonderland: [34.667048, 135.43296],
  amityEast: [34.666238, 135.432451],
  amityWalk: [34.665884, 135.431876],
  jaws: [34.665833, 135.431966],
  amityLanding: [34.665582, 135.431207],
  jurassicNorth: [34.665582, 135.430477],
  jurassic: [34.664584, 135.43071],
  bridge: [34.663941, 135.430836],
  sanFrancisco: [34.663916, 135.431758],
  minionGate: [34.663941, 135.432513],
  minion: [34.663671, 135.432441],
  minionWC: [34.663623, 135.432651],
  nintendoFork: [34.667124, 135.430403],
  nintendoGate: [34.667443, 135.43044],
  nintendo: [34.66781, 135.43028],
  donkeyEntrance: [34.668205, 135.430566],
  jungle: [34.668662, 135.43052],
  donkey: [34.66893, 135.430559],
  harryFork: [34.666552, 135.431943],
  hogsmeade: [34.667883, 135.431482],
  castle: [34.66811, 135.431657],
  wandsWC: [34.667952, 135.431462],
};

const WALKWAY_EDGES = [
  ["snoopy", "snoopyAce"], ["minionWC", "freezeRay"], ["castle", "castleWalk"],
  ["hogsmeade", "creaturesMeet"], ["snoopy", "snoopyPhoto"], ["hollywoodSouth", "bluesBash"],
  ["hollywoodSouth", "studioStarsMeet"],
  ["gate", "entry"],
  ["entry", "lockers", [34.667003, 135.434948]],
  ["entry", "beverly", [34.666546, 135.435048]],
  ["beverly", "hollywoodEast"],
  ["hollywoodEast", "hollywoodSouth", [34.665208, 135.434728]],
  ["hollywoodSouth", "gramercy"],
  ["gramercy", "newYorkSouth"],
  ["newYorkSouth", "pizza", [34.6643, 135.433638], [34.66433, 135.433255]],
  ["hollywoodSouth", "waterfront", [34.664754, 135.434537], [34.664809, 135.434159], [34.664869, 135.433782], [34.664904, 135.433525]],
  ["waterfront", "pizza", [34.664509, 135.433063], [34.664365, 135.432824]],
  ["waterfront", "lakeEast", [34.664924, 135.433423]],
  ["lakeEast", "mel", [34.665517, 135.433507]],
  ["mel", "hollywoodBlvd", [34.665562, 135.433507], [34.665527, 135.433764]],
  ["hollywoodBlvd", "hollywoodEast", [34.665408, 135.434614], [34.665408, 135.434776], [34.665482, 135.43483], [34.665687, 135.434878]],
  ["hollywoodBlvd", "melWC", [34.665592, 135.434087]],
  ["hollywoodWest", "mel", [34.665757, 135.433135]],
  ["hollywoodWest", "wonderlandJunction", [34.666005, 135.433109], [34.66619, 135.432874]],
  ["mel", "garden", [34.665607, 135.433105]],
  ["wonderlandJunction", "amityEast", [34.666262, 135.43264]],
  ["wonderlandJunction", "snoopy", [34.666524, 135.432537], [34.666633, 135.432617]],
  ["snoopy", "wonderland", [34.666876, 135.432823], [34.666976, 135.432846]],
  ["amityEast", "harryFork", [34.666243, 135.432229], [34.666367, 135.432091]],
  ["harryFork", "hogsmeade", [34.666781, 135.431821], [34.666947, 135.431744], [34.667041, 135.431718], [34.66714, 135.431662], [34.667187, 135.431559], [34.667255, 135.431338], [34.667349, 135.431308], [34.667443, 135.431354], [34.667584, 135.431354], [34.667721, 135.43139]],
  ["hogsmeade", "wandsWC"],
  ["hogsmeade", "castle", [34.6679, 135.431564], [34.667986, 135.431631], [34.66805, 135.431626]],
  // Đường khách đi xuyên Amity và nhánh rẽ riêng vào điểm JAWS.
  ["amityEast", "amityWalk", [34.666243, 135.432229], [34.666176, 135.432091], [34.666124, 135.431863], [34.665988, 135.431812], [34.665922, 135.431844]],
  ["amityWalk", "jaws", [34.665853, 135.431932]],
  ["amityWalk", "amityLanding", [34.665822, 135.431764], [34.665732, 135.431656], [34.665647, 135.431429]],
  ["amityLanding", "jurassicNorth", [34.665552, 135.431028], [34.665552, 135.430812]],
  ["jurassicNorth", "jurassic", [34.665338, 135.430309], [34.665218, 135.430249], [34.665138, 135.430351], [34.664953, 135.430489]],
  ["jurassic", "bridge", [34.664464, 135.430794], [34.664325, 135.430824], [34.66415, 135.430728], [34.66402, 135.430728]],
  ["bridge", "sanFrancisco", [34.663901, 135.431004], [34.663921, 135.431159], [34.663936, 135.431501]],
  ["sanFrancisco", "minionGate", [34.66395, 135.432237]],
  ["minionGate", "minion", [34.663821, 135.432435]],
  ["minion", "minionWC", [34.663681, 135.432529], [34.663712, 135.432627]],
  ["minionGate", "pizza", [34.66409, 135.432566], [34.66433, 135.432674], [34.664355, 135.432842]],
  ["pizza", "pizzaWC", [34.66429, 135.433214], [34.664164, 135.433267], [34.664055, 135.433206]],
  ["jurassicNorth", "nintendoFork", [34.665695, 135.430246], [34.665876, 135.430183], [34.666157, 135.430046], [34.666486, 135.430109], [34.66668, 135.430264], [34.666872, 135.430339], [34.66702, 135.430382]],
  ["nintendoFork", "nintendoGate", [34.667175, 135.430425], [34.667271, 135.430486]],
  ["nintendoGate", "nintendo", [34.667586, 135.430354], [34.667671, 135.43032]],
  ["nintendo", "donkeyEntrance", [34.667905, 135.43036], [34.667962, 135.430474], [34.668081, 135.430497]],
  ["donkeyEntrance", "jungle", [34.668329, 135.430497], [34.668467, 135.430577], [34.668624, 135.43056]],
  ["jungle", "donkey", [34.668789, 135.430523], [34.668875, 135.430544]],
];

// Các điểm trong khu này chỉ nối ra phần còn lại của công viên qua cổng Nintendo.
const NINTENDO_WALKWAYS = new Set(["nintendo", "donkeyEntrance", "jungle", "donkey"]);
const NINTENDO_BOUNDS = [
  [34.66753, 135.42986], [34.66757, 135.43063], [34.66805, 135.43074],
  [34.6694, 135.4309], [34.66951, 135.43011], [34.66849, 135.42964],
  [34.66793, 135.42953]
];

// Ranh USJ theo OpenStreetMap, relation 5695002. Khung ảnh rộng hơn ranh công viên.
const USJ_BOUNDARY = [
  [34.666430, 135.427737], [34.665336, 135.428420], [34.663983, 135.429206],
  [34.663287, 135.429844], [34.662811, 135.430257], [34.661736, 135.430925],
  [34.662975, 135.434265], [34.663296, 135.434902], [34.663821, 135.435524],
  [34.664333, 135.435874], [34.666972, 135.437459], [34.667592, 135.436199],
  [34.669090, 135.434118], [34.668753, 135.433637], [34.668744, 135.432886],
  [34.669739, 135.432285], [34.669567, 135.431632], [34.669712, 135.431487],
  [34.669241, 135.429965], [34.668927, 135.429156], [34.667754, 135.429703],
  [34.666536, 135.428085]
];

const WALKWAY_LANDMARKS = {
  gate: "Cổng USJ", entry: "Quả địa cầu", beverly: "Đại lộ Hollywood",
  hollywoodWest: "Đại lộ Hollywood", hollywoodEast: "Đại lộ Hollywood",
  gramercy: "Gramercy Park", waterfront: "Bờ hồ New York",
  wonderlandJunction: "Lối vào Wonderland", snoopy: "Snoopy Studios",
  amityLanding: "Ven hồ Amity", amityWalk: "Ven hồ Amity", amityEast: "Ven hồ Amity",
  jurassicNorth: "Lối Jurassic Park", jurassic: "Jurassic Park",
  sanFrancisco: "Khu San Francisco", minionGate: "Cổng Minion Park",
  nintendoGate: "Cổng Nintendo", donkeyEntrance: "Đường hầm Donkey Kong",
  harryFork: "Rừng thông", hogsmeade: "Làng Hogsmeade", castle: "Lâu đài Hogwarts"
};

const Walkways = (() => {
  const nodes = new Map(Object.entries(WALKWAY_NODES).map(([name, point]) => [name, {
    point, lat: point[0], lng: point[1], edges: []
  }]));

  function distance(a, b) {
    const rad = Math.PI / 180;
    const arc = Math.sin((b.lat - a.lat) * rad / 2) ** 2
      + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(arc)));
  }

  for (const [from, to, ...bends] of WALKWAY_EDGES) {
    const a = nodes.get(from);
    const b = nodes.get(to);
    const points = [a.point, ...bends, b.point];
    const meters = points.slice(1).reduce((sum, [lat, lng], index) => {
      return sum + distance({ lat: points[index][0], lng: points[index][1] }, { lat, lng });
    }, 0);
    a.edges.push({ to, points, meters });
    b.edges.push({ to: from, points: points.slice().reverse(), meters });
  }

  function inside({ lat, lng }, boundary) {
    let inside = false;
    let previous = boundary.at(-1);
    for (const [y, x] of boundary) {
      const [py, px] = previous;
      if ((y > lat) !== (py > lat) && lng < x + (px - x) * (lat - y) / (py - y)) inside = !inside;
      previous = [y, x];
    }
    return inside;
  }

  function inPark(location) {
    const [[south, west], [north, east]] = OFFLINE_MAP_BOUNDS;
    const edge = {
      lat: Math.max(south, Math.min(north, location.lat)),
      lng: Math.max(west, Math.min(east, location.lng))
    };
    return distance(location, edge) <= 200 && inside(location, USJ_BOUNDARY);
  }

  function inNintendo(location) {
    return inside(location, NINTENDO_BOUNDS);
  }

  function nearest(point, maxDistance = Infinity) {
    if (nodes.has(point.walkNode)) return point.walkNode;
    const inArea = inNintendo(point);
    let closest = null;
    let best = maxDistance;
    for (const [name, node] of nodes) {
      if (inArea !== NINTENDO_WALKWAYS.has(name)) continue;
      const meters = distance(node, point);
      if (meters < best) {
        best = meters;
        closest = name;
      }
    }
    return closest;
  }

  function pathsFrom(start) {
    const pending = new Set(nodes.keys());
    const best = new Map([[start, 0]]);
    const previous = new Map();

    while (pending.size) {
      let current = null;
      for (const node of pending) {
        if (best.has(node) && (current === null || best.get(node) < best.get(current))) current = node;
      }
      if (current === null) break;
      pending.delete(current);
      for (const edge of nodes.get(current).edges) {
        const meters = best.get(current) + edge.meters;
        if (meters >= (best.get(edge.to) ?? Infinity)) continue;
        best.set(edge.to, meters);
        previous.set(edge.to, { from: current, edge });
      }
    }

    return new Map([...best].map(([end, meters]) => {
      const legs = [];
      for (let entry = previous.get(end); entry; entry = previous.get(entry.from)) legs.push(entry.edge);
      legs.reverse();
      const points = [nodes.get(start).point, ...legs.flatMap(edge => edge.points.slice(1))];
      const pathNodes = [start, ...legs.map(edge => edge.to)];
      return [end, { meters, points, nodes: pathNodes }];
    }));
  }

  const routes = new Map([...nodes.keys()].map(start => [start, pathsFrom(start)]));

  function path(a, b) {
    return routes.get(nearest(a)).get(nearest(b));
  }

  function walkingMinutes(meters, factor = 1) {
    return Math.ceil(meters / 65 * factor);
  }

  function pathMeters(a, b) {
    const trip = path(a, b);
    const [[lat, lng]] = trip.points;
    return trip.meters + (a.fromGPS ? distance(a, { lat, lng }) : 0);
  }

  function minutes(a, b, factor) {
    return a ? walkingMinutes(pathMeters(a, b), factor) : 0;
  }

  return { distance, inPark, inNintendo, nearest, path, pathMeters, minutes, walkingMinutes };
})();
