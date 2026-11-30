<script lang="ts">
  import { onMount } from 'svelte';
  import { MONTH_NAMES } from './lib/constants';
  import {
    loadMonth, saveMonth, loadWorkerName, saveWorkerName,
    loadRecentLocations, saveRecentLocation, setEntry
  } from './lib/storage';
  import { toDateKey } from './lib/dateUtils';
  import DayView    from './components/DayView.svelte';
  import WeekView   from './components/WeekView.svelte';
  import MonthCalendar from './components/MonthCalendar.svelte';
  import BottomNav  from './components/BottomNav.svelte';
  import MonthView  from './components/MonthView.svelte'; // print only
  import VacationModal from './components/VacationModal.svelte';
  import BackupModal from './components/BackupModal.svelte';
  import { exportPdf, isIOS } from './lib/pdfExport';
  import type { MonthData } from './lib/types';

  type View = 'day' | 'week' | 'month';

  const now = new Date();
  let view: View = 'day';
  let selectedDate = new Date(now);
  let year  = now.getFullYear();
  let month = now.getMonth() + 1;
  let data: MonthData = { year, month, entries: {} };
  let workerName = '';
  let editingName = false;
  let recentLocations: string[] = [];
  let showVacation = false;
  let showBackup = false;

  onMount(() => {
    workerName    = loadWorkerName();
    recentLocations = loadRecentLocations();
    data          = loadMonth(year, month);
  });

  function onRestored() {
    workerName      = loadWorkerName();
    recentLocations = loadRecentLocations();
    data            = loadMonth(year, month);
    showBackup      = false;
  }

  function ensureMonth(d: Date) {
    const y = d.getFullYear(), m = d.getMonth() + 1;
    if (y !== year || m !== month) {
      saveMonth(data); year = y; month = m; data = loadMonth(y, m);
    }
  }

  function onChange(e: CustomEvent<MonthData>) {
    data = e.detail; saveMonth(data);
    for (const entry of Object.values(data.entries)) {
      for (const shift of entry.shifts) saveRecentLocation(shift.arbeitsort);
    }
    recentLocations = loadRecentLocations();
  }

  function onDayNavigate(e: CustomEvent<Date>) { selectedDate = e.detail; ensureMonth(e.detail); }

  function onSelectDay(e: CustomEvent<Date>) {
    selectedDate = e.detail; ensureMonth(e.detail); view = 'day';
  }

  function onNavigateWeek(e: CustomEvent<number>) {
    const d = new Date(selectedDate); d.setDate(d.getDate() + e.detail * 7);
    selectedDate = d; ensureMonth(d);
  }

  function onNavigateMonth(e: CustomEvent<number>) {
    let m = month + e.detail, y = year;
    if (m > 12) { m = 1; y++; } if (m < 1) { m = 12; y--; }
    saveMonth(data); year = y; month = m; data = loadMonth(y, m);
    selectedDate = new Date(y, m - 1, 1);
  }

  let exporting = false;
  async function printMonth() {
    // iOS-Home-Bildschirm-Apps ignorieren window.print() -> PDF über Teilen-Menü
    if (!isIOS()) { window.print(); return; }
    if (exporting) return;
    exporting = true;
    try { await exportPdf(data, workerName); }
    catch (err) { alert('PDF konnte nicht erstellt werden: ' + (err as Error).message); }
    finally { exporting = false; }
  }

  function nameBlur() { editingName = false; saveWorkerName(workerName); }

  function applyVacation(e: CustomEvent<{ von: string; bis: string }>) {
    const { von, bis } = e.detail;
    const start = new Date(von);
    const end = new Date(bis);
    const monthUpdates = new Map<string, MonthData>();

    const cur = new Date(start);
    while (cur <= end) {
      const dow = cur.getDay();
      if (dow !== 0 && dow !== 6) {
        const y = cur.getFullYear(), m = cur.getMonth() + 1;
        const key = `${y}-${m}`;
        if (!monthUpdates.has(key)) monthUpdates.set(key, loadMonth(y, m));
        const md = monthUpdates.get(key)!;
        monthUpdates.set(key, setEntry(md, {
          date: toDateKey(cur), arbeitsort: 'Urlaub',
          shifts: [],
          soFeiertag: false, uebernachtung: false, spesen: 0,
        }));
      }
      cur.setDate(cur.getDate() + 1);
    }

    for (const [, md] of monthUpdates) saveMonth(md);
    data = loadMonth(year, month);
    showVacation = false;
  }
</script>

<!-- ===== PRINT OUTPUT ===== -->
<div class="print-only">
  <div class="ph">
    <div>
      <b>Arbeitszeiterfassung</b><br>
      {MONTH_NAMES[month - 1]}<br>
      <span style="margin-top:6pt;display:block">Name: {workerName}</span>
    </div>
    <div style="text-align:right">
      {year}<br>
      <span style="font-size:16pt;font-weight:bold">IBO TRAFFIC</span>
    </div>
  </div>
  <MonthView {data} recentLocations={[]} on:change={onChange} />
</div>

<!-- ===== SCREEN APP ===== -->
<div class="app screen-only">

  <!-- Top bar (always visible) -->
  <header class="topbar">
    <div class="tb-left">
      <div class="logo">IBO</div>
    </div>
    <div class="tb-right">
      {#if editingName}
        <input class="name-in" bind:value={workerName}
          on:blur={nameBlur} on:keydown={(e) => e.key === 'Enter' && nameBlur()}
          placeholder="Name eingeben..." />
      {:else}
        <button class="name-btn" on:click={() => (editingName = true)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
          {workerName || 'Name'}
        </button>
      {/if}
      <button class="vacation-btn" title="Urlaub eintragen" on:click={() => (showVacation = true)}>
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        Urlaub
      </button>
      <button class="icon-btn" title="Daten sichern" on:click={() => (showBackup = true)}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
      </button>
      <button class="icon-btn" title="Drucken / PDF" disabled={exporting} on:click={printMonth}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
      </button>
    </div>
  </header>

  <!-- Body: desktop = two-column, mobile = single view -->
  <div class="body">

    <!-- Desktop LEFT sidebar: always shows month calendar -->
    <aside class="sidebar">
      <MonthCalendar
        {data} selectedDate={selectedDate} compact={true}
        on:selectDay={onSelectDay}
        on:navigateMonth={onNavigateMonth}
      />
    </aside>

    <!-- Main content area -->
    <div class="main">
      {#if view === 'day'}
        <DayView date={selectedDate} {data} {recentLocations}
          on:change={onChange} on:navigate={onDayNavigate} />
      {:else if view === 'week'}
        <WeekView date={selectedDate} {data}
          on:selectDay={onSelectDay} on:navigateWeek={onNavigateWeek} />
      {:else}
        <!-- Month view on mobile (sidebar always shows on desktop) -->
        <MonthCalendar
          {data} selectedDate={selectedDate}
          on:selectDay={onSelectDay}
          on:navigateMonth={onNavigateMonth}
        />
      {/if}
    </div>

  </div>

  <!-- Bottom nav (mobile only — hidden on desktop via CSS) -->
  <BottomNav active={view} on:change={(e) => (view = e.detail)} />

  {#if showVacation}
    <VacationModal
      on:confirm={applyVacation}
      on:cancel={() => (showVacation = false)}
    />
  {/if}

  {#if showBackup}
    <BackupModal
      on:restored={onRestored}
      on:cancel={() => (showBackup = false)}
    />
  {/if}

</div>

<style>
  /* ===== RESET ===== */
  .app {
    display: flex;
    flex-direction: column;
    height: 100vh;
    height: 100dvh;
    background: transparent;
    overflow: hidden;
  }

  /* ===== TOPBAR — liquid glass ===== */
  .topbar {
    display: flex; align-items: center; justify-content: space-between;
    padding: env(safe-area-inset-top) 1rem 0;
    height: calc(68px + env(safe-area-inset-top));
    background: #f6f8fc; /* deckend: backdrop-filter machte die Buttons auf iOS verschwommen */
    border-bottom: 1px solid var(--border);
    box-shadow: 0 2px 10px rgba(30,41,59,.06);
    flex-shrink: 0; gap: 0.5rem;
    position: relative; z-index: 10;
  }
  .tb-left  { display: flex; align-items: center; gap: 0.6rem; flex-shrink: 0; }
  .tb-right { display: flex; align-items: center; gap: 0.4rem; min-width: 0; flex: 1; justify-content: flex-end; }
  .tb-right button { transition: background .15s, color .15s; }

  .logo {
    width: 40px; height: 40px; background: var(--accent);
    color: #fff; font-weight: 800; font-size: 0.8rem;
    border-radius: 9px; display: flex; align-items: center;
    justify-content: center; letter-spacing: 0.04em; flex-shrink: 0;
    box-shadow: 0 2px 8px rgba(47,111,237,.35);
  }

  .name-btn {
    display: flex; align-items: center; gap: 0.3rem;
    background: #fff; border: 1px solid var(--border-strong);
    color: var(--text-secondary); padding: 0 0.8rem; height: 44px;
    border-radius: 999px; cursor: pointer; font-size: 0.95rem;
    transition: all 0.15s; min-width: 0; flex-shrink: 1;
    max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .name-btn:hover { background: #fff; color: var(--text-primary); }

  /* min-width: 0 is required here — inputs default to an intrinsic
     min-width in flex layouts that otherwise overrides max-width and
     forces the row to overflow. */
  .name-in {
    background: #fff; border: 1px solid var(--accent); color: var(--text-primary);
    padding: 0 0.8rem; height: 44px; border-radius: 999px; font-size: 1rem;
    outline: none; min-width: 0; flex-shrink: 1; max-width: 130px;
  }

  .icon-btn {
    width: 44px; height: 44px; display: flex; align-items: center; justify-content: center;
    background: #fff; border: 1px solid var(--border-strong); border-radius: 999px;
    color: var(--text-secondary); cursor: pointer; transition: all 0.15s; flex-shrink: 0;
  }
  .icon-btn:hover { background: #fff; color: var(--text-primary); }

  .vacation-btn {
    display: flex; align-items: center; gap: 0.35rem;
    background: var(--accent-soft); border: 1px solid var(--accent-soft-border);
    color: var(--accent-dark); padding: 0 0.9rem; height: 44px;
    border-radius: 999px; cursor: pointer; font-size: 0.95rem; font-weight: 600;
    transition: all 0.15s; white-space: nowrap; flex-shrink: 0;
  }
  .vacation-btn:hover { background: var(--accent); color: #fff; }

  /* ===== BODY ===== */
  .body {
    flex: 1;
    display: flex;
    overflow: hidden;
    min-height: 0;
  }

  /* Sidebar: hidden on mobile, shown on desktop */
  .sidebar {
    display: none;
    width: 300px;
    flex-shrink: 0;
    border-right: 1px solid var(--border);
    overflow: hidden;
  }

  /* Main: full width on mobile, remaining width on desktop */
  .main {
    flex: 1;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  /* ===== RESPONSIVE ===== */

  /* Desktop: show sidebar, hide bottom nav */
  @media (min-width: 1024px) {
    .sidebar { display: flex; flex-direction: column; }
  }

  /* Large desktop: wider sidebar */
  @media (min-width: 1400px) {
    .sidebar { width: 340px; }
  }

  /* ===== PRINT ===== */
  .screen-only { }
  .print-only  { display: none; font-family: Arial, sans-serif; }

  .ph {
    display: flex; justify-content: space-between;
    padding-bottom: 1rem; border-bottom: 2px solid #000;
    margin-bottom: 0.25rem; font-size: 10pt;
  }

  @media print {
    .screen-only { display: none; }
    .print-only  { display: block; }
  }
</style>
