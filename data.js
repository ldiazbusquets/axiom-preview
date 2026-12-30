/* Sample values for design previews only. Nothing here is live data.
   Hardware names are the real parts planned for AXIOM-01. */
window.AXIOM = {
  host: 'AXIOM-01',
  uptime: 50792,
  hardware: [
    ['CPU', 'Intel Core i7-9700K'],
    ['Motherboard', 'Gigabyte Z390 M Gaming'],
    ['Memory', '4 × 8 GB Corsair Vengeance Pro DDR4'],
    ['GPU', 'ASUS ROG Strix RTX 2080 OC 8 GB'],
    ['Cooler', 'Noctua NH-D12L chromax.black'],
    ['Power', 'Corsair SF750 (SFX)'],
    ['Case', 'Lian Li B4-mATX'],
    ['Storage', 'Not installed yet']
  ],
  series: {
    gpu: { seed: 7, n: 48, base: 42, amp: 26, unit: '%', labels: ['00:00', '06:00', '12:00', '18:00', 'Now'] },
    tps: { seed: 21, n: 48, base: 52, amp: 14, unit: ' tok/s', labels: ['00:00', '06:00', '12:00', '18:00', 'Now'] },
    net: { seed: 33, n: 48, base: 40, amp: 30, unit: ' Mb/s', labels: ['00:00', '06:00', '12:00', '18:00', 'Now'] }
  },
  cores: [14, 9, 22, 6, 18, 11, 8, 12],
  memory: [
    ['ai-compute', 12.0],
    ['finance-lab', 4.0],
    ['jellyfin', 2.0],
    ['Proxmox host', 0.2]
  ],
  vms: [
    ['ai-compute', 'Running', '9%', '12 GB', 'RTX 2080'],
    ['finance-lab', 'Running', '2%', '4 GB', 'None'],
    ['jellyfin', 'Running', '1%', '2 GB', 'None'],
    ['game-servers', 'Standby', '0%', '0 GB', 'None']
  ],
  activity: [
    ['09:14', 'HERETIC run complete'],
    ['07:02', 'Nightly backup complete'],
    ['Mon', 'ai-compute image updated'],
    ['Sun', 'Proxmox host updated']
  ],
  models: [
    ['llama3.1:8b', 'Q4_K_M', '4.9 GB', 'Loaded'],
    ['qwen2.5:7b', 'Q4_K_M', '4.7 GB', 'On disk'],
    ['mistral:7b', 'Q4_0', '4.1 GB', 'On disk']
  ],
  runs: [
    ['09:14', 'Large-cap screen', 'Complete', '6m 12s'],
    ['Yesterday', 'Rate sensitivity', 'Complete', '11m 40s'],
    ['Yesterday', 'Earnings drift', 'Complete', '8m 03s'],
    ['Mon', 'Factor backtest', 'Complete', '19m 27s']
  ],
  sources: [
    ['Market data', 'Not connected'],
    ['Filings', 'Not connected'],
    ['Macro series', 'Not connected']
  ],
  services: [
    ['Jellyfin', 'Running', '4 ms'],
    ['Pi-hole', 'Running', '1 ms'],
    ['WireGuard', 'Running', '18 ms'],
    ['Grafana', 'Running', '6 ms'],
    ['Game server', 'Standby', '—']
  ]
};
