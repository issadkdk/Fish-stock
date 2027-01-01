// The drawing of each icon. To add one, add a line here.
const icons = {
  dashboard: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5',
  rooms: 'M12 3v18M4 7.5l16 9M20 7.5l-16 9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5',
  sale: 'M4 8h16v12H4zM4 8l3-4h10l3 4M12 17v-6M9.5 13.5L12 11l2.5 2.5',
  customers: 'M9 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM2.5 20a6.5 6.5 0 0 1 13 0M15.5 5.3a3.5 3.5 0 0 1 0 6.4M18 14a6.5 6.5 0 0 1 3.5 6',
  import: 'M3 15h18l-2.5 5h-13zM6 15V9h5v6M11 9h5v6M6 9V5h5v4',
  history: 'M12 4a8 8 0 1 1-7.5 5.2M4 4v5.5h5.5M12 8v4.5l3 2',
  menu: 'M4 7h16M4 12h16M4 17h16',
  arrow: 'M14.5 6L8.5 12l6 6',
  weight: 'M12 3a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6 8h12l3 12H3z',
  bag: 'M5 8h14l1 12H4zM9 10V7a3 3 0 0 1 6 0v3',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4.5l3 2',
  alert: 'M12 4l9 16H3zM12 10v4.5M12 17v.01',
  logout: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9',
  plus: 'M12 5v14M5 12h14',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  archive: 'M4 4h16v5H4zM6 9v11h12V9M10 13h4',
  door: 'M6 21V3h12v18M3 21h18M14.5 12v.01',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6L6 18',
  move: 'M4 12h15M13 6l6 6-6 6',
  damage: 'M4 5h16v14H4zM13.5 5l-3.5 5 4 3-3 6',
  count: 'M9 4h6v3.5H9zM9 5.5H6V20h12V5.5h-3M9 13.5l2.2 2.2 4-4.2',
  fix: 'M9.5 4L7 20M17 4l-2.5 16M4.5 9h16M3.5 15h16',
  sort: 'M8 5v14M4.5 15.5L8 19l3.5-3.5M16 19V5M12.5 8.5L16 5l3.5 3.5',
  pdf: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  turn: 'M5 12a7 7 0 1 1 2.5 5.4M5 7v5h5',
  middle: 'M12 3v18M5 8h14v8H5z',
  walk: 'M13 4.5v.01M10 21l2-6-3-3 1.5-5 3.5 2 3 1M12 15l3 2 1 4M8.5 9L7 12',
  outside: 'M4 9l8-5 8 5v11H4zM9 20v-7h6v7',
  minus: 'M5 12h14',
  up: 'M12 19V6M6 12l6-6 6 6',
  down: 'M12 5v13M6 12l6 6 6-6',
  rooms3d: 'M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9',
  grow: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  download: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14',
  pallets: 'M3 6.5h18v4H3zM5 10.5V15M9 10.5V15M15 10.5V15M19 10.5V15M3 15h18v3H3z',
  forklift: 'M16.5 3.5v14.5h5M8.5 17.5h1.5M4.2 16.5H3v-5h3.5M6.5 13V5H12l2.3 8.5v3M6.5 9.5h6.4M6.3 15a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zM12.2 15a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z',
  fuel: 'M5 20V4.5h8V20M3.5 20h11M7.5 8h3M13 12h2v4.7a1.8 1.8 0 0 0 3.6 0V8.5L16 6',
  oil: 'M12 3.5c3.6 4.3 5.6 7 5.6 10a5.6 5.6 0 0 1-11.2 0c0-3 2-5.7 5.6-10z',
  paid: 'M3 6.5h18v11H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6 12v.01M18 12v.01',
  camera: 'M3 8h4.5L9 5h6l1.5 3H21v11H3zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
}

function IconCom({ name }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={icons[name]} />
    </svg>
  )
}

export default IconCom
