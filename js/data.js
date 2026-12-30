/* AXIOM preview: sample values only. Nothing here is read from a live machine.
   When this design ships in the real AXIOM Homelab app, each block below is replaced by a data source. */
window.AXIOM = {
  themes: [
    { id: 'steel',    name: 'Steel',    note: 'Black and graphite, restrained metal', a: '#0d0e11', b: '#b4bac3' },
    { id: 'glass',    name: 'Glass',    note: 'Calm, rounded, silver blue',           a: '#1b1b1b', b: '#7ca9d4' },
    { id: 'obsidian', name: 'Obsidian', note: 'Pure black, one white accent',         a: '#000000', b: '#fafafa' },
    { id: 'titanium', name: 'Titanium', note: 'Light, matte, brushed metal',          a: '#f5f3f0', b: '#3b4048' },
    { id: 'dusk',     name: 'Dusk',     note: 'Deep blue slate, steel highlights',    a: '#101724', b: '#9fb7d8' },
    { id: 'carbon',   name: 'Carbon',   note: 'Dense terminal, blue accent',          a: '#0f1013', b: '#5aa9ff' },
    { id: 'ember',    name: 'Ember',    note: 'Near black, muted copper',             a: '#110e0c', b: '#c98a67' },
    { id: 'paper',    name: 'Paper',    note: 'Light editorial, serif headings',      a: '#fbf9f4', b: '#8c2f39' },
    { id: 'signal',   name: 'Signal',   note: 'Ops room black, one green',            a: '#080d0b', b: '#3ddc84' }
  ],

  tabs: [
    { id: 'overview', label: 'Overview' },
    { id: 'compute',  label: 'Compute' },
    { id: 'ai',       label: 'AI Lab' },
    { id: 'finance',  label: 'Finance Lab' },
    { id: 'network',  label: 'Network' }
  ],

  uptime: 50792,

  /* 24 h series, generated from a fixed seed so every visit looks the same */
  series: {
    gpu:   { seed: 7,  n: 96, base: 42, amp: 20, cycles: 2, phase: 1.0, noise: 16, min: 2,  max: 98,  dec: 0, unit: '%' },
    tps:   { seed: 11, n: 96, base: 38, amp: 12, cycles: 3, phase: 0.4, noise: 12, min: 0,  max: 80,  dec: 1, unit: 'tok/s' },
    mem:   { seed: 5,  n: 96, base: 11, amp: 2.5, cycles: 1, phase: 2.0, noise: 1.2, min: 6, max: 20, dec: 1, unit: 'GB' },
    pwr:   { seed: 19, n: 96, base: 150, amp: 42, cycles: 2, phase: 0.8, noise: 28, min: 70, max: 330, dec: 0, unit: 'W' },
    cpu:   { seed: 3,  n: 96, base: 36, amp: 16, cycles: 2, phase: 2.2, noise: 14, min: 4,  max: 95, dec: 0, unit: '%' },
    ctemp: { seed: 13, n: 96, base: 54, amp: 7,  cycles: 2, phase: 2.2, noise: 4,  min: 36, max: 80, dec: 0, unit: '°C' },
    gtemp: { seed: 17, n: 96, base: 58, amp: 8,  cycles: 2, phase: 1.0, noise: 4,  min: 34, max: 82, dec: 0, unit: '°C' },
    vram:  { seed: 29, n: 96, base: 3.1, amp: 0.8, cycles: 1, phase: 1.5, noise: 0.5, min: 0.4, max: 7.6, dec: 1, unit: 'GB' },
    down:  { seed: 23, n: 96, base: 120, amp: 70, cycles: 2, phase: 0.3, noise: 60, min: 4, max: 480, dec: 0, unit: 'Mb/s' },
    up:    { seed: 31, n: 96, base: 24, amp: 12, cycles: 2, phase: 1.1, noise: 10, min: 1, max: 90, dec: 0, unit: 'Mb/s' },
    lat:   { seed: 37, n: 96, base: 9, amp: 2, cycles: 3, phase: 0.2, noise: 3, min: 5, max: 24, dec: 0, unit: 'ms' },
    dns:   { seed: 41, n: 96, base: 40, amp: 22, cycles: 2, phase: 0.9, noise: 14, min: 4, max: 140, dec: 0, unit: 'queries' }
  },

  cores: [52, 38, 61, 29, 44, 35, 48, 22],

  services: [
    { name: 'Proxmox VE',    port: '8006',  state: 'ok',   text: 'Running' },
    { name: 'Ollama',        port: '11434', state: 'ok',   text: 'Running' },
    { name: 'Open WebUI',    port: '3000',  state: 'ok',   text: 'Running' },
    { name: 'AdGuard Home',  port: '53',    state: 'ok',   text: 'Running' },
    { name: 'Grafana',       port: '3001',  state: 'ok',   text: 'Running' },
    { name: 'Jellyfin',      port: '8096',  state: 'idle', text: 'Idle' },
    { name: 'Minecraft',     port: '25565', state: 'idle', text: 'Stopped' }
  ],

  vms: [
    { name: 'ai-compute',  role: 'Ollama, CUDA, Open WebUI',  cpu: '4 vCPU', mem: '14 GB', gpu: 'RTX 2080', state: 'ok',   text: 'Running' },
    { name: 'finance-lab', role: 'HERETIC, LADON, research',  cpu: '2 vCPU', mem: '6 GB',  gpu: 'None',     state: 'ok',   text: 'Running' },
    { name: 'infra',       role: 'Jellyfin, AdGuard, Grafana', cpu: '2 vCPU', mem: '4 GB',  gpu: 'None',     state: 'ok',   text: 'Running' },
    { name: 'games',       role: 'Minecraft, Valheim',        cpu: '4 vCPU', mem: '6 GB',  gpu: 'None',     state: 'idle', text: 'Stopped' }
  ],

  activity: [
    { t: '14:02', m: 'qwen2.5:7b loaded on RTX 2080' },
    { t: '13:48', m: 'HERETIC finished a filing read' },
    { t: '13:20', m: 'Snapshot of finance-lab completed' },
    { t: '12:05', m: 'Jellyfin library scan finished' },
    { t: '09:41', m: 'AdGuard blocked 1,284 queries' },
    { t: '07:15', m: 'Nightly backup completed' }
  ],

  models: [
    { name: 'qwen2.5:7b',       size: '4.7 GB', quant: 'Q4_K_M', state: 'ok',   text: 'Loaded' },
    { name: 'llama3.1:8b',      size: '4.9 GB', quant: 'Q4_K_M', state: 'idle', text: 'On disk' },
    { name: 'nomic-embed-text', size: '274 MB', quant: 'F16',    state: 'idle', text: 'On disk' }
  ],

  runs: [
    { t: '14:11', m: 'Embed finance corpus', d: '9.0 s' },
    { t: '13:48', m: 'Summarize 10-K section', d: '41 s' },
    { t: '12:30', m: 'Chat session (Open WebUI)', d: '6 min' },
    { t: '10:02', m: 'Embed notes', d: '3.2 s' }
  ],

  sources: [
    { name: 'SEC EDGAR',    use: 'Filings and XBRL financials' },
    { name: 'Market data',  use: 'Prices, targets, insider activity' },
    { name: 'Alpaca',       use: 'Paper trading' }
  ]
};
