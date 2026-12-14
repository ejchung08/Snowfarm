// Firestore data layer for the SnowFarm IQ dashboard (project snowfarm-logn).
// Snowfall amounts come from the National Weather Service for the registered
// location (Open-Meteo outside the US) — the greenhouse sensors only detect a
// threshold, not how much snow fell. Days follow the location's own calendar.
//
// Written by the device server (Admin SDK) — read-only here:
//   devices/{deviceId}                 lastHeartbeat, lastSeenAt, opCount, activeFaultCount, firmware…
//   devices/{deviceId}/operations/{id} { start, end, type, durationSec }
// Written by the dashboard:
//   registrations/{deviceId}           { ownerUid, name, location: { label, lat, lng }, installedAt }
//   users/{uid}                        { name, email, createdAt }
// A registration links a device to one account; security rules only let that
// account read the device and its history.
import { db } from './firebase.js';
import { snowWeather } from './weather.js';
import {
  collection, doc, getDoc, getDocs, setDoc, deleteDoc, query, where, orderBy, limit, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

export const STATUS = {
  sweeping: { label: 'Sweeping', tone: 'run' },
  standby:  { label: 'Standby',  tone: 'idle' },
  fault:    { label: 'Fault',    tone: 'bad' },
  offline:  { label: 'Offline',  tone: 'off' },
  waiting:  { label: 'Waiting for data', tone: 'off' },
};

const DAY = 86400000, OFFLINE_AFTER = 30 * 60000, WINDOW = 14;
const localDay = (t) => new Date(t).toLocaleDateString('en-CA');
export const lastDays = (n = WINDOW) => Array.from({ length: n }, (_, i) => localDay(Date.now() - (n - 1 - i) * DAY));
// the 14 days ending on the location's today (falls back to this browser's calendar)
const daysEnding = (today) => Array.from({ length: WINDOW }, (_, i) => new Date(Date.parse(today + 'T12:00:00Z') - (WINDOW - 1 - i) * DAY).toISOString().slice(0, 10));
const dayIn = (tz) => tz ? (t) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(t)) : localDay;

// ---------- real devices ----------
function statusOf(dev) {
  const seen = dev.lastSeenAt || dev.lastHeartbeat?.ts;
  if (!seen || Date.now() - new Date(seen).getTime() > OFFLINE_AFTER) return 'offline';
  if (Number(dev.activeFaultCount) > 0) return 'fault';
  const s = String(dev.lastHeartbeat?.state || '').toLowerCase();
  if (/clear|sweep|run/.test(s)) return 'sweeping';
  if (/fault|error/.test(s)) return 'fault';
  return 'standby';
}

async function readDevice(reg) {
  const ref = doc(db, 'devices', reg.id);
  const [snap, wx] = await Promise.all([getDoc(ref), snowWeather(reg.location?.lat, reg.location?.lng)]);
  const snowOn = (date) => wx ? wx.snowByDate[date] ?? null : null;
  const dates = wx?.today ? daysEnding(wx.today) : lastDays();
  const base = { ...reg, firmware: '', status: 'waiting', lastSeen: null, clearingRunsTotal: 0, faultCount: 0, faults: [],
    snowTodayCm: wx?.days[0]?.snowCm ?? null, forecast: wx,
    history: dates.map(date => ({ date, snowCm: snowOn(date), runs: null })) };
  if (!snap.exists()) return base;

  const dev = snap.data();
  const since = new Date(Date.parse(dates[0] + 'T00:00:00Z') - DAY).toISOString(); // a day early covers any time zone
  const ops = await getDocs(query(collection(ref, 'operations'), where('start', '>=', since), orderBy('start', 'desc'), limit(1000)));
  const runs = {}, day = dayIn(wx?.tz);
  ops.forEach(o => { const k = day(o.data().start); runs[k] = (runs[k] || 0) + 1; });

  return {
    ...base,
    firmware: dev.firmware || '',
    model: dev.model || '',
    status: statusOf(dev),
    lastSeen: dev.lastSeenAt || dev.lastHeartbeat?.ts || null,
    clearingRunsTotal: Number(dev.opCount) || 0,
    faultCount: Number(dev.activeFaultCount) || 0,
    history: base.history.map(h => ({ ...h, runs: runs[h.date] ?? 0 })),
  };
}

export async function listDevices(uid) {
  const regs = await getDocs(query(collection(db, 'registrations'), where('ownerUid', '==', uid)));
  const list = await Promise.all(regs.docs.map(r => readDevice({ id: r.id, ...r.data() })));
  return list.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}

export async function getDevice(id) {
  const reg = await getDoc(doc(db, 'registrations', id));
  if (!reg.exists()) return null;
  return readDevice({ id, ...reg.data() });
}

export async function addDevice(uid, input) {
  const ref = doc(db, 'registrations', input.id);
  let taken = false;
  try { taken = (await getDoc(ref)).exists(); }
  catch (e) { if (e.code === 'permission-denied') taken = true; else throw e; } // registered to another account
  if (taken) throw new Error(`Device ID “${input.id}” is already registered to an account.`);
  await setDoc(ref, { ownerUid: uid, name: input.name, location: input.location, installedAt: input.installedAt, createdAt: serverTimestamp() });
}

// removes the device from this account; the readings it sent stay on the server
export const removeDevice = (id) => deleteDoc(doc(db, 'registrations', id));
