/*
 * Public, non-secret relay namespace. Replace both strings for your own family
 * installation. The topic is unguessable but public: do not treat it as a
 * password; anyone who learns it could publish to it.
 */
window.FMH_CONFIG = {
  version: 2,
  relay: "https://ntfy.envs.net",
  commandTopic: "fmh-v2-7c4e91b2d6f8053a1c9e4b7d2f60815",
  ackTopic: "fmh-v2-7c4e91b2d6f8053a1c9e4b7d2f60815-ack",
  tickMs: 5000,
  republishMs: 300000,
  devices: [
    { id: "iphone-main", name: "My iPhone", kind: "iphone", model: "Central iPhone · native agent", os_version: "", transport: "Internet relay", anchor: true },
    { id: "ipad-main", name: "My iPad", kind: "ipad", model: "Companion agent", os_version: "", transport: "Internet relay" },
    { id: "mac-self", name: "My MacBook Pro", kind: "mac", model: "Privileged background agent", os_version: "", transport: "Internet relay", experimental: true }
  ]
};
