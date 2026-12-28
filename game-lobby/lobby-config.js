// Game Lobby Kit settings. One place to switch how every game connects its players.
// Host and friends must be on the same settings, so change this in a game and push it as one update.
export const lobbyConfig = {
  // 'direct': players connect straight to each other. A free public matchmaker only introduces them. No server, no cost.
  // 'server': everything goes through Blake's own lobby server (server/ folder, for Railway). Needs serverUrl.
  // 'auto':   tries direct first and falls back to the server for phones that can't connect directly. Needs serverUrl.
  mode: 'direct',

  // Address of the lobby server once it exists, like 'wss://NAME.up.railway.app'. Leave empty until then.
  serverUrl: '',

  // Leave null for PeerJS's free public matchmaker, or point at your own: { host, port, path, secure }.
  matchmaker: null,

  // Leave null for the built-in helpers that find a path between two phones, or give your own list.
  iceServers: null
};
