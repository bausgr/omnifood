// Page shell for the signed-in pages: sidebar, top bar, profile menu, mobile drawer.
// A page has <body data-page="features"> with <div id="sidebar-slot"> and <div id="header-slot">
// and calls renderShell(); data-page marks the active sidebar item.
import { NAV } from './nav.js';

function navHtml(active) {
  let html = '';
  let open = false;
  for (const item of NAV) {
    if (item.section) {
      if (open) html += '</ul>';
      html += `<p class="px-3 pb-2 ${html ? 'pt-6' : ''} text-[11px] font-semibold uppercase tracking-wider text-slate-400">${item.section}</p><ul class="space-y-0.5 text-sm">`;
      open = true;
      continue;
    }
    const current = item.page === active ? ' aria-current="page"' : '';
    html += `<li><a href="${item.href}"${current} class="nav-link relative flex items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-white/5 hover:text-white">
      <ion-icon name="${item.icon}" aria-hidden="true" class="text-base"></ion-icon>${item.label}</a></li>`;
  }
  return `${html}</ul>`;
}

const sidebarHtml = (active) => `
<div id="backdrop" class="fixed inset-0 z-30 hidden bg-slate-900/50 lg:hidden" aria-hidden="true"></div>
<aside id="sidebar" class="invisible fixed inset-y-0 left-0 z-40 flex w-64 -translate-x-full flex-col bg-slate-900 text-slate-300 transition-transform duration-200 lg:visible lg:static lg:translate-x-0" aria-label="Sidebar">
  <div class="flex h-16 items-center justify-between px-6">
    <a href="dashboard.html" class="flex items-center gap-2.5 text-white">
      <span class="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-base"><ion-icon name="restaurant-outline" aria-hidden="true"></ion-icon></span>
      <span class="text-lg font-semibold tracking-tight">Omnifood <span class="font-normal text-slate-400">Admin</span></span>
    </a>
    <button type="button" id="sidebarClose" class="rounded-md p-2 text-slate-400 hover:text-white lg:hidden" aria-label="Close menu">
      <ion-icon name="close-outline" aria-hidden="true" class="text-xl"></ion-icon>
    </button>
  </div>
  <nav class="flex-1 overflow-y-auto px-3 py-4" aria-label="Main">${navHtml(active)}</nav>
  <div class="border-t border-white/10 p-4">
    <div class="flex items-center gap-3">
      <span class="flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white" aria-hidden="true" data-user-initials></span>
      <div class="min-w-0">
        <p class="truncate text-sm font-medium text-white" data-user-name></p>
        <p class="truncate text-xs text-slate-400" data-user-role></p>
      </div>
    </div>
  </div>
</aside>`;

const HEADER_HTML = `
<header class="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
  <button type="button" id="sidebarToggle" class="-ml-1 rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 lg:hidden" aria-label="Open menu" aria-controls="sidebar" aria-expanded="false">
    <ion-icon name="menu-outline" aria-hidden="true" class="text-2xl"></ion-icon>
  </button>
  <a href="/" target="_blank" rel="noopener" class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100">
    <ion-icon name="open-outline" aria-hidden="true"></ion-icon>View site<span class="sr-only"> (opens in a new tab)</span>
  </a>
  <div class="ml-auto flex items-center gap-1 sm:gap-2">
    <div class="relative" id="profileWrap">
      <button type="button" id="profileBtn" class="flex items-center gap-2 rounded-lg p-1.5 hover:bg-slate-100" aria-expanded="false" aria-controls="profileMenu">
        <span class="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700" aria-hidden="true" data-user-initials></span>
        <span class="hidden text-sm font-medium md:inline" data-user-name></span>
        <span class="sr-only md:hidden"><span data-user-name></span>, account menu</span>
        <ion-icon name="chevron-down-outline" aria-hidden="true" class="hidden text-xs text-slate-400 md:inline"></ion-icon>
      </button>
      <div id="profileMenu" class="absolute right-0 z-30 mt-2 hidden w-52 rounded-xl border border-slate-200 bg-white py-1.5 text-sm shadow-lg">
        <form id="logoutForm" action="/admin/" method="get">
          <button type="submit" class="flex w-full items-center gap-3 px-4 py-2 text-left text-rose-700 hover:bg-rose-50 focus:bg-rose-50"><ion-icon name="log-out-outline" aria-hidden="true" class="text-base"></ion-icon>Log out</button>
        </form>
      </div>
    </div>
  </div>
</header>`;

export function renderShell() {
  const active = document.body.dataset.page;
  document.getElementById('sidebar-slot').outerHTML = sidebarHtml(active);
  document.getElementById('header-slot').outerHTML = HEADER_HTML;

  // Sidebar (off-canvas below the lg breakpoint)
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('backdrop');
  const sidebarToggle = document.getElementById('sidebarToggle');
  const desktop = window.matchMedia('(min-width: 1024px)');
  function setSidebar(open) {
    sidebar.classList.toggle('-translate-x-full', !open);
    sidebar.classList.toggle('invisible', !open); // keeps the hidden drawer out of the tab order
    backdrop.classList.toggle('hidden', !open);
    sidebarToggle.setAttribute('aria-expanded', String(open));
  }
  function closeSidebar() {
    const hadFocus = sidebar.contains(document.activeElement);
    setSidebar(false);
    if (hadFocus && !desktop.matches) sidebarToggle.focus();
  }
  sidebarToggle.addEventListener('click', () => {
    setSidebar(true);
    document.getElementById('sidebarClose').focus();
  });
  document.getElementById('sidebarClose').addEventListener('click', closeSidebar);
  backdrop.addEventListener('click', closeSidebar);
  desktop.addEventListener('change', (event) => {
    if (event.matches) setSidebar(false);
  });

  // Profile menu
  const profileWrap = document.getElementById('profileWrap');
  const profileBtn = document.getElementById('profileBtn');
  const profileMenu = document.getElementById('profileMenu');
  function setMenu(open) {
    profileMenu.classList.toggle('hidden', !open);
    profileBtn.setAttribute('aria-expanded', String(open));
  }
  profileBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    setMenu(profileMenu.classList.contains('hidden'));
  });
  document.addEventListener('click', (event) => {
    if (!profileWrap.contains(event.target)) setMenu(false);
  });
  profileWrap.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !profileWrap.contains(event.relatedTarget)) setMenu(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!profileMenu.classList.contains('hidden')) {
      setMenu(false);
      profileBtn.focus();
    } else if (sidebarToggle.getAttribute('aria-expanded') === 'true') {
      closeSidebar();
    }
  });
}
