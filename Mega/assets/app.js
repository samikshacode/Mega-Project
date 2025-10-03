(function () {
  'use strict';

  const qs = (sel, root = document) => root.querySelector(sel);
  const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function setYear() {
    const el = qs('#year');
    if (el) el.textContent = new Date().getFullYear();
  }

  function setupAccessibilityToggles() {
    const root = document.documentElement;
    const btnContrast = qs('#btn-contrast');
    const btnText = qs('#btn-text');

    if (btnContrast) {
      btnContrast.addEventListener('click', () => {
        const isOn = root.classList.toggle('hc');
        btnContrast.setAttribute('aria-pressed', String(isOn));
        localStorage.setItem('pref_hc', isOn ? '1' : '0');
      });
    }

    if (btnText) {
      btnText.addEventListener('click', () => {
        const isOn = root.classList.toggle('lg');
        btnText.setAttribute('aria-pressed', String(isOn));
        localStorage.setItem('pref_lg', isOn ? '1' : '0');
      });
    }

    // Restore preferences
    if (localStorage.getItem('pref_hc') === '1') root.classList.add('hc');
    if (localStorage.getItem('pref_lg') === '1') root.classList.add('lg');
  }

  function numberFormatINR(value) {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value);
  }

  // Simple station list and pseudo distance matrix via index difference
  const STATIONS = [
    'CSMT', 'Byculla', 'Dadar', 'Matunga', 'Sion', 'Kurla', 'Ghatkopar', 'Vidyavihar', 'Vikhroli', 'Kanjurmarg', 'Bhandup', 'Nahur', 'Mulund', 'Thane', 'Airoli'
  ];

  async function populateStations() {
    const origin = qs('#origin');
    const destination = qs('#destination');
    if (!origin || !destination) return;
    try {
      const res = await fetch('http://localhost:5000/api/stations', { mode: 'cors' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.stations)) {
          origin.innerHTML = '<option value="" disabled selected>Select Origin</option>';
          destination.innerHTML = '<option value="" disabled selected>Select Destination</option>';
          data.stations.forEach((s) => {
            const o = document.createElement('option'); o.value = s; o.textContent = s; origin.appendChild(o);
            const d = document.createElement('option'); d.value = s; d.textContent = s; destination.appendChild(d);
          });
          return;
        }
      }
    } catch (_) { /* network fail -> fallback */ }
    STATIONS.forEach((s) => {
      const o = document.createElement('option');
      o.value = s; o.textContent = s; origin.appendChild(o);
      const d = document.createElement('option');
      d.value = s; d.textContent = s; destination.appendChild(d.cloneNode(true));
    });
  }

  function estimateDistanceKm(a, b) {
    const ia = STATIONS.indexOf(a);
    const ib = STATIONS.indexOf(b);
    if (ia < 0 || ib < 0) return 0;
    const hops = Math.abs(ia - ib);
    return Math.max(1, hops * 2.5); // approx 2.5 km per hop, min 1 km
  }

  function calculateFare(origin, destination, passengers, luggageKg) {
    const distanceKm = estimateDistanceKm(origin, destination);
    const base = 30; // base
    const perKm = 12 * distanceKm;
    const paxExtra = Math.max(0, passengers - 1) * 20; // after first passenger
    const luggage = Math.max(0, luggageKg) * 2; // rs per kg
    const fare = Math.round(base + perKm + paxExtra + luggage);
    return { fare, distanceKm };
  }

  function setupBookingForm() {
    const form = qs('#booking-form');
    if (!form) return;

    const origin = qs('#origin');
    const destination = qs('#destination');
    const passengers = qs('#passengers');
    const luggage = qs('#luggage');
    const fareEl = qs('#fare');

    async function updateFare() {
      if (!origin.value || !destination.value) { fareEl.textContent = '₹0'; return; }
      const pax = parseInt(passengers.value || '1', 10);
      const lug = parseInt(luggage.value || '0', 10);
      try {
        const res = await fetch('http://localhost:5000/api/fare', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, mode: 'cors',
          body: JSON.stringify({ origin: origin.value, destination: destination.value, passengers: pax, luggageKg: lug })
        });
        if (res.ok) {
          const data = await res.json();
          fareEl.textContent = numberFormatINR(data.fare);
          return;
        }
      } catch (_) { /* offline -> fallback */ }
      const { fare } = calculateFare(origin.value, destination.value, pax, lug);
      fareEl.textContent = numberFormatINR(fare);
    }

    ['change', 'input'].forEach(evt => {
      origin.addEventListener(evt, updateFare);
      destination.addEventListener(evt, updateFare);
      passengers.addEventListener(evt, updateFare);
      luggage.addEventListener(evt, updateFare);
    });

    updateFare();

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!origin.value || !destination.value) return;
      const pax = parseInt(passengers.value || '1', 10);
      const lug = parseInt(luggage.value || '0', 10);
      // Try backend first
      try {
        const res = await fetch('http://localhost:5000/api/bookings', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, mode: 'cors',
          body: JSON.stringify({ origin: origin.value, destination: destination.value, passengers: pax, luggageKg: lug })
        });
        if (res.ok) {
          const data = await res.json();
          // Mirror to local for dashboard rendering if backend unavailable later
          const list = JSON.parse(localStorage.getItem('bookings') || '[]');
          list.unshift(data.booking);
          localStorage.setItem('bookings', JSON.stringify(list));
          alert('Ferry requested successfully!');
          window.location.href = 'dashboard.html';
          return;
        }
      } catch (_) { /* fallback below */ }

      const { fare, distanceKm } = calculateFare(origin.value, destination.value, pax, lug);
      const booking = { id: 'BKG-' + Date.now(), origin: origin.value, destination: destination.value, passengers: pax, luggageKg: lug, fare, distanceKm, status: 'Requested', payment: 'Pending', createdAt: new Date().toISOString() };
      const list = JSON.parse(localStorage.getItem('bookings') || '[]');
      list.unshift(booking);
      localStorage.setItem('bookings', JSON.stringify(list));
      alert('Ferry requested successfully!');
      window.location.href = 'dashboard.html';
    });
  }

  async function renderDashboard() {
    const historyEl = qs('#booking-history');
    const payEl = qs('#payment-status');
    const trackingEl = qs('#tracking-status');
    if (!historyEl && !payEl && !trackingEl) return;

    let list = [];
    try {
      const res = await fetch('http://localhost:5000/api/bookings', { mode: 'cors' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.bookings)) {
          list = data.bookings;
        }
      }
    } catch (_) {
      list = JSON.parse(localStorage.getItem('bookings') || '[]');
    }

    if (historyEl) {
      historyEl.innerHTML = '';
      if (list.length === 0) {
        historyEl.innerHTML = '<li>No bookings yet.</li>';
      } else {
        list.forEach(b => {
          const li = document.createElement('li');
          li.textContent = `${b.id} • ${b.origin} → ${b.destination} • ${numberFormatINR(b.fare)} • ${b.status}`;
          historyEl.appendChild(li);
        });
      }
    }

    if (payEl) {
      payEl.innerHTML = '';
      list.forEach(b => {
        const li = document.createElement('li');
        li.textContent = `${b.id} • Payment: ${b.payment}`;
        payEl.appendChild(li);
      });
    }

    if (trackingEl) {
      if (list.length > 0 && list[0].status === 'Requested') {
        trackingEl.textContent = 'Driver assigned. Arrival in 5–7 minutes.';
      }
    }
  }

  function setupAuth() {
    const loginForm = qs('#login-form');
    const registerForm = qs('#register-form');

    if (registerForm) {
      registerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = qs('#reg-name').value.trim();
        const email = qs('#reg-email').value.trim();
        const role = qs('#reg-role').value;
        const password = qs('#reg-pass').value;
        if (!name || !email || !role || !password) return;
        try {
          const res = await fetch('http://localhost:5000/api/register', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, mode: 'cors',
            body: JSON.stringify({ name, email, role, password })
          });
          if (res.ok) {
            const user = { name, email, role };
            localStorage.setItem('user', JSON.stringify(user));
            alert('Registration successful. You are now logged in.');
            window.location.href = 'dashboard.html';
            return;
          }
        } catch (_) { /* fallback below */ }
        const user = { name, email, role };
        localStorage.setItem('user', JSON.stringify(user));
        alert('Registration saved locally.');
        window.location.href = 'dashboard.html';
      });
    }

    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = qs('#login-email').value.trim();
        const password = qs('#login-pass').value;
        try {
          const res = await fetch('http://localhost:5000/api/login', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, mode: 'cors',
            body: JSON.stringify({ email, password })
          });
          if (res.ok) {
            const data = await res.json();
            localStorage.setItem('user', JSON.stringify(data.user));
            alert('Welcome back ' + (data.user.name || ''));
            window.location.href = 'dashboard.html';
            return;
          }
        } catch (_) { /* fallback */ }
        const user = JSON.parse(localStorage.getItem('user') || 'null');
        if (user && user.email === email) { alert('Welcome back ' + (user.name || '')); window.location.href = 'dashboard.html'; }
        else { alert('Account not found. Please register.'); window.location.href = 'register.html'; }
      });
    }
  }

  function setupChatbot() {
    const log = qs('#chat-log');
    const input = qs('#chat-text');
    const send = qs('#chat-send');
    if (!log || !input || !send) return;

    function append(msg, who) {
      const div = document.createElement('div');
      div.className = 'chat-msg ' + who;
      div.textContent = msg;
      log.appendChild(div);
      log.scrollTop = log.scrollHeight;
    }

    async function reply(text) {
      const t = text.toLowerCase();
      try {
        const res = await fetch('http://localhost:5000/api/chatbot', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, mode: 'cors',
          body: JSON.stringify({ text: t })
        });
        if (res.ok) { const data = await res.json(); return data.reply; }
      } catch (_) { /* offline fallback */ }
      if (t.includes('fare')) return 'Fares are shown instantly on the booking page.';
      if (t.includes('luggage')) return 'Drivers assist with luggage up to 50 kg safely.';
      if (t.includes('book')) return 'Go to Book Ferry, fill details, and press Request Ferry.';
      if (t.includes('contact')) return 'You can reach our helpline at 1800-123-3737.';
      return 'I can help with booking, fares, luggage, and contact info.';
    }

    send.addEventListener('click', async () => {
      const val = input.value.trim();
      if (!val) return;
      append(val, 'user');
      input.value = '';
      const r = await reply(val);
      append(r, 'bot');
    });

    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send.click(); });
  }

  function speak(text) {
    try {
      if (!('speechSynthesis' in window)) return;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-IN';
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (_) { /* noop */ }
  }

  function setupVoiceAssistant() {
    const btn = qs('#btn-voice');
    if (!btn) return;

    const hasSTT = 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window;
    let listening = false;
    let rec = null;

    function ensureRecognizer() {
      if (!hasSTT) return null;
      if (rec) return rec;
      const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
      rec = new Ctor();
      rec.lang = 'en-IN';
      rec.continuous = false;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        const transcript = (e.results[0] && e.results[0][0] && e.results[0][0].transcript) || '';
        handleCommand(transcript.toLowerCase());
      };
      rec.onend = () => { listening = false; btn.setAttribute('aria-pressed', 'false'); };
      return rec;
    }

    function handleCommand(cmd) {
      const page = document.body.getAttribute('data-page');
      if (page === 'booking') {
        const origin = qs('#origin');
        const destination = qs('#destination');
        const passengers = qs('#passengers');
        const luggage = qs('#luggage');
        const form = qs('#booking-form');

        const stationMatch = STATIONS.find(s => cmd.includes(s.toLowerCase()));
        if (cmd.includes('origin') && stationMatch) { origin.value = stationMatch; origin.dispatchEvent(new Event('change')); speak('Origin set to ' + stationMatch); return; }
        if (cmd.includes('destination') && stationMatch) { destination.value = stationMatch; destination.dispatchEvent(new Event('change')); speak('Destination set to ' + stationMatch); return; }

        const paxNum = cmd.match(/(passenger|passengers)\s*(\d+)/);
        if (paxNum) { passengers.value = paxNum[2]; passengers.dispatchEvent(new Event('input')); speak('Passengers set to ' + paxNum[2]); return; }

        const lugNum = cmd.match(/(luggage|bag|bags)\s*(\d+)/);
        if (lugNum) { luggage.value = lugNum[2]; luggage.dispatchEvent(new Event('input')); speak('Luggage set to ' + lugNum[2] + ' kilograms'); return; }

        if (cmd.includes('book now') || cmd.includes('request') || cmd.includes('confirm')) {
          if (form) form.requestSubmit();
          return;
        }

        speak('You can say: set origin Dadar, destination Thane, passengers 2, luggage 10, book now.');
      } else {
        if (cmd.includes('book')) { window.location.href = 'booking.html'; return; }
        speak('Voice help is available on the booking page.');
      }
    }

    btn.addEventListener('click', () => {
      if (!hasSTT) { speak('Voice is not supported on this device.'); return; }
      const r = ensureRecognizer();
      if (!r) return;
      try {
        if (!listening) {
          listening = true;
          btn.setAttribute('aria-pressed', 'true');
          speak('Listening. Please say a command.');
          r.start();
        } else {
          listening = false;
          btn.setAttribute('aria-pressed', 'false');
          r.stop();
        }
      } catch (_) { /* noop */ }
    });
  }

  document.addEventListener('DOMContentLoaded', function onReady() {
    setYear();
    setupAccessibilityToggles();
    populateStations();
    setupBookingForm();
    renderDashboard();
    setupAuth();
    setupChatbot();
    setupVoiceAssistant();
  });
})();


